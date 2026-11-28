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
