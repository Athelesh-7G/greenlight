// Lane T (DEC-360): the Telugu translation path. Free-text sentences to and from Telugu go through Sarvam-Translate
// (sarvam-translate:v1, mode "formal": the only mode that model accepts), never Mayura; Mayura stays the Hindi path.
// Request shape as translate-second.ts (docs.sarvam.ai/api-reference-docs/text/translate, checked 2026-12-11 by the
// Telugu probe round 2: both models list te-IN). Item names never come from this provider: customer-facing item names
// come only from the Telugu rate-card label table (config/telugu/labels.json).
import { defaultHttpDeps, sarvamRequest, type HttpDeps } from './http.ts';
import { TranslateResponse } from './sarvam-schemas.ts';
import type { LangCode } from './translate.ts';
import { MAYURA_TIMEOUT_MS } from './translate.ts';

export const TELUGU_MODEL = 'sarvam-translate:v1';
export const TELUGU_MODE = 'formal';
export const TELUGU_MAX_CHARS = 2000;

export interface TeluguTranslator {
  readonly label: string;
  translate(text: string, source: LangCode, target: LangCode): Promise<string>;
}

export function sarvamTranslateTelugu(apiKey: string, http: HttpDeps = defaultHttpDeps): TeluguTranslator {
  return {
    label: `sarvam/${TELUGU_MODEL}`,
    async translate(text, source, target) {
      if (text.length > TELUGU_MAX_CHARS) throw new Error(`input is ${text.length} chars; ${TELUGU_MODEL} accepts ${TELUGU_MAX_CHARS}`);
      const res = await sarvamRequest(
        {
          path: '/translate',
          apiKey,
          // Same budget as the Hindi path (4.5 s per attempt, one retry on timeout).
          timeoutMs: MAYURA_TIMEOUT_MS,
          body: () => ({ input: text, source_language_code: source, target_language_code: target, model: TELUGU_MODEL, mode: TELUGU_MODE }),
        },
        http,
      );
      return TranslateResponse.parse(res.json).translated_text;
    },
  };
}
