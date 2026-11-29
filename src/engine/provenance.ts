// B6 (additive, evidence only; never read by the fold): where a provider-derived text came from. "recorded" means a
// real Sarvam output captured once by `npm run record:samples` and replayed by hash in Sample mode; "live" means a
// request made now. The engine stores it on the four speech events so the ledger and the receipt say which it was.
import { z } from 'zod';

export const ProvenanceSchema = z.strictObject({
  stage: z.enum(['stt', 'stt_translation_source', 'translation']),
  source: z.enum(['recorded', 'live']),
  provider: z.literal('sarvam'),
  model: z.string().min(1).max(40),
  mode: z.string().max(30).nullable(),
  /** ISO time the recorded output was captured; null for live. */
  captured_at: z.string().max(40).nullable(),
  scenario_id: z.string().max(20).nullable(),
  step_id: z.string().max(80).nullable(),
  /** "scenario-step": replayed inside its own sample step; "exact-text-match": typed text equal to a recorded phrase. */
  match: z.enum(['scenario-step', 'exact-text-match']).nullable(),
  /** Whose voice the STT input was: the maintainer's own recording or a labelled synthetic (Bulbul) voice. */
  voice: z.enum(['maintainer', 'synthetic_mechanic', 'synthetic_customer']).nullable(),
  /** B6b (additive): the recorded translation was selected from this many recorded takes (best-of-N, disclosed). */
  takes: z.number().int().min(1).max(50).optional(),
});
export type Provenance = z.infer<typeof ProvenanceSchema>;
export const ProvenanceList = z.array(ProvenanceSchema).max(4);
