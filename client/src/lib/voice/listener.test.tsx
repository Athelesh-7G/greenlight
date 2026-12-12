// @vitest-environment jsdom
// DEC-305: continuous listening with an injected audio source: segments become WAV uploads in order; misfires and
// sub-400 ms segments are ignored; 12 s force-end; pause while the app uses audio; pause on a hidden tab with a tap to
// resume; idle stop after 20 minutes; a 300-clip cap; the toggle and its state chip.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IDLE_STOP_MS, Listener, MAX_CLIPS, MAX_SPEECH_MS, NOTICE, type ListenState, type SpeechCallbacks, type SpeechSource } from './listener.ts';
import { ContinuousVoice } from './VoiceLayer.tsx';
import { encodeWav } from './wav.ts';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
});

function fakeSource() {
  let cb: SpeechCallbacks | null = null;
  const calls: string[] = [];
  const src: SpeechSource = {
    start: async (c) => {
      cb = c;
      calls.push('start');
    },
    pause: async () => void calls.push('pause'),
    resume: async () => void calls.push('resume'),
    flush: async () => void calls.push('flush'),
    destroy: async () => void calls.push('destroy'),
  };
  return { src, calls, say: (ms: number) => (cb!.onSpeechStart(), cb!.onSpeechEnd(new Float32Array((ms / 1000) * 16_000))), cb: () => cb! };
}

function setup(opts: { busy?: () => string | null } = {}) {
  const f = fakeSource();
  const states: ListenState[] = [];
  const uploads: Array<{ type: string; ms: number }> = [];
  const handled: string[] = [];
  const l = new Listener({
    source: async () => f.src,
    upload: async (wav, ms) => {
      uploads.push({ type: wav.type, ms });
      return { transcript: `t${uploads.length}`, commandId: `c${uploads.length}` };
    },
    handle: (t, id) => void handled.push(`${t}/${id}`),
    fail: () => undefined,
    appBusy: opts.busy ?? (() => null),
    onChange: (s) => void states.push(s),
  });
  return { l, f, states, uploads, handled, phase: () => l.current.phase };
}
const flush = () => act(async () => void (await Promise.resolve()));

describe('continuous listening (DEC-305)', () => {
  it('turns each speech segment into an ordered WAV upload; ignores misfires and segments under 400 ms', async () => {
    const t = setup();
    await t.l.start();
    expect(t.phase()).toBe('listening');
    t.f.cb().onSpeechStart();
    expect(t.phase()).toBe('hearing');
    t.f.cb().onMisfire();
    expect(t.phase()).toBe('listening');
    t.f.say(300);
    t.f.say(1000);
    t.f.say(1500);
    await t.l['chain'];
    expect(t.uploads).toEqual([
      { type: 'audio/wav', ms: 1000 },
      { type: 'audio/wav', ms: 1500 },
    ]);
    expect(t.handled).toEqual(['t1/c1', 't2/c2']);
    expect(t.phase()).toBe('listening');
    expect(t.states.map((s) => s.phase)).toContain('processing');
  });

  it('force-ends a segment at 12 s', async () => {
    vi.useFakeTimers();
    const t = setup();
    await t.l.start();
    t.f.cb().onSpeechStart();
    vi.advanceTimersByTime(MAX_SPEECH_MS - 1);
    expect(t.f.calls).not.toContain('flush');
    vi.advanceTimersByTime(1);
    expect(t.f.calls).toContain('flush');
    await t.l.stop();
  });

  it('pauses while the app plays, speaks or records audio, and resumes after', async () => {
    vi.useFakeTimers();
    let busy: string | null = null;
    const t = setup({ busy: () => busy });
    await t.l.start();
    busy = 'playing';
    await vi.advanceTimersByTimeAsync(400);
    expect(t.l.current).toMatchObject({ phase: 'paused', notice: NOTICE.busy });
    busy = null;
    await vi.advanceTimersByTimeAsync(400);
    expect(t.phase()).toBe('listening');
    expect(t.f.calls).toEqual(['start', 'pause', 'resume']);
    await t.l.stop();
  });

  it('pauses on a hidden tab and waits for a tap to resume', async () => {
    const t = setup();
    await t.l.start();
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(t.l.current).toMatchObject({ phase: 'paused', notice: NOTICE.hidden });
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(t.phase()).toBe('paused');
    await t.l.resume();
    expect(t.phase()).toBe('listening');
    await t.l.stop();
  });

  it('stops after 20 minutes without a recognised command (a recognised command restarts the clock)', async () => {
    vi.useFakeTimers();
    const t = setup();
    await t.l.start();
    await vi.advanceTimersByTimeAsync(IDLE_STOP_MS - 60_000);
    t.l.recognised();
    await vi.advanceTimersByTimeAsync(IDLE_STOP_MS - 1000);
    expect(t.phase()).toBe('listening');
    await vi.advanceTimersByTimeAsync(1000);
    expect(t.l.current).toMatchObject({ phase: 'off', notice: NOTICE.idle });
    expect(t.f.calls).toContain('destroy');
  });

  it(`stops after ${MAX_CLIPS} clips in a session`, async () => {
    const t = setup();
    await t.l.start();
    for (let i = 0; i < MAX_CLIPS; i += 1) t.f.say(500);
    await t.l['chain'];
    await Promise.resolve();
    await Promise.resolve();
    expect(t.uploads).toHaveLength(MAX_CLIPS);
    expect(t.l.current).toMatchObject({ phase: 'off', notice: NOTICE.cap });
  });

  it('a refused microphone is an error state, not a crash', async () => {
    const l = new Listener({
      source: async () => Promise.reject(Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' })),
      upload: async () => ({ error: 'x' }),
      handle: () => undefined,
      fail: () => undefined,
      appBusy: () => null,
      onChange: () => undefined,
    });
    await l.start();
    expect(l.current).toMatchObject({ phase: 'error', notice: 'Microphone permission was refused' });
  });
});

describe('WAV encoding (DEC-305)', () => {
  it('writes a 16 kHz mono 16-bit PCM header and clamps samples', async () => {
    const wav = encodeWav(new Float32Array([0, 1, -1, 2]));
    expect(wav.type).toBe('audio/wav');
    const v = new DataView(await wav.arrayBuffer());
    const tag = (at: number) => String.fromCharCode(...[0, 1, 2, 3].map((i) => v.getUint8(at + i)));
    expect([tag(0), tag(8), tag(12), tag(36)]).toEqual(['RIFF', 'WAVE', 'fmt ', 'data']);
    expect([v.getUint16(22, true), v.getUint32(24, true), v.getUint16(34, true), v.getUint32(40, true)]).toEqual([1, 16000, 16, 8]);
    expect([v.getInt16(44, true), v.getInt16(46, true), v.getInt16(48, true), v.getInt16(50, true)]).toEqual([0, 32767, -32768, 32767]);
  });
});

describe('the listening toggle (DEC-305)', () => {
  it('one toggle starts and stops listening; the chip shows the state in words', async () => {
    const f = fakeSource();
    render(<ContinuousVoice side="customer" source={async () => f.src} />);
    fireEvent.click(screen.getByRole('button', { name: /Start listening/ }));
    await flush();
    await flush();
    expect(screen.getByRole('button', { name: /Stop listening/ }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('Listening')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Stop listening/ }));
    await flush();
    expect(screen.getByRole('button', { name: /Start listening/ })).toBeTruthy();
    expect(f.calls).toEqual(['start', 'destroy']);
  });
});

describe('GL_VOICE_DEBUG text box (DEC-307)', () => {
  it('registers typed text through command-text and runs it like a spoken command; absent without the flag', async () => {
    const urls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        urls.push(url);
        if (url.endsWith('/command-text')) return new Response(JSON.stringify({ transcript: 'english', commandId: 'c-1' }), { status: 200 });
        return new Response(JSON.stringify({ items: [], case_items: [] }), { status: 200 });
      }),
    );
    const { unmount } = render(<ContinuousVoice side="customer" source={async () => fakeSource().src} />);
    expect(screen.queryByText(/Type a command/)).toBeNull();
    unmount();
    render(<ContinuousVoice side="customer" debug source={async () => fakeSource().src} />);
    fireEvent.change(screen.getByLabelText(/Type a command/), { target: { value: 'english' } });
    fireEvent.click(screen.getByRole('button', { name: 'Run' }));
    for (let i = 0; i < 6; i += 1) await flush();
    expect(urls[0]).toBe('/api/me/command-text');
    expect(screen.getByText('english', { selector: 'q' })).toBeTruthy();
    vi.unstubAllGlobals();
  });
});
