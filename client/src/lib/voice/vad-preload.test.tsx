// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FeedStore } from './feed.ts';
import { NarrowVoice } from './MobileVoice.tsx';
import { awaitVadPreload, DESKTOP_QUERY, IDLE_FALLBACK_MS, preloadVad, resetVadPreloadForTests, scheduleVadPreload, shouldPreload, VAD_FILES, type PreloadDeps, type PreloadEnv } from './vad-preload.ts';

const env = (o: { frame?: boolean; saveData?: boolean; type?: string; desktop?: boolean } = {}): PreloadEnv => ({
  inFrame: () => o.frame === true,
  connection: () => (o.saveData === undefined && o.type === undefined ? undefined : { ...(o.saveData !== undefined ? { saveData: o.saveData } : {}), ...(o.type ? { effectiveType: o.type } : {}) }),
  matches: (q) => q === DESKTOP_QUERY && o.desktop === true,
});

function fakeDeps(fail = false) {
  const urls: Array<{ url: string; init: RequestInit & { priority?: string } }> = [];
  const importSource = vi.fn(async () => ({}));
  const deps: PreloadDeps = {
    importSource,
    fetch: vi.fn(async (url: string, init: RequestInit & { priority?: 'low' | 'high' | 'auto' }) => {
      urls.push({ url, init });
      if (fail) throw new TypeError('Failed to fetch');
      return new Response(new Uint8Array(8));
    }),
  };
  return { deps, urls, importSource };
}

beforeEach(() => {
  resetVadPreloadForTests();
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

describe('DEC-389: voice detector preload (where it runs)', () => {
  it('garage and customer pages preload on every device; the homepage only on desktop', () => {
    expect(shouldPreload('garage', env())).toBe(true);
    expect(shouldPreload('customer', env())).toBe(true);
    expect(shouldPreload('home', env({ desktop: true }))).toBe(true);
    expect(shouldPreload('home', env({ desktop: false }))).toBe(false);
  });
  it('never inside a frame, on data saver, or on a 2g connection', () => {
    for (const where of ['garage', 'customer', 'home'] as const) {
      expect(shouldPreload(where, env({ frame: true, desktop: true }))).toBe(false);
      expect(shouldPreload(where, env({ saveData: true, desktop: true }))).toBe(false);
      expect(shouldPreload(where, env({ type: '2g', desktop: true }))).toBe(false);
      expect(shouldPreload(where, env({ type: 'slow-2g', desktop: true }))).toBe(false);
    }
    expect(shouldPreload('garage', env({ type: '4g', saveData: false }))).toBe(true);
  });
  it('waits for the page to be idle, then fetches the exact detector URLs at low priority', async () => {
    const { deps, urls, importSource } = fakeDeps();
    scheduleVadPreload('garage', deps, env());
    expect(importSource).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(IDLE_FALLBACK_MS);
    await awaitVadPreload();
    expect(importSource).toHaveBeenCalledTimes(1);
    expect(urls.map((u) => u.url)).toEqual(VAD_FILES.map((f) => `/vad/${f}`));
    expect(urls.every((u) => u.init.priority === 'low' && u.init.credentials === 'same-origin')).toBe(true);
  });
  it('does nothing where it may not run (a phone-sized homepage, a frame)', async () => {
    const { deps, importSource } = fakeDeps();
    scheduleVadPreload('home', deps, env({ desktop: false }));
    scheduleVadPreload('customer', deps, env({ frame: true }));
    await vi.advanceTimersByTimeAsync(IDLE_FALLBACK_MS * 4);
    expect(importSource).not.toHaveBeenCalled();
    expect(deps.fetch).not.toHaveBeenCalled();
  });
  it('a cancelled schedule (page left) does not fetch', async () => {
    const { deps } = fakeDeps();
    const cancel = scheduleVadPreload('garage', deps, env());
    cancel();
    await vi.advanceTimersByTimeAsync(IDLE_FALLBACK_MS * 4);
    expect(deps.fetch).not.toHaveBeenCalled();
  });
});

describe('DEC-389: once per page, no microphone or AudioContext, failure falls back', () => {
  it('runs once per page: a second call, a second schedule and the tap share one download', async () => {
    const { deps, importSource } = fakeDeps();
    const a = preloadVad(deps);
    const b = preloadVad(deps);
    expect(b).toBe(a);
    scheduleVadPreload('customer', deps, env());
    await vi.advanceTimersByTimeAsync(IDLE_FALLBACK_MS * 4);
    await awaitVadPreload();
    await a;
    expect(importSource).toHaveBeenCalledTimes(1);
    expect(deps.fetch).toHaveBeenCalledTimes(VAD_FILES.length);
  });
  it('opens no microphone, creates no AudioContext and builds no detector (the real vad-source chunk is imported)', async () => {
    const getUserMedia = vi.fn();
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true });
    const AudioContextSpy = vi.fn();
    vi.stubGlobal('AudioContext', AudioContextSpy);
    vi.stubGlobal('webkitAudioContext', AudioContextSpy);
    const mod = await import('./vad-source.ts');
    const create = vi.spyOn(mod, 'createVadSource');
    const deps: PreloadDeps = { importSource: async () => import('./vad-source.ts'), fetch: async () => new Response(new Uint8Array(4)) };
    scheduleVadPreload('garage', deps, env());
    await vi.advanceTimersByTimeAsync(IDLE_FALLBACK_MS);
    await awaitVadPreload();
    expect(getUserMedia).not.toHaveBeenCalled();
    expect(AudioContextSpy).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
  it('a failed download is silent and the tap then loads on its own at once', async () => {
    const { deps, urls } = fakeDeps(true);
    await expect(preloadVad(deps)).resolves.toBeUndefined();
    expect(urls).toHaveLength(1);
    let done = false;
    void awaitVadPreload().then(() => (done = true));
    await vi.advanceTimersByTimeAsync(0);
    expect(done).toBe(true);
  });
  it('a tap during a running preload waits for it, but never longer than the cap', async () => {
    const deps: PreloadDeps = { importSource: async () => ({}), fetch: () => new Promise<Response>(() => undefined) };
    void preloadVad(deps);
    let done = false;
    void awaitVadPreload(5000).then(() => (done = true));
    await vi.advanceTimersByTimeAsync(4999);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toBe(true);
  });
  it('with no preload at all the tap does not wait', async () => {
    let done = false;
    void awaitVadPreload().then(() => (done = true));
    await vi.advanceTimersByTimeAsync(0);
    expect(done).toBe(true);
  });
});

describe('DEC-389: the narrow voice button shows the existing "Starting…" line while getting ready', () => {
  it('shows the starting line as the toast', () => {
    render(<NarrowVoice side="customer" feed={new FeedStore()} on resumable={false} notice={undefined} startingText="Starting…" onToggle={() => undefined} onUndo={() => undefined} debugBox={null} />);
    expect(screen.getByRole('status').textContent).toBe('Starting…');
  });
});
