// Zod schemas for Sarvam REST responses (verified against docs.sarvam.ai on 2026-11-28; see docs/PLATFORM_FACTS.md).
import { z } from 'zod';

export const SttResponse = z.object({
  request_id: z.string().nullable().optional(),
  transcript: z.string(),
  language_code: z.string().nullable().optional(),
  language_probability: z.number().nullable().optional(),
});
export type SttResponse = z.infer<typeof SttResponse>;

export const TranslateResponse = z.object({
  request_id: z.string().nullable().optional(),
  translated_text: z.string(),
  source_language_code: z.string().optional(),
});
export type TranslateResponse = z.infer<typeof TranslateResponse>;

export const TtsResponse = z.object({
  request_id: z.string().nullable().optional(),
  audios: z.array(z.string()).min(1),
});
export type TtsResponse = z.infer<typeof TtsResponse>;

export const STT_MODES = ['transcribe', 'translate', 'verbatim', 'translit', 'codemix'] as const;
export const MAYURA_MODES = ['formal', 'modern-colloquial', 'classic-colloquial', 'code-mixed'] as const;
