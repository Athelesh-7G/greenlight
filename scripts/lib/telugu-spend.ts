// Lane T: the paid-call ledger of the Telugu scripts (results/telugu-draft-spend.json), shared by draft and smoke.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

export const CAPS = { labels: 300, strings: 1100, smoke: 100 } as const;
export const TOTAL_CAP = 1500;
export type Category = keyof typeof CAPS;
export const LEDGER = path.resolve('results/telugu-draft-spend.json');

interface Call {
  readonly category: Category;
  readonly key: string;
  readonly chars: number;
  readonly est_paise: number;
  readonly ok: boolean;
  readonly at: string;
}
interface Ledger {
  readonly note: string;
  calls: Call[];
}
export function readLedger(file = LEDGER): Ledger {
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Ledger) : { note: 'Lane T paid Sarvam calls (estimate: 2 paise per started 10 chars). Caps: labels 300, strings 1100, smoke 100, total 1500.', calls: [] };
}
export const spent = (l: Ledger, c?: Category) => l.calls.filter((x) => !c || x.category === c).reduce((s, x) => s + x.est_paise, 0);

