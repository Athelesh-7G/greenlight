// Lane A (A5): how many S1 walkthrough steps voice can run, can only prepare, or cannot reach. Numbers only: it
// reads the voice registry (client/src/lib/voice/registry.ts) and the walkthrough steps (client/src/sample/
// walkthrough.ts) and prints a count; it makes no claim. Usage: node scripts/voice-share.ts [--json]
import { VOICE_ACTIONS, isTapOnly } from '../client/src/lib/voice/registry.ts';
import { STEPS, type StepId } from '../client/src/sample/walkthrough.ts';

/**
 * The control each S1 step asks the user to press (data-action), as walkthrough.ts guide() names it for that step.
 * A step with two controls lists both; the step counts by its first (the decisive one).
 */
const S1_CONTROLS: Record<StepId, readonly string[]> = {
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

type Share = 'voice-run' | 'voice-prepared' | 'tap-only';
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

const rows = STEPS.map((s) => {
  const control = S1_CONTROLS[s.id][0]!;
  const share = classify(control);
  return { step: s.id, control, share, ...(share === 'tap-only' ? { voice_highlights: highlighted(control) } : {}) };
});
const count = (k: Share) => rows.filter((r) => r.share === k).length;
const totals = {
  steps: rows.length,
  'voice-run': count('voice-run'),
  'voice-prepared': count('voice-prepared'),
  'tap-only': count('tap-only'),
  'tap-only-voice-highlights': rows.filter((r) => r.share === 'tap-only' && highlighted(r.control)).length,
};

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ rows, totals }, null, 2));
} else {
  for (const r of rows) console.log(`${r.step.padEnd(9)} ${r.control.padEnd(16)} ${r.share}${r.share === 'tap-only' && highlighted(r.control) ? ' (voice highlights it; the tap does it)' : ''}`);
  console.log(`steps ${totals.steps}  voice-run ${totals['voice-run']}  voice-prepared ${totals['voice-prepared']}  tap-only ${totals['tap-only']} (of which voice highlights ${totals['tap-only-voice-highlights']})`);
}
