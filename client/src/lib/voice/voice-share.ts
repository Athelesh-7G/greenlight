// Lane A (A5) logic, shared by scripts/voice-share.ts and the home page's hands-free section (guide-heroes-open,
// DEC-405): how many S1 walkthrough steps voice can run, can only prepare, or cannot reach. Counts only, read from the
// voice registry and the walkthrough steps; it makes no claim.
import { STEPS, type StepId } from '../../sample/walkthrough.ts';
import { isTapOnly, VOICE_ACTIONS } from './registry.ts';

/**
 * The control each S1 step asks the user to press (data-action), as walkthrough.ts guide() names it for that step.
 * A step with two controls lists both; the step counts by its first (the decisive one).
 */
export const S1_CONTROLS: Record<StepId, readonly string[]> = {
  clip: ['use-transcript'],
  findings: ['accept-finding', 'dismiss-finding'],
  send: ['send'],
  ask: ['send-question'],
  answer: ['send-answer'],
  // taps-and-stats Task A: no Review step; choosing is the budget and the ticks, then Confirm on the same screen.
  choose: ['save-budget', 'tick-item'],
  confirm: ['confirm'],
  receipt: ['open-receipt'],
  verify: ['tamper'],
};

export type Share = 'voice-run' | 'voice-prepared' | 'tap-only';
export function classify(action: string): Share {
  // Policy v2 (DEC-303): a tap-only control is only highlighted by voice; the person still taps it.
  if (isTapOnly(action)) return 'tap-only';
  const entries = VOICE_ACTIONS.filter((a) => a.dataAction === action);
  if (entries.some((a) => a.kind === 'do' || a.kind === 'navigate')) return 'voice-run';
  if (entries.some((a) => a.kind === 'prepare')) return 'voice-prepared';
  return 'tap-only';
}

/** Policy v2 (DEC-303): voice can point at (highlight) a tap-only control; the person still taps it. Counted apart. */
export const highlighted = (action: string): boolean => VOICE_ACTIONS.some((a) => a.dataAction === action && a.kind === 'prepare');

export interface ShareRow {
  readonly step: StepId;
  readonly control: string;
  readonly share: Share;
  readonly voice_highlights?: boolean;
}
export function voiceShareRows(): ShareRow[] {
  return STEPS.map((s) => {
    const control = S1_CONTROLS[s.id][0]!;
    const share = classify(control);
    return { step: s.id, control, share, ...(share === 'tap-only' ? { voice_highlights: highlighted(control) } : {}) };
  });
}
export function voiceShareTotals(rows: readonly ShareRow[] = voiceShareRows()) {
  const count = (k: Share) => rows.filter((r) => r.share === k).length;
  return {
    steps: rows.length,
    'voice-run': count('voice-run'),
    'voice-prepared': count('voice-prepared'),
    'tap-only': count('tap-only'),
    'tap-only-voice-highlights': rows.filter((r) => r.share === 'tap-only' && highlighted(r.control)).length,
  };
}
