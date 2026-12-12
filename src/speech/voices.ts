// Voice configuration (config/voices.json): explicit model and speaker per customer language (DEC-37).
import { z } from 'zod';

const Voice = z.strictObject({
  model: z.string().regex(/^bulbul:[a-z0-9.-]+$/),
  speaker: z.string().regex(/^[a-z0-9_]+$/),
  pace: z.number().min(0.5).max(2),
  language_code: z.enum(['hi-IN', 'ta-IN', 'en-IN', 'te-IN']),
  alternative: z.string().regex(/^[a-z0-9_]+$/).optional(),
});
const VoicesFile = z.strictObject({ note: z.string(), voices: z.partialRecord(z.enum(['hi', 'ta', 'en', 'te']), Voice) });

export type Voice = z.infer<typeof Voice>;
export type Voices = Partial<Record<'hi' | 'ta' | 'en' | 'te', Voice>>;

export function parseVoices(input: unknown): Voices {
  return VoicesFile.parse(input).voices;
}
