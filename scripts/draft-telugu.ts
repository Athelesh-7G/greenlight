// Lane T (T3/T4): DRAFT Telugu for the label and string tables with Sarvam-Translate (sarvam-translate:v1, formal,
// en-IN -> te-IN), one short call per entry (per text piece between {placeholders}, which are never sent). Paid; hard
// caps in paise by the app's conservative estimate (2 paise per started 10 characters), checked BEFORE every call and
// kept across runs in results/telugu-draft-spend.json. Resumable: an entry that already has text is skipped. Drafts are
// stored reviewed: false. Never prints the key.
//   node --env-file=.env scripts/draft-telugu.ts --estimate
//   node --env-file=.env scripts/draft-telugu.ts --labels      (cap 300)
//   node --env-file=.env scripts/draft-telugu.ts --strings     (cap 1100)
//   node scripts/draft-telugu.ts --csv [out-dir]             (writes the two review CSVs; no calls)
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { sarvamTranslateTelugu } from '../src/speech/translate-telugu.ts';
import { TeluguTableSchema, type TeluguTable } from '../src/render/telugu.ts';
import { estimatePaise } from '../server/spend.ts';
import { labelSources, stringSources, type Source } from './lib/telugu-sources.ts';
import { toCsv } from './lib/csv.ts';

const CAPS = { labels: 300, strings: 1100, smoke: 100 } as const;
const TOTAL_CAP = 1500;
type Category = keyof typeof CAPS;
const LEDGER = path.resolve('results/telugu-draft-spend.json');
const TABLE = { labels: path.resolve('config/telugu/labels.json'), strings: path.resolve('config/telugu/strings.json') } as const;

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

/** Text pieces between placeholders that carry letters (the only parts sent for translation). */
export const pieces = (english: string): string[] => english.split(/(\{[a-z_]+\})/).filter((p) => !/^\{[a-z_]+\}$/.test(p));

function plan(sources: readonly Source[], table: TeluguTable) {
  return sources.filter((s) => !table.entries[s.key]?.text || table.entries[s.key]!.english !== s.english);
}
const callsOf = (s: Source) => pieces(s.draftFrom ?? s.english).filter((p) => /\p{L}/u.test(p));

function readTable(file: string): TeluguTable {
  return TeluguTableSchema.parse(JSON.parse(readFileSync(file, 'utf8')));
}
function writeTable(file: string, t: TeluguTable): void {
  writeFileSync(file, `${JSON.stringify(t, null, 2)}\n`);
}

/** Make sure every source has an entry (text null until drafted); drop entries no source names. */
export function syncTable(t: TeluguTable, sources: readonly Source[]): TeluguTable {
  const entries: TeluguTable['entries'] = {};
  for (const s of sources) {
    const e = t.entries[s.key];
    entries[s.key] = e && e.english === s.english ? { ...e, ...(s.tamil ? { tamil: s.tamil } : {}) } : { english: s.english, ...(s.tamil ? { tamil: s.tamil } : {}), text: null, reviewed: false };
  }
  return { note: t.note, entries };
}

async function draft(category: 'labels' | 'strings', sources: readonly Source[]): Promise<void> {
  const key = process.env['SARVAM_API_KEY'] ?? '';
  if (!key) throw new Error('SARVAM_API_KEY not set (run with node --env-file=.env)');
  const tr = sarvamTranslateTelugu(key);
  const ledger = readLedger();
  let table = syncTable(readTable(TABLE[category]), sources);
  writeTable(TABLE[category], table);
  for (const s of plan(sources, table)) {
    const parts = s.draftFrom ? [s.draftFrom] : pieces(s.english);
    const need = parts.filter((p) => /\p{L}/u.test(p)).reduce((n, p) => n + estimatePaise(p.trim().length), 0);
    if (spent(ledger, category) + need > CAPS[category] || spent(ledger) + need > TOTAL_CAP) {
      console.log(`cap reached: ${category} ${spent(ledger, category)}/${CAPS[category]} paise, total ${spent(ledger)}/${TOTAL_CAP}; stopping before ${s.key}`);
      break;
    }
    const out: string[] = [];
    let ok = true;
    for (const p of parts) {
      if (!/\p{L}/u.test(p)) {
        out.push(p);
        continue;
      }
      const lead = p.match(/^\s*/)![0];
      const trail = p.match(/\s*$/)![0];
      const text = p.trim();
      let res = '';
      try {
        res = (await tr.translate(text, 'en-IN', 'te-IN')).trim();
      } catch (e) {
        ok = false;
        console.log(`  ${s.key}: call failed (${e instanceof Error ? e.name : 'error'})`);
      }
      // Every call is counted, failed or not (conservative).
      ledger.calls.push({ category, key: s.key, chars: text.length, est_paise: estimatePaise(text.length), ok: res !== '', at: new Date().toISOString() });
      writeFileSync(LEDGER, `${JSON.stringify(ledger, null, 2)}\n`);
      out.push(`${lead}${res}${trail}`);
    }
    if (!ok) continue;
    const text = s.draftFrom ? out.join('') : rebuild(s.english, out);
    table = { ...table, entries: { ...table.entries, [s.key]: { ...table.entries[s.key]!, text, reviewed: false } } };
    writeTable(TABLE[category], table);
    console.log(`  ${s.key}: drafted`);
  }
  console.log(`${category}: spent ${spent(ledger, category)} paise (cap ${CAPS[category]}); all categories ${spent(ledger)} (cap ${TOTAL_CAP})`);
}

/** Re-insert the placeholders between the translated pieces. */
function rebuild(english: string, translated: readonly string[]): string {
  const slots = [...english.matchAll(/\{[a-z_]+\}/g)].map((m) => m[0]);
  return translated.map((t, i) => `${t}${slots[i] ?? ''}`).join('');
}

function writeCsvs(outDir: string): void {
  for (const [category, sources, name] of [['labels', labelSources(), 'telugu-labels-review.csv'], ['strings', stringSources(), 'telugu-strings-review.csv']] as const) {
    const t = syncTable(readTable(TABLE[category]), sources);
    const rows = sources.map((s) => {
      const e = t.entries[s.key]!;
      return [s.key, s.english, s.tamil, e.text ?? '', '', e.reviewed ? 'y' : ''];
    });
    const file = path.join(outDir, name);
    writeFileSync(file, toCsv([['key', 'english', 'tamil', 'draft_telugu', 'corrected_telugu', 'ok'], ...rows]));
    console.log(`wrote ${file} (${rows.length} rows)`);
  }
}

const arg = process.argv[2] ?? '--estimate';
if (arg === '--estimate') {
  for (const [category, sources] of [['labels', labelSources()], ['strings', stringSources()]] as const) {
    const todo = plan(sources, syncTable(readTable(TABLE[category]), sources));
    const est = todo.reduce((n, s) => n + callsOf(s).reduce((m, p) => m + estimatePaise(p.trim().length), 0), 0);
    const chars = todo.reduce((n, s) => n + callsOf(s).reduce((m, p) => m + p.trim().length, 0), 0);
    console.log(`${category}: ${todo.length} to draft, ${chars} chars, estimate ${est} paise (cap ${CAPS[category]})`);
  }
  console.log(`spent so far: ${spent(readLedger())} paise`);
} else if (arg === '--labels') await draft('labels', labelSources());
else if (arg === '--strings') await draft('strings', stringSources());
else if (arg === '--csv') writeCsvs(process.argv[3] ?? path.join(os.homedir(), 'greenlight-audit/upgrade/lane-notes'));
else if (arg === '--sync') {
  writeTable(TABLE.labels, syncTable(readTable(TABLE.labels), labelSources()));
  writeTable(TABLE.strings, syncTable(readTable(TABLE.strings), stringSources()));
  console.log('tables synced');
} else throw new Error(`unknown argument ${arg}`);
