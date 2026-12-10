// Lane T (T3/T4): apply an edited Telugu review CSV (telugu-labels-review.csv or telugu-strings-review.csv) to its
// table. Rows with ok=y become reviewed: true (corrected_telugu when filled). Atomic: any bad row writes nothing.
// Telugu is offered at case creation only when GL_TELUGU=1 AND every label and core string is reviewed (T5 gate).
//   node scripts/apply-telugu-review.ts <file.csv> [--dry]
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { TeluguTableSchema } from '../src/render/telugu.ts';
import { parseCsv } from './lib/csv.ts';
import { applyReview } from './lib/telugu-review.ts';

const file = process.argv[2];
if (!file) throw new Error('usage: node scripts/apply-telugu-review.ts <file.csv> [--dry]');
const rows = parseCsv(readFileSync(file, 'utf8'));
// Table by key: string keys carry a "c." / "t." / "r." prefix; label keys are rate-card keys.
const firstKey = rows[1]?.[0]?.trim() ?? '';
const target = path.resolve(/^[ctr]\./.test(firstKey) ? 'config/telugu/strings.json' : 'config/telugu/labels.json');
const table = TeluguTableSchema.parse(JSON.parse(readFileSync(target, 'utf8')));
const r = applyReview(table, rows);
if (r.errors.length > 0) {
  for (const e of r.errors) console.error(e);
  console.error(`not applied: ${r.errors.length} problem(s); ${path.relative(process.cwd(), target)} unchanged`);
  process.exit(1);
}
console.log(`${path.relative(process.cwd(), target)}: ${r.reviewed} reviewed (ok=y), ${r.corrected} corrected, ${r.pending} still draft`);
if (!process.argv.includes('--dry')) writeFileSync(target, `${JSON.stringify(r.table, null, 2)}\n`);
