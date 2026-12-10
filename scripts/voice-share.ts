// Lane A (A5): how many S1 walkthrough steps voice can run, can only prepare, or cannot reach. Numbers only: it
// reads the voice registry (client/src/lib/voice/registry.ts) and the walkthrough steps (client/src/sample/
// walkthrough.ts) and prints a count; it makes no claim. Usage: node scripts/voice-share.ts [--json]
import { PREPARE_ONLY, VOICE_ACTIONS, VOICE_NEVER } from '../client/src/lib/voice/registry.ts';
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
  choose: ['save-budget', 'review'],
  confirm: ['confirm'],
  receipt: ['open-receipt'],
  verify: ['tamper'],
};

type Share = 'voice-run' | 'voice-prepared' | 'tap-only';
export function classify(action: string): Share {
  if ((VOICE_NEVER as readonly string[]).includes(action)) return 'tap-only';
  const entries = VOICE_ACTIONS.filter((a) => a.dataAction === action);
  if (entries.some((a) => a.kind === 'do' || a.kind === 'navigate')) return 'voice-run';
  if (entries.some((a) => a.kind === 'prepare') || (PREPARE_ONLY as readonly string[]).includes(action)) return entries.length ? 'voice-prepared' : 'tap-only';
  return 'tap-only';
}

const rows = STEPS.map((s) => ({ step: s.id, control: S1_CONTROLS[s.id][0]!, share: classify(S1_CONTROLS[s.id][0]!) }));
const count = (k: Share) => rows.filter((r) => r.share === k).length;
const totals = { steps: rows.length, 'voice-run': count('voice-run'), 'voice-prepared': count('voice-prepared'), 'tap-only': count('tap-only') };

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ rows, totals }, null, 2));
} else {
  for (const r of rows) console.log(`${r.step.padEnd(9)} ${r.control.padEnd(16)} ${r.share}`);
  console.log(`steps ${totals.steps}  voice-run ${totals['voice-run']}  voice-prepared ${totals['voice-prepared']}  tap-only ${totals['tap-only']}`);
}
