// Microphone recording for both sides (FR-M2, FR-C4): MediaRecorder with runtime type negotiation (the /diag/mic
// list), a visible timer, a hard stop at 25 s, a 2 MB limit and plain error codes. Audio stays in memory.
import { useCallback, useEffect, useRef, useState } from 'react';

// AAC-in-MP4 first (iPhone Safari), then WebM/Opus (Chrome, Firefox). Plain "audio/mp4" comes later because desktop
// Chrome records it as Opus-in-MP4 with a broken duration header (seen in the B3 browser check).
export const RECORD_TYPES = ['audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/wav'] as const;
export const MAX_RECORD_MS = 25_000;
export const MAX_BYTES = 2 * 1024 * 1024;

/**
 * Audio hygiene (lane A, A4). One block to tune on the stage phone. Levels use the meter's 0..1 scale (RMS x 3,
 * clipped), the same `level` the waveform shows. Thresholds are estimates from audit G, not measurements.
 */
export const AUDIO = {
  /** Explicit, auditable capture settings (typical browser defaults; /diag/mic shows what the device applied). */
  constraints: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
  /** A frame above this counts as speech. */
  speechLevel: 0.08,
  /** Command clips only: stop once the level stays below silenceLevel for silenceMs after speech was seen. */
  silenceLevel: 0.04,
  silenceMs: 700,
  /** "Too quiet: move closer": no frame reached quietPeak for quietMs while recording, before any speech. */
  quietPeak: 0.05,
  quietMs: 1500,
  /** "Noisy room: speak close to the phone": the quietest frame of the first floorMs is above noisyFloor. */
  noisyFloor: 0.2,
  floorMs: 600,
} as const;

export type LevelHint = 'quiet' | 'noisy' | null;
export const LEVEL_HINT_TEXT: Record<Exclude<LevelHint, null>, string> = {
  quiet: 'Too quiet: move closer',
  noisy: 'Noisy room: speak close to the phone',
};

/** Per-frame level analysis: pure, so the thresholds are testable without a microphone. */
export function levelTracker(t0: number) {
  let speech = false;
  let lastLoud = t0;
  let lastAudible = t0;
  let floor = Infinity;
  let noisy = false;
  return (level: number, now: number): { hint: LevelHint; stop: boolean } => {
    if (now - t0 <= AUDIO.floorMs) floor = Math.min(floor, level);
    else if (floor > AUDIO.noisyFloor && floor !== Infinity) noisy = true;
    if (level > AUDIO.speechLevel) speech = true;
    if (level >= AUDIO.silenceLevel) lastLoud = now;
    if (level >= AUDIO.quietPeak) lastAudible = now;
    const quiet = !speech && now - lastAudible >= AUDIO.quietMs;
    return { hint: noisy ? 'noisy' : quiet ? 'quiet' : null, stop: speech && now - lastLoud >= AUDIO.silenceMs };
  };
}

export type RecorderError = 'insecure' | 'unsupported' | 'permission' | 'no_mic' | 'busy' | 'too_large' | 'failed';
export type RecorderState =
  | { kind: 'idle' }
  | { kind: 'requesting' }
  | { kind: 'recording'; elapsedMs: number }
  | { kind: 'error'; error: RecorderError };

export interface Recording {
  readonly blob: Blob;
  readonly mime: string;
  readonly durationMs: number;
  /** True when the 25 s hard stop ended it. */
  readonly capped: boolean;
}

export function pickMime(isSupported: (t: string) => boolean): string | null {
  return RECORD_TYPES.find((t) => isSupported(t)) ?? null;
}

function classify(err: unknown): RecorderError {
  const name = err instanceof DOMException || err instanceof Error ? err.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'permission';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'no_mic';
  if (name === 'NotReadableError') return 'busy';
  return 'failed';
}

export function useRecorder(onDone: (r: Recording) => void, maxMs = MAX_RECORD_MS, opts: { readonly autoStop?: boolean } = {}) {
  const autoStop = opts.autoStop === true;
  const [hint, setHint] = useState<LevelHint>(null);
  const [state, setState] = useState<RecorderState>({ kind: 'idle' });
  // B8: the real microphone level (RMS of the live input, 0..1) for the voice-activity waveform; null when not
  // recording or when the browser has no Web Audio. Never a generated shape.
  const [level, setLevel] = useState<number | null>(null);
  const cancelled = useRef(false);
  const audio = useRef<{ ctx: AudioContext; raf: number } | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const timers = useRef<number[]>([]);
  const done = useRef(onDone);
  done.current = onDone;

  const clear = () => {
    for (const t of timers.current) window.clearInterval(t), window.clearTimeout(t);
    timers.current = [];
    if (audio.current) {
      window.cancelAnimationFrame(audio.current.raf);
      void audio.current.ctx.close().catch(() => undefined);
      audio.current = null;
    }
    setLevel(null);
    setHint(null);
  };
  /** Reads the live input level from an AnalyserNode (no audio leaves the page; nothing is stored). */
  const meter = (stream: MediaStream, onSilence: () => void) => {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    try {
      const ctx = new Ctx();
      const an = ctx.createAnalyser();
      an.fftSize = 512;
      ctx.createMediaStreamSource(stream).connect(an);
      const buf = new Uint8Array(an.fftSize);
      const track = levelTracker(performance.now());
      let lastHint: LevelHint = null;
      const tick = () => {
        an.getByteTimeDomainData(buf);
        let sum = 0;
        for (const v of buf) sum += ((v - 128) / 128) ** 2;
        const lvl = Math.min(1, Math.sqrt(sum / buf.length) * 3);
        setLevel(lvl);
        const t = track(lvl, performance.now());
        if (t.hint !== lastHint) setHint((lastHint = t.hint));
        if (autoStop && t.stop) return onSilence();
        if (audio.current) audio.current.raf = window.requestAnimationFrame(tick);
      };
      audio.current = { ctx, raf: window.requestAnimationFrame(tick) };
    } catch {
      /* no meter: the timer and the stop button still show the state */
    }
  };
  useEffect(() => () => {
    clear();
    if (rec.current && rec.current.state !== 'inactive') rec.current.stop();
  }, []);

  const start = useCallback(async () => {
    if (!window.isSecureContext) return setState({ kind: 'error', error: 'insecure' });
    if (typeof window.MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) return setState({ kind: 'error', error: 'unsupported' });
    const mime = pickMime((t) => MediaRecorder.isTypeSupported(t));
    if (!mime) return setState({ kind: 'error', error: 'unsupported' });
    setState({ kind: 'requesting' });
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { ...AUDIO.constraints } });
    } catch (e) {
      return setState({ kind: 'error', error: classify(e) });
    }
    try {
      const r = new MediaRecorder(stream, { mimeType: mime });
      rec.current = r;
      const chunks: Blob[] = [];
      const t0 = performance.now();
      let capped = false;
      r.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      cancelled.current = false;
      r.onstop = () => {
        clear();
        stream.getTracks().forEach((t) => t.stop());
        if (cancelled.current) return setState({ kind: 'idle' });
        const blob = new Blob(chunks, { type: r.mimeType || mime });
        const durationMs = Math.min(Math.round(performance.now() - t0), maxMs);
        if (blob.size > MAX_BYTES) return setState({ kind: 'error', error: 'too_large' });
        if (blob.size === 0) return setState({ kind: 'error', error: 'failed' });
        setState({ kind: 'idle' });
        done.current({ blob, mime: (r.mimeType || mime).split(';')[0]!, durationMs, capped });
      };
      r.onerror = () => {
        clear();
        stream.getTracks().forEach((t) => t.stop());
        setState({ kind: 'error', error: 'failed' });
      };
      r.start(1000);
      meter(stream, () => {
        if (r.state !== 'inactive') r.stop();
      });
      setState({ kind: 'recording', elapsedMs: 0 });
      timers.current.push(window.setInterval(() => setState({ kind: 'recording', elapsedMs: Math.min(maxMs, Math.round(performance.now() - t0)) }), 250));
      timers.current.push(
        window.setTimeout(() => {
          capped = true;
          if (r.state !== 'inactive') r.stop();
        }, maxMs),
      );
    } catch (e) {
      stream.getTracks().forEach((t) => t.stop());
      setState({ kind: 'error', error: classify(e) });
    }
  }, [maxMs, autoStop]);

  const stop = useCallback(() => {
    if (rec.current && rec.current.state !== 'inactive') rec.current.stop();
  }, []);

  /** B8: stop and throw the recording away (nothing is uploaded). */
  const cancel = useCallback(() => {
    cancelled.current = true;
    if (rec.current && rec.current.state !== 'inactive') rec.current.stop();
  }, []);

  const reset = useCallback(() => setState({ kind: 'idle' }), []);
  return { state, start, stop, cancel, reset, level, hint };
}

export const fmtSeconds = (ms: number): string => `0:${String(Math.floor(ms / 1000)).padStart(2, '0')}`;
