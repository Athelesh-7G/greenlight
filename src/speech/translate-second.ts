// Second translator for the optional anchor cross-check (GL_SECOND_TRANSLATOR=1, default off): Sarvam-Translate
// (sarvam-translate:v1), the SAME vendor as Mayura. Request shape per docs/PLATFORM_FACTS.md (2026-11-28): POST
// /translate with input, source_language_code, target_language_code, model; sarvam-translate supports mode "formal"
// only; input cap 2,000 characters. Its output is compared, never shown to the customer and never recorded.
import { defaultHttpDeps, sarvamRequest, type HttpDeps } from './http.ts';
import { TranslateResponse } from './sarvam-schemas.ts';
import type { LangCode } from './translate.ts';

export const SECOND_MODEL = 'sarvam-translate:v1';
export const SECOND_MAX_CHARS = 2000;
/** The cross-check gives up after this long (fail open: no notice). */
export const CROSS_CHECK_TIMEOUT_MS = 2_500;

export interface SecondTranslator {
  readonly label: string;
  translate(text: string, source: LangCode, target: LangCode, signal: AbortSignal): Promise<string>;
}

export function sarvamTranslateSecond(apiKey: string, http: HttpDeps = defaultHttpDeps): SecondTranslator {
  return {
    label: `sarvam/${SECOND_MODEL}`,
    async translate(text, source, target, signal) {
      if (text.length > SECOND_MAX_CHARS) throw new Error(`input is ${text.length} chars; ${SECOND_MODEL} accepts ${SECOND_MAX_CHARS}`);
      const res = await sarvamRequest(
        {
          path: '/translate',
          apiKey,
          timeoutMs: CROSS_CHECK_TIMEOUT_MS,
          signal,
          body: () => ({ input: text, source_language_code: source, target_language_code: target, model: SECOND_MODEL, mode: 'formal' }),
        },
        http,
      );
      return TranslateResponse.parse(res.json).translated_text;
    },
  };
}
