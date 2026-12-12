// Finale Phase 1 (bug 2): one speech upload with a browser-side timeout and a user Cancel. Aborting ends OUR request
// to the server; the server may still finish its provider call and keep the transcript under the same command id
// (a Retry with that id then costs nothing). It never claims the provider call itself was cancelled.
import { isTransient, speechFailureOf, type SpeechFailure } from '../../../src/speech/stt-errors.ts';

/** The server answers within about 31 s in the worst case (15 s Saaras timeout, one retry); 35 s leaves the
 * server's own message room to arrive first, and keeps the wait before a clear message under 40 s. */
export const UPLOAD_TIMEOUT_MS = 35_000;

export interface SpeechUpload {
  readonly blob: Blob;
  readonly mime: string;
  readonly durationMs: number;
}

export type UploadOutcome<T> = { readonly ok: true; readonly data: T } | { readonly ok: false; readonly failure: SpeechFailure; readonly retry: boolean };

export interface UploadHandle<T> {
  readonly done: Promise<UploadOutcome<T>>;
  /** Stops waiting now; `done` resolves with `cancelled`. A late server answer is ignored. */
  cancel(): void;
}

export function startUpload<T>(url: string, rec: SpeechUpload, commandId: string, timeoutMs = UPLOAD_TIMEOUT_MS): UploadHandle<T> {
  return startSpeechRequest<T>(url, { headers: { 'Content-Type': rec.mime, 'X-Command-Id': commandId, 'X-Duration-Ms': String(Math.round(rec.durationMs)) }, body: rec.blob }, timeoutMs);
}

/** Finale Phase 1 (fix 7): the same timeout, Cancel and categories for a JSON speech request (the recorded clip). */
export function startSpeechJson<T>(url: string, body: Record<string, unknown>, timeoutMs = UPLOAD_TIMEOUT_MS): UploadHandle<T> {
  return startSpeechRequest<T>(url, { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, timeoutMs);
}

function startSpeechRequest<T>(url: string, init: { headers: Record<string, string>; body: Blob | string }, timeoutMs: number): UploadHandle<T> {
  const ctrl = new AbortController();
  let why: 'cancelled' | 'timeout' | null = null;
  const timer = setTimeout(() => {
    why = 'timeout';
    ctrl.abort();
  }, timeoutMs);
  const fail = (failure: SpeechFailure): UploadOutcome<T> => ({ ok: false, failure, retry: isTransient(failure) });
  const done = (async (): Promise<UploadOutcome<T>> => {
    try {
      const res = await fetch(url, { method: 'POST', credentials: 'same-origin', signal: ctrl.signal, headers: init.headers, body: init.body });
      const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (why) return fail(why);
      if (!res.ok) return fail(speechFailureOf(json, res.status));
      return { ok: true, data: json as T };
    } catch {
      return fail(why ?? 'offline');
    } finally {
      clearTimeout(timer);
    }
  })();
  return {
    done,
    cancel() {
      if (why) return;
      why = 'cancelled';
      ctrl.abort();
    },
  };
}
