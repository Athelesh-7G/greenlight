// Text-to-speech provider interface (inject a stub in tests). The Sarvam implementation always sends an explicit
// model and speaker (PLAN 9.1) and uses the shared error taxonomy in http.ts.
import { defaultHttpDeps, sarvamRequest, type HttpDeps } from './http.ts';
import { TtsResponse } from './sarvam-schemas.ts';
import type { Voice } from './voices.ts';

export interface TtsProvider {
  /** Short provider/model label for the usage log, e.g. "sarvam/bulbul:v4-flash". */
  label(voice: Voice): string;
  /** Returns WAV bytes. Throws ProviderError on provider failure. */
  synthesize(text: string, voice: Voice): Promise<Uint8Array>;
  /** B6: the recorded provider answers whether audio for this exact text exists here (no call, no fallback). */
  available?(text: string, voice: Voice): boolean;
}

export const TTS_TIMEOUT_MS = 30_000;

export function sarvamTts(apiKey: string, http: HttpDeps = defaultHttpDeps): TtsProvider {
  return {
    label: (voice) => `sarvam/${voice.model}`,
    async synthesize(text, voice) {
      const res = await sarvamRequest(
        {
          path: '/text-to-speech',
          apiKey,
          timeoutMs: TTS_TIMEOUT_MS,
          body: () => ({ text, language_code: voice.language_code, speaker: voice.speaker, model: voice.model, pace: voice.pace }),
        },
        http,
      );
      const parsed = TtsResponse.parse(res.json);
      return Buffer.concat(parsed.audios.map((a) => Buffer.from(a, 'base64')));
    },
  };
}
