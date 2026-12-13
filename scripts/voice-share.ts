// Lane A (A5): how many S1 walkthrough steps voice can run, can only prepare, or cannot reach. Numbers only: it
// reads the voice registry (client/src/lib/voice/registry.ts) and the walkthrough steps (client/src/sample/
// walkthrough.ts) and prints a count; it makes no claim. The logic lives in client/src/lib/voice/voice-share.ts, so
// the home page shows the same counts (DEC-405). Usage: node scripts/voice-share.ts [--json]
import { highlighted, voiceShareRows, voiceShareTotals } from '../client/src/lib/voice/voice-share.ts';

export { classify, highlighted } from '../client/src/lib/voice/voice-share.ts';

const rows = voiceShareRows();
const totals = voiceShareTotals(rows);

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ rows, totals }, null, 2));
} else {
  for (const r of rows) console.log(`${r.step.padEnd(9)} ${r.control.padEnd(16)} ${r.share}${r.share === 'tap-only' && highlighted(r.control) ? ' (voice highlights it; the tap does it)' : ''}`);
  console.log(`steps ${totals.steps}  voice-run ${totals['voice-run']}  voice-prepared ${totals['voice-prepared']}  tap-only ${totals['tap-only']} (of which voice highlights ${totals['tap-only-voice-highlights']})`);
}
