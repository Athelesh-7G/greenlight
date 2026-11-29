// B6 Task 1: CLI-only usage report (the app never shows spend, credits or caps). Reads DATA_DIR/usage.jsonl
// (default data/usage.jsonl) and prints estimated paise per IST day and per provider against the configured caps.
// Run: npm run usage            (local data/)
//      docker compose exec greenlight node scripts/usage.ts   (inside the container; scripts/usage.ts is copied in)
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { loadConfig } from '../server/config.ts';
import { istDay } from '../server/spend.ts';

const config = loadConfig(process.env);
const file = path.join(path.resolve(config.dataDir), 'usage.jsonl');
let text = '';
try {
  text = readFileSync(file, 'utf8');
} catch {
  console.log(`No usage file at ${file} (no paid provider call has been made).`);
  process.exit(0);
}
type Line = { at: string; provider: string; est_paise: number; chars?: number; ms?: number };
const lines: Line[] = [];
for (const raw of text.split('\n')) {
  if (!raw.trim()) continue;
  try {
    lines.push(JSON.parse(raw) as Line);
  } catch {
    /* torn final line */
  }
}
const byDay = new Map<string, Map<string, { calls: number; paise: number }>>();
let total = 0;
for (const l of lines) {
  const day = istDay(new Date(l.at));
  const m = byDay.get(day) ?? new Map();
  const e = m.get(l.provider) ?? { calls: 0, paise: 0 };
  e.calls += 1;
  e.paise += l.est_paise;
  m.set(l.provider, e);
  byDay.set(day, m);
  total += l.est_paise;
}
const rs = (p: number) => `Rs ${(p / 100).toFixed(2)}`;
console.log(`Usage estimates from ${file} (estimates, not the Sarvam account balance)`);
for (const [day, m] of [...byDay.entries()].sort()) {
  const sum = [...m.values()].reduce((a, b) => a + b.paise, 0);
  console.log(`\n${day} (IST): ${sum} paise (${rs(sum)}) of the daily cap ${config.spendCapDailyPaise} paise`);
  for (const [prov, e] of [...m.entries()].sort()) console.log(`  ${prov.padEnd(28)} ${String(e.calls).padStart(5)} calls  ${String(e.paise).padStart(7)} paise`);
}
console.log(`\nTotal: ${total} paise (${rs(total)}) of the total cap ${config.spendCapTotalPaise} paise (GL_SPEND_TOTAL_PAISE).`);
