// B6: the provenance chips' wording, shared by server views and the client. Pure; no imports beyond types.
import type { Provenance } from '../engine/provenance.ts';

const MODEL: Record<string, string> = { 'saaras:v4': 'Saaras v4', 'mayura:v1': 'Mayura v1', 'bulbul:v4-flash': 'Bulbul v4 Flash', 'bulbul:v3': 'Bulbul v3', 'bulbul:v2': 'Bulbul v2' };
export const modelName = (model: string): string => MODEL[model] ?? model;

export interface ProvenanceView {
  readonly source: 'recorded' | 'live';
  /** "Recorded from Sarvam · Mayura v1" or "Live · Mayura v1". */
  readonly label: string;
  /** "Matches a recorded result" when typed text equalled a recorded phrase; null otherwise. */
  readonly match_label: string | null;
  /** "Synthetic customer voice" / "Synthetic mechanic voice" when the STT input was a Bulbul voice; null otherwise. */
  readonly voice_label: string | null;
  readonly voice: Provenance['voice'];
  /** B6b: recorded translation selected from this many recorded takes (null = a single take). */
  readonly takes: number | null;
  readonly model: string;
  readonly mode: string | null;
  readonly captured_at: string | null;
  readonly scenario_id: string | null;
  readonly step_id: string | null;
  readonly stage: Provenance['stage'];
}

export const COMPUTED_LABEL = 'Computed by Greenlight';
export const RECORDED_NOTE = 'Recorded result, not a live request.';
export const EXACT_MATCH_NOTE = 'Matches a recorded result (recorded from Sarvam); not a new translation.';

export function provenanceView(p: Provenance): ProvenanceView {
  const name = modelName(p.model);
  return {
    source: p.source,
    label: p.source === 'recorded' ? `Recorded from Sarvam · ${name}` : `Live · ${name}`,
    match_label: p.source === 'recorded' && p.match === 'exact-text-match' ? 'Matches a recorded result' : null,
    voice: p.voice,
    takes: p.takes && p.takes > 1 ? p.takes : null,
    // Finale Phase 1 (fix 7): a LIVE transcription whose input was the maintainer's committed clip, not the microphone.
    voice_label: p.voice === 'synthetic_customer' ? 'Synthetic customer voice' : p.voice === 'synthetic_mechanic' ? 'Synthetic mechanic voice' : p.source === 'live' && p.voice === 'maintainer' ? "Recorded clip (the maintainer's own voice), transcribed live" : null,
    model: p.model,
    mode: p.mode,
    captured_at: p.captured_at,
    scenario_id: p.scenario_id,
    step_id: p.step_id,
    stage: p.stage,
  };
}

/** Bulbul chip for audio that exists (recorded file in Sample mode, a live request otherwise). */
export const audioLabel = (sample: boolean, model = 'bulbul:v4-flash'): string => (sample ? `Recorded from Sarvam · ${modelName(model)}` : `Live · ${modelName(model)}`);
