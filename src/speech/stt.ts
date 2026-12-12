// Speech-to-text provider interface (Saaras). Tests inject stubs; the Sarvam implementation calls REST directly
// with explicit model, mode and language every time (PLAN 9.1, DEC-55). Audio stays in memory.
import type { Provenance } from '../engine/provenance.ts';
import { defaultHttpDeps, sarvamRequest, type HttpDeps } from './http.ts';
import { SttResponse } from './sarvam-schemas.ts';

export interface SttOptions {
  readonly model: string;
  readonly mode: 'transcribe' | 'codemix' | 'translate' | 'verbatim' | 'translit';
  /** BCP-47 such as ta-IN / hi-IN; null means auto-detect. */
  readonly language_code: string | null;
  readonly keyterms?: readonly string[];
}

export interface SttResult {
  readonly transcript: string;
  readonly language_code: string | null;
  readonly language_probability: number | null;
  /** B6: set by the recorded provider (Sample mode); live results carry none and are labelled live by the caller. */
  readonly provenance?: Provenance;
}

export interface SttProvider {
  label(opts: SttOptions): string;
  /** `signal` (Phase 1.1): the operation's signal; once aborted, no further attempt is made. */
  transcribe(audio: Uint8Array, mime: string, opts: SttOptions, signal?: AbortSignal): Promise<SttResult>;
}

/** Finale Phase 1: measured Saaras REST latency is 0.3-1.2 s for 3.5-10.6 s clips (Phase 0, direct and through the
 * tunnel); clips are at most 25 s. 15 s per attempt with one retry on timeout gives a worst case of about
 * 15 + 0.75 + 15 = 31 s before the server answers, inside the browser's 35 s upload timeout (was 60 s x 2 = 121 s). */
export const STT_TIMEOUT_MS = 15_000;
/** Phase 1.1: one speech operation (one or two parallel Saaras calls) ends here at the latest: no retry starts after
 * it and attempts still in flight are aborted locally. Two attempts plus backoff margin; under the browser's 35 s. */
export const STT_OPERATION_DEADLINE_MS = 2 * STT_TIMEOUT_MS + 2_000;
const extFor = (mime: string): string => (mime.includes('mp4') || mime.includes('m4a') || mime.includes('aac') ? 'm4a' : mime.includes('webm') ? 'webm' : mime.includes('ogg') ? 'ogg' : mime.includes('wav') ? 'wav' : mime.includes('mpeg') ? 'mp3' : 'bin');

export function sarvamStt(apiKey: string, http: HttpDeps = defaultHttpDeps): SttProvider {
  return {
    label: (o) => `sarvam/${o.model}`,
    async transcribe(audio, mime, opts, signal) {
      const form = () => {
        const f = new FormData();
        f.append('file', new Blob([audio], { type: mime.split(';')[0] ?? mime }), `clip.${extFor(mime)}`);
        f.append('model', opts.model);
        f.append('mode', opts.mode);
        if (opts.language_code) f.append('language_code', opts.language_code);
        if (opts.keyterms && opts.keyterms.length > 0) f.append('keyterms', JSON.stringify(opts.keyterms.slice(0, 50)));
        return f;
      };
      const res = await sarvamRequest({ path: '/speech-to-text', apiKey, timeoutMs: STT_TIMEOUT_MS, body: form, ...(signal ? { signal } : {}) }, http);
      const p = SttResponse.parse(res.json);
      return { transcript: p.transcript, language_code: p.language_code ?? null, language_probability: p.language_probability ?? null };
    },
  };
}
