// Live view over SSE (FR-S1): the server sends the full view on connect and after each ledger append. On error
// the client shows "Reconnecting", retries with backoff and re-fetches on reconnect (DEC-30: re-read after errors).
// Some proxies (the Cloudflare quick tunnel, measured in B3) deliver the SSE headers but buffer every event; if no
// event arrives within SSE_GRACE_MS of opening, the client polls the view every POLL_MS until SSE delivers again.
// taps-and-stats: the grace timer also starts when the stream is requested, so a proxy that holds the response
// without ever opening it (on any host: a tunnel, Render, a corporate proxy) also falls back to polling; a poll that
// succeeds marks the connection live, so the Confirm control does not wait for a stream that never arrives.
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api.ts';

export type Connection = 'connecting' | 'live' | 'reconnecting' | 'unauthorized' | 'gone';
export const SSE_GRACE_MS = 4000;
export const POLL_MS = 2000;

declare global {
  interface Window {
    __glTransport?: 'sse' | 'polling';
  }
}

export function useLiveView<V extends { revision: number }>(fetchUrl: string, streamUrl: string): {
  view: V | null;
  connection: Connection;
  refetch: () => Promise<void>;
  accept: (v: V | null | undefined) => void;
  /** B5: how updates arrive, and when the view was last refreshed (for the "Updated … ago" indicator while polling). */
  transport: 'sse' | 'polling';
  updatedAt: number | null;
} {
  const [view, setView] = useState<V | null>(null);
  const [connection, setConnection] = useState<Connection>('connecting');
  const [transport, setTransport] = useState<'sse' | 'polling'>('sse');
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const latest = useRef(-1);

  const accept = useCallback((v: V | null | undefined) => {
    if (!v) return;
    // Never go backwards: a slower response must not overwrite a newer pushed view.
    if (v.revision >= latest.current) {
      latest.current = v.revision;
      setView(v);
    }
  }, []);

  const fetchView = useCallback(async (): Promise<boolean> => {
    const r = await api<{ view: V }>('GET', fetchUrl);
    if (r.ok) {
      accept(r.data.view);
      setUpdatedAt(Date.now());
    } else if (r.status === 401) setConnection('unauthorized');
    else if (r.status === 404) setConnection('gone');
    return r.ok;
  }, [fetchUrl, accept]);
  const refetch = useCallback(async () => {
    await fetchView();
  }, [fetchView]);

  useEffect(() => {
    let es: EventSource | null = null;
    let stopped = false;
    let delay = 1000;
    let timer: number | undefined;
    let grace: number | undefined;
    let poll: number | undefined;
    let gotEvent = false;
    const startPolling = () => {
      if (poll !== undefined || stopped) return;
      window.__glTransport = 'polling';
      setTransport('polling');
      poll = window.setInterval(() => {
        void fetchView().then((ok) => {
          if (ok && !stopped && poll !== undefined) setConnection((c) => (c === 'unauthorized' || c === 'gone' ? c : 'live'));
        });
      }, POLL_MS);
    };
    const stopPolling = () => {
      if (poll !== undefined) window.clearInterval(poll);
      poll = undefined;
      window.__glTransport = 'sse';
      setTransport('sse');
    };
    const armGrace = () => {
      window.clearTimeout(grace);
      grace = window.setTimeout(() => {
        if (!gotEvent) startPolling();
      }, SSE_GRACE_MS);
    };
    const connect = () => {
      if (stopped) return;
      es = new EventSource(streamUrl);
      armGrace();
      es.addEventListener('open', () => {
        delay = 1000;
        setConnection('live');
        // No refetch here: the server sends the full current view as the first SSE message (B3 fix 7).
        armGrace();
      });
      es.addEventListener('view', (e) => {
        try {
          gotEvent = true;
          stopPolling();
          accept(JSON.parse((e as MessageEvent<string>).data) as V);
          setConnection('live');
        } catch {
          /* ignore a malformed frame */
        }
      });
      for (const name of ['revoked', 'deleted', 'closed']) {
        es.addEventListener(name, () => {
          stopped = true;
          es?.close();
          setConnection(name === 'deleted' ? 'gone' : 'unauthorized');
        });
      }
      es.addEventListener('error', () => {
        es?.close();
        if (stopped) return;
        setConnection('reconnecting');
        void refetch();
        timer = window.setTimeout(connect, delay);
        delay = Math.min(delay * 2, 15000);
      });
    };
    void refetch();
    connect();
    const online = () => {
      setConnection('reconnecting');
      es?.close();
      window.clearTimeout(timer);
      delay = 1000;
      connect();
    };
    // Finale Phase 1 (bug 7): a named handler, so unmount removes it (an inline one was never removed).
    const offline = () => setConnection('reconnecting');
    window.addEventListener('online', online);
    window.addEventListener('offline', offline);
    return () => {
      stopped = true;
      es?.close();
      window.clearTimeout(timer);
      window.clearTimeout(grace);
      stopPolling();
      window.removeEventListener('online', online);
      window.removeEventListener('offline', offline);
    };
  }, [streamUrl, refetch, fetchView, accept]);

  return { view, connection, refetch, accept, transport, updatedAt };
}
