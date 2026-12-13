// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { POLL_MS, SSE_GRACE_MS, useLiveView } from './live.ts';

class FakeEventSource {
  static last: FakeEventSource | null = null;
  listeners = new Map<string, Array<(e: { data?: string }) => void>>();
  constructor(public url: string) {
    FakeEventSource.last = this;
  }
  addEventListener(type: string, fn: (e: { data?: string }) => void) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), fn]);
  }
  emit(type: string, data?: string) {
    for (const fn of this.listeners.get(type) ?? []) fn(data === undefined ? {} : { data });
  }
  close() {}
}

function Probe() {
  const { view } = useLiveView<{ revision: number }>('/api/me', '/api/me/stream');
  return <p data-revision={view?.revision ?? -1} />;
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('live view transport (FR-S1, B3)', () => {
  it('falls back to polling when SSE opens but delivers nothing (buffering proxy); stops polling once SSE delivers', async () => {
    vi.useFakeTimers();
    Object.defineProperty(window, 'EventSource', { configurable: true, writable: true, value: FakeEventSource });
    let revision = 1;
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify({ view: { revision: revision++ } }), { status: 200 }));
    const { container } = render(<Probe />);
    await act(async () => {
      FakeEventSource.last!.emit('open');
    });
    const initial = fetchSpy.mock.calls.length; // the first GET only
    await act(async () => {
      vi.advanceTimersByTime(SSE_GRACE_MS + 3 * POLL_MS + 10);
    });
    expect(fetchSpy.mock.calls.length).toBeGreaterThanOrEqual(initial + 3);
    expect(window.__glTransport).toBe('polling');
    await act(async () => {
      FakeEventSource.last!.emit('view', JSON.stringify({ revision: 99 }));
    });
    expect(container.querySelector('p')!.dataset.revision).toBe('99');
    expect(window.__glTransport).toBe('sse');
    const afterSse = fetchSpy.mock.calls.length;
    await act(async () => {
      vi.advanceTimersByTime(5 * POLL_MS);
    });
    expect(fetchSpy.mock.calls.length).toBe(afterSse);
  });

  it('taps-and-stats: a stream that never opens (held by a proxy, any host) also falls back to polling, and a good poll marks the connection live', async () => {
    vi.useFakeTimers();
    Object.defineProperty(window, 'EventSource', { configurable: true, writable: true, value: FakeEventSource });
    let revision = 1;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify({ view: { revision: revision++ } }), { status: 200 }));
    function Conn() {
      const { view, connection } = useLiveView<{ revision: number }>('/api/me', '/api/me/stream');
      return <p data-revision={view?.revision ?? -1} data-connection={connection} />;
    }
    const { container } = render(<Conn />);
    expect(container.querySelector('p')!.dataset.connection).toBe('connecting');
    await act(async () => {
      vi.advanceTimersByTime(SSE_GRACE_MS + POLL_MS + 10);
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(window.__glTransport).toBe('polling');
    expect(container.querySelector('p')!.dataset.connection).toBe('live');
  });

  it('a slower response never overwrites a newer view', async () => {
    Object.defineProperty(window, 'EventSource', { configurable: true, writable: true, value: FakeEventSource });
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ view: { revision: 3 } }), { status: 200 }));
    const { container } = render(<Probe />);
    await act(async () => {
      FakeEventSource.last!.emit('view', JSON.stringify({ revision: 7 }));
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(container.querySelector('p')!.dataset.revision).toBe('7');
  });
});

describe('finale Phase 1 (bug 7): window listeners do not accumulate', () => {
  it('ten mount/unmount cycles and an online/offline reconnect leave no online or offline listener behind', () => {
    vi.stubGlobal('EventSource', FakeEventSource);
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ view: { revision: 1 } }), { status: 200 })));
    const live = new Map<string, number>();
    const add = window.addEventListener.bind(window);
    const remove = window.removeEventListener.bind(window);
    vi.spyOn(window, 'addEventListener').mockImplementation((type: string, fn: EventListenerOrEventListenerObject, o?: boolean | AddEventListenerOptions) => {
      if (type === 'online' || type === 'offline') live.set(type, (live.get(type) ?? 0) + 1);
      add(type, fn, o);
    });
    vi.spyOn(window, 'removeEventListener').mockImplementation((type: string, fn: EventListenerOrEventListenerObject, o?: boolean | EventListenerOptions) => {
      if (type === 'online' || type === 'offline') live.set(type, (live.get(type) ?? 0) - 1);
      remove(type, fn, o);
    });
    for (let i = 0; i < 10; i += 1) {
      const r = render(<Probe />);
      act(() => {
        window.dispatchEvent(new Event('offline'));
        window.dispatchEvent(new Event('online'));
      });
      r.unmount();
    }
    expect(live.get('online')).toBe(0);
    expect(live.get('offline')).toBe(0);
    vi.unstubAllGlobals();
  });
});
