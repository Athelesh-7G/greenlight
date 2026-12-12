// Finale Phase 1 (bugs 1, 2, 4): the speech upload's timeout, Cancel and failure categories.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { startUpload } from './upload.ts';

afterEach(() => vi.unstubAllGlobals());
const rec = { blob: new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/mp4' }), mime: 'audio/mp4', durationMs: 4000.4 };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
/** A fetch that never answers until aborted (like a hanging server). */
const hanging = () => vi.fn((_u: string, init?: RequestInit) => new Promise<Response>((_, rej) => init?.signal?.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError')))));

describe('startUpload', () => {
  it('sends the command id, mime and a whole-number duration; returns the data', async () => {
    const f = vi.fn(async (_u: string, _i?: RequestInit) => json({ transcript: 'chain loose' }));
    vi.stubGlobal('fetch', f);
    const out = await startUpload<{ transcript: string }>('/u', rec, 'cmd-1').done;
    expect(out).toEqual({ ok: true, data: { transcript: 'chain loose' } });
    const init = f.mock.calls[0]![1] as RequestInit;
    expect(init.headers).toMatchObject({ 'Content-Type': 'audio/mp4', 'X-Command-Id': 'cmd-1', 'X-Duration-Ms': '4000' });
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('times out with "timeout" (retry offered) and aborts the request', async () => {
    const f = hanging();
    vi.stubGlobal('fetch', f);
    const t0 = Date.now();
    const out = await startUpload('/u', rec, 'c', 60).done;
    expect(out).toEqual({ ok: false, failure: 'timeout', retry: true });
    expect(Date.now() - t0).toBeLessThan(1000);
    expect((f.mock.calls[0]![1] as RequestInit).signal!.aborted).toBe(true);
  });

  it('Cancel resolves "cancelled" (no retry flag), aborts the request, and a second cancel is harmless', async () => {
    const f = hanging();
    vi.stubGlobal('fetch', f);
    const h = startUpload('/u', rec, 'c', 10_000);
    h.cancel();
    h.cancel();
    expect(await h.done).toEqual({ ok: false, failure: 'cancelled', retry: false });
    expect((f.mock.calls[0]![1] as RequestInit).signal!.aborted).toBe(true);
  });

  it('a server answer that arrives after Cancel is ignored', async () => {
    let answer: (r: Response) => void = () => {};
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((r) => (answer = r))));
    const h = startUpload<{ transcript: string }>('/u', rec, 'c', 10_000);
    h.cancel();
    answer(json({ transcript: 'late' }));
    expect(await h.done).toEqual({ ok: false, failure: 'cancelled', retry: false });
  });

  it.each([
    [503, { code: 'PROVIDER_ERROR', category: 'unavailable' }, 'unavailable', true],
    [503, { code: 'PROVIDER_ERROR', category: 'rate_limited' }, 'rate_limited', true],
    [503, { code: 'PROVIDER_AUTH', category: 'key_rejected' }, 'key_rejected', false],
    [503, { code: 'PROVIDER_BALANCE' }, 'no_credits', false],
    [422, { code: 'PROVIDER_REJECTED_AUDIO', category: 'audio_rejected' }, 'audio_rejected', false],
    [415, { code: 'UNSUPPORTED_MEDIA' }, 'unsupported_format', false],
    [413, {}, 'too_large', false],
    [400, { code: 'TOO_LONG', category: 'too_long' }, 'too_long', false],
    [400, { code: 'EMPTY_AUDIO' }, 'empty_audio', false],
    [422, { code: 'NOTHING_HEARD' }, 'nothing_heard', false],
    [503, { code: 'X', category: 'not-a-category' }, 'unavailable', true],
  ] as const)('HTTP %i %j -> %s (retry %s)', async (status, body, failure, retry) => {
    vi.stubGlobal('fetch', vi.fn(async () => json(body, status)));
    expect(await startUpload('/u', rec, 'c').done).toEqual({ ok: false, failure, retry });
  });

  it('a network failure is "offline" with Retry', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))));
    expect(await startUpload('/u', rec, 'c').done).toEqual({ ok: false, failure: 'offline', retry: true });
  });
});
