// Live view over SSE (FR-S1): the server sends the full view on connect and after each ledger append. On error
// the client shows "Reconnecting", retries with backoff and re-fetches on reconnect (DEC-30: re-read after errors).
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api.ts';

export type Connection = 'connecting' | 'live' | 'reconnecting' | 'unauthorized' | 'gone';

export function useLiveView<V extends { revision: number }>(fetchUrl: string, streamUrl: string): {
  view: V | null;
  connection: Connection;
  refetch: () => Promise<void>;
  accept: (v: V | null | undefined) => void;
} {
  const [view, setView] = useState<V | null>(null);
  const [connection, setConnection] = useState<Connection>('connecting');
  const latest = useRef(-1);

  const accept = useCallback((v: V | null | undefined) => {
    if (!v) return;
    // Never go backwards: a slower response must not overwrite a newer pushed view.
    if (v.revision >= latest.current) {
      latest.current = v.revision;
      setView(v);
    }
  }, []);

  const refetch = useCallback(async () => {
    const r = await api<{ view: V }>('GET', fetchUrl);
    if (r.ok) accept(r.data.view);
    else if (r.status === 401) setConnection('unauthorized');
    else if (r.status === 404) setConnection('gone');
  }, [fetchUrl, accept]);

  useEffect(() => {
    let es: EventSource | null = null;
    let stopped = false;
    let delay = 1000;
    let timer: number | undefined;
    const connect = () => {
      if (stopped) return;
      es = new EventSource(streamUrl);
      es.addEventListener('open', () => {
        delay = 1000;
        setConnection('live');
        // No refetch here: the server sends the full current view as the first SSE message (B3 fix 7).
      });
      es.addEventListener('view', (e) => {
        try {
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
    window.addEventListener('online', online);
    window.addEventListener('offline', () => setConnection('reconnecting'));
    return () => {
      stopped = true;
      es?.close();
      window.clearTimeout(timer);
      window.removeEventListener('online', online);
    };
  }, [streamUrl, refetch, accept]);

  return { view, connection, refetch, accept };
}
