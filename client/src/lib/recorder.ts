// Microphone recording for both sides (FR-M2, FR-C4): MediaRecorder with runtime type negotiation (the /diag/mic
// list), a visible timer, a hard stop at 25 s, a 2 MB limit and plain error codes. Audio stays in memory.
import { useCallback, useEffect, useRef, useState } from 'react';

// AAC-in-MP4 first (iPhone Safari), then WebM/Opus (Chrome, Firefox). Plain "audio/mp4" comes later because desktop
// Chrome records it as Opus-in-MP4 with a broken duration header (seen in the B3 browser check).
export const RECORD_TYPES = ['audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/wav'] as const;
export const MAX_RECORD_MS = 25_000;
export const MAX_BYTES = 2 * 1024 * 1024;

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

export function useRecorder(onDone: (r: Recording) => void, maxMs = MAX_RECORD_MS) {
  const [state, setState] = useState<RecorderState>({ kind: 'idle' });
  const rec = useRef<MediaRecorder | null>(null);
  const timers = useRef<number[]>([]);
  const done = useRef(onDone);
  done.current = onDone;

  const clear = () => {
    for (const t of timers.current) window.clearInterval(t), window.clearTimeout(t);
    timers.current = [];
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
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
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
      r.onstop = () => {
        clear();
        stream.getTracks().forEach((t) => t.stop());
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
  }, [maxMs]);

  const stop = useCallback(() => {
    if (rec.current && rec.current.state !== 'inactive') rec.current.stop();
  }, []);

  const reset = useCallback(() => setState({ kind: 'idle' }), []);
  return { state, start, stop, reset };
}

export const fmtSeconds = (ms: number): string => `0:${String(Math.floor(ms / 1000)).padStart(2, '0')}`;
