// Translation provider interface (Mayura). Always model mayura:v1, mode code-mixed (DEC-38, DEC-56).
import type { Provenance } from '../engine/provenance.ts';
import { defaultHttpDeps, sarvamRequest, type HttpDeps } from './http.ts';
import { TranslateResponse } from './sarvam-schemas.ts';

export type LangCode = 'hi-IN' | 'ta-IN' | 'en-IN' | 'te-IN';

export interface TranslateOptions {
  readonly model: 'mayura:v1';
  readonly mode: 'code-mixed';
  readonly speaker_gender: 'Male' | 'Female';
}

export interface TranslateProvider {
  label(opts: TranslateOptions): string;
  translate(text: string, source: LangCode, target: LangCode, opts: TranslateOptions): Promise<string>;
  /** B6: the recorded provider says where its result came from (same key as translate); live providers omit it. */
  provenance?(text: string, source: LangCode, target: LangCode, opts: TranslateOptions): Provenance | null;
}

export const MAYURA_MAX_CHARS = 1000;
/** Measured Mayura latency is about 0.5-2.2 s per call (PLATFORM_FACTS 8.4; finale Phase 0: 1.3-2.6 s for a whole
 * step). Finale Phase 1: 4.5 s per attempt (about 2x the slowest measured call), one retry on timeout/connection error,
 * so a hanging Mayura fails a Send after at most 4.5 + 0.75 (backoff) + 4.5 = about 9.75 s (was 16.8 s measured). */
export const MAYURA_TIMEOUT_MS = 4_500;

export function sarvamTranslate(apiKey: string, http: HttpDeps = defaultHttpDeps): TranslateProvider {
  return {
    label: (o) => `sarvam/${o.model}`,
    async translate(text, source, target, opts) {
      if (text.length > MAYURA_MAX_CHARS) throw new Error(`input is ${text.length} chars; Mayura accepts ${MAYURA_MAX_CHARS}`);
      const res = await sarvamRequest(
        {
          path: '/translate',
          apiKey,
          timeoutMs: MAYURA_TIMEOUT_MS,
          body: () => ({ input: text, source_language_code: source, target_language_code: target, model: opts.model, mode: opts.mode, speaker_gender: opts.speaker_gender }),
        },
        http,
      );
      return TranslateResponse.parse(res.json).translated_text;
    },
  };
}
