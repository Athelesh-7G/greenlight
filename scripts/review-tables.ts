// B9 0.2: language review tables, generated from the source (never hand-maintained):
//   docs/TAMIL-REVIEW.md  (Selvam's workspace: client/src/garage/strings.ts + inline Tamil pairs)
//   docs/HINDI-REVIEW.md  (Deepak's phone: client/src/customer/strings.ts + inline Hindi pairs)
// Ordered by how visible each string is to a judge (the screen order of the guided demo). Columns: key | native |
// English | Correction (blank: none recorded; rows added after the main review show their own status: reviewed, from
// REVIEWED_AFTER, or "pending native review", from PENDING). Corrections from review are applied in the source and
// logged in docs/DECISIONS.md.
// Run: npm run review-tables
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { DISCLAIMER, PRIVACY_NOTICE, RECEIPT_TEXT, RO_URGENT } from '../src/render/receipt.ts';
import { fixedTemplatesFor } from '../src/render/templates.ts';

type Row = { key: string; native: string; en: string };
type LangName = 'Hindi' | 'Tamil' | 'Telugu';
/** Rows added after the main native review, still waiting for a reviewer (keyed by "key|English" or key). */
const PENDING: Partial<Record<LangName, Record<string, string>>> = {};
/** Rows added after the main native review and then reviewed (DEC-381). `match` is "key|English" (a key can repeat
 * across sections, e.g. "garage") or a bare key; `by` names the reviewer's role only, never a person. Telugu entries
 * are recorded here for completeness; the Telugu review file is docs/reviews/telugu-strings-reviewed.csv. */
const REVIEWED_AFTER: ReadonlyArray<{ lang: LangName; match: string; dec: string; date: string; by: string }> = [
  { lang: 'Hindi', match: 'fpTitle|Confirmation code', dec: 'DEC-322', date: '11 Dec 2026', by: 'a native Hindi speaker' },
  { lang: 'Hindi', match: 'fpCaption|A short code for this confirmation. Compare it on the receipt.', dec: 'DEC-322', date: '11 Dec 2026', by: 'a native Hindi speaker' },
  { lang: 'Hindi', match: 'fpQr', dec: 'DEC-322', date: '11 Dec 2026', by: 'a native Hindi speaker' },
  { lang: 'Hindi', match: 'fpQrAlt', dec: 'DEC-322', date: '11 Dec 2026', by: 'a native Hindi speaker' },
  { lang: 'Tamil', match: 'garage|Two-wheeler garage', dec: 'DEC-201', date: '11 Dec 2026', by: 'a native Tamil speaker (the maintainer)' },
  { lang: 'Tamil', match: 'ro|RO / water purifier service', dec: 'DEC-201', date: '11 Dec 2026', by: 'a native Tamil speaker (the maintainer)' },
  { lang: 'Tamil', match: 'crossCheck|Cross-check', dec: 'DEC-339', date: '11 Dec 2026', by: 'a native Tamil speaker (the maintainer)' },
  { lang: 'Tamil', match: 'crossCheckHint', dec: 'DEC-339', date: '11 Dec 2026', by: 'a native Tamil speaker (the maintainer)' },
  { lang: 'Tamil', match: 'priceSanity', dec: 'DEC-350', date: '11 Dec 2026', by: 'a native Tamil speaker (the maintainer)' },
  { lang: 'Hindi', match: 'ro.urgent_chip', dec: 'DEC-381', date: '11 Dec 2026', by: 'a native Hindi speaker' },
  { lang: 'Tamil', match: 'ro.urgent_chip', dec: 'DEC-381', date: '11 Dec 2026', by: 'a native Tamil speaker (the maintainer)' },
  { lang: 'Telugu', match: 't.ro_urgent_chip', dec: 'DEC-381', date: '11 Dec 2026', by: 'a native Telugu speaker' },
  { lang: 'Hindi', match: 'garage.urgent_chip', dec: 'DEC-382', date: '11 Dec 2026', by: 'a native Hindi speaker' },
  { lang: 'Hindi', match: 'receipt.urgent|Mechanic said: urgent', dec: 'DEC-382', date: '11 Dec 2026', by: 'a native Hindi speaker' },
  { lang: 'Hindi', match: 'ro.receipt.urgent', dec: 'DEC-382', date: '11 Dec 2026', by: 'a native Hindi speaker' },
  { lang: 'Tamil', match: 'ro.receipt.urgent', dec: 'DEC-382', date: '11 Dec 2026', by: 'a native Tamil speaker (the maintainer)' },
  { lang: 'Telugu', match: 'r.ro_urgent', dec: 'DEC-382', date: '11 Dec 2026', by: 'a native Telugu speaker' },
];
/** The urgency wording with its own review rows: the RO chip (DEC-381), the garage Hindi chip and the RO receipt line
 * (DEC-382). Garage Tamil chip wording is unchanged and not listed here. */
const urgencyRows = (lang: 'hi' | 'ta'): Row[] => {
  const ro = fixedTemplatesFor('ro-').urgent_chip;
  const garage = fixedTemplatesFor('c').urgent_chip;
  return [
    ...(lang === 'hi' ? [{ key: 'garage.urgent_chip', native: garage.hi, en: garage.en }] : []),
    { key: 'ro.urgent_chip', native: ro[lang], en: ro.en },
    { key: 'ro.receipt.urgent', native: RO_URGENT[lang], en: RO_URGENT.en },
  ];
};
const esc = (s: string) => s.replace(/\|/g, '\\|').replace(/\n/g, ' ');

/** Parses `key: { ta|hi: '…', en: '…' },` entries and the `// section` comments of a strings table, in file order. */
function parseTable(file: string, lang: 'ta' | 'hi'): Array<{ section: string; rows: Row[] }> {
  const out: Array<{ section: string; rows: Row[] }> = [{ section: 'General', rows: [] }];
  const str = `'((?:[^'\\\\]|\\\\.)*)'|"((?:[^"\\\\]|\\\\.)*)"`;
  const entry = new RegExp(`^\\s*(\\w+): \\{ (ta|hi|en): (?:${str}), (ta|hi|en): (?:${str}) \\},`);
  let inTable = false;
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (/^const S = \{/.test(line)) inTable = true;
    if (!inTable) continue;
    const c = /^\s*\/\/\s*(.+)$/.exec(line);
    if (c && !/^B\d/.test(c[1]!.trim())) out.push({ section: c[1]!.trim().replace(/^\w/, (x) => x.toUpperCase()), rows: [] });
    const m = entry.exec(line);
    if (!m) continue;
    const v1 = m[3] ?? m[4] ?? '';
    const v2 = m[6] ?? m[7] ?? '';
    const native = m[2] === lang ? v1 : v2;
    const en = m[2] === 'en' ? v1 : v2;
    out.at(-1)!.rows.push({ key: m[1]!, native: native.replace(/\\'/g, "'"), en: en.replace(/\\'/g, "'") });
  }
  return out.filter((s) => s.rows.length > 0);
}

/** Inline pairs elsewhere in the client (`{ en: '…', hi: '…' }` / `ta:`), with file:line as the key. */
function inlinePairs(lang: 'ta' | 'hi', skip: string[]): Row[] {
  const rows: Row[] = [];
  const walk = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(path.join(d, f)).isDirectory() ? walk(path.join(d, f)) : [path.join(d, f)]));
  for (const f of walk('client/src').filter((x) => /\.tsx?$/.test(x) && !/\.test\./.test(x) && !skip.includes(x))) {
    readFileSync(f, 'utf8')
      .split('\n')
      .forEach((line, i) => {
        const re = new RegExp(`en: (['"])((?:(?!\\1).)*)\\1,[^}]*?\\b${lang}: (['"])((?:(?!\\3).)*)\\3`, 'g');
        for (const m of line.matchAll(re)) rows.push({ key: `${f}:${i + 1}`, native: m[4]!, en: m[2]! });
      });
  }
  return rows;
}

function status(langName: LangName, r: Row): string {
  const hit = (m: string) => m === `${r.key}|${r.en}` || m === r.key;
  const done = REVIEWED_AFTER.find((x) => x.lang === langName && hit(x.match));
  if (done) return ` reviewed after the main review by ${done.by}, ${done.date} (${done.dec})`;
  const dec = PENDING[langName]?.[`${r.key}|${r.en}`] ?? PENDING[langName]?.[r.key];
  return dec ? ` pending native review (${dec})` : '';
}

function write(file: string, title: string, intro: string, sections: Array<{ section: string; rows: Row[] }>, langName: LangName) {
  const total = sections.reduce((n, s) => n + s.rows.length, 0);
  const lines = [`# ${title}`, '', intro, '', `Generated by \`npm run review-tables\` from the source; ${total} strings. Status: Tamil strings reviewed by a native Tamil speaker (the maintainer); Hindi strings reviewed by a native Hindi speaker; Telugu strings reviewed by a native Telugu speaker. Corrections from review are applied in the source and logged in docs/DECISIONS.md (for example DEC-373, Hindi item names). Rows added after that review say so in the Correction column, with who reviewed them and when.`, ''];
  for (const s of sections) {
    lines.push(`## ${s.section}`, '', `| key | ${langName} | English | Correction |`, '|---|---|---|---|');
    for (const r of s.rows) {
      lines.push(`| ${esc(r.key)} | ${esc(r.native)} | ${esc(r.en)} |${status(langName, r)} |`);
    }
    lines.push('');
  }
  writeFileSync(file, `${lines.join('\n')}`);
  console.log(`${file}: ${total} strings in ${sections.length} sections`);
}

// Hindi: order the customer keys by the screens a judge meets first.
const HI_ORDER: Array<[string, RegExp]> = [
  ['Every screen: title, stepper, language', /^(title|role|progress|step\w+|loading|reconnecting)$/],
  ['Findings from Selvam', /^(fromSelvam|chip\w+|waiting|listen\w*|wasPrice|approved|deferred|declined|needsReconfirm|reasonFrom|play|pause|resume|again|retryAudio|loadingAudio|audioFailed|audioUnavailable|speechPaused|sampleVoiceNote|browserVoice)$/],
  ['Asking a question', /^(speak\w+|mic|stop\w*|cancel|typeInstead|whatIHeard|sendQuestion|sendAsQuestion|recordAgain|yourText|next|askHint|sampleLines\w+|synthetic\w+|questionsTitle|waitingSelvam|understanding|sending|noSpeechApproves|tapToConfirm|unclear|unsupported|nothingHeard|speechError|needsKey|mic\w+|capped|tooLarge|dir\w+)$/],
  ['Budget', /^(setBudget\w*|budget\w+|saveBudget|saving|options|noOptions|narrow)$/],
  ['Choosing the work', /^(chooseWork|chooseTitle|chooseSpeakHint|later\w*|runningTotal|overBudget|review\w*|selectedCount|nextStepChoose)$/],
  ['Review and confirm', /^(reviewTitle|total|change|confirmWord|preparing\w*|priceChanged)$/],
  ['After confirming, receipt and errors', /^.*$/],
];
/** B9: the receipt's wording (src/render/receipt.ts) in hi or ta; template functions are shown with {a}/{b} slots. */
function receiptRows(lang: 'hi' | 'ta'): Row[] {
  const rows: Row[] = [];
  const en = RECEIPT_TEXT.en as unknown as Record<string, unknown>;
  const nat = RECEIPT_TEXT[lang] as unknown as Record<string, unknown>;
  const show = (v: unknown) => (typeof v === 'function' ? String((v as (a: string, b: string) => string)('{a}', '{b}')) : String(v ?? ''));
  for (const k of Object.keys(en)) if (show(nat[k]).trim()) rows.push({ key: `receipt.${k}`, native: show(nat[k]), en: show(en[k]) });
  rows.push({ key: 'receipt.DISCLAIMER', native: DISCLAIMER[lang], en: DISCLAIMER.en });
  rows.push({ key: 'receipt.PRIVACY_NOTICE', native: PRIVACY_NOTICE[lang], en: PRIVACY_NOTICE.en });
  return rows;
}
/** B9: Deepak's scripted lines in the scenarios, with the hand-written English shown under them. */
function scenarioLines(): Row[] {
  const rows: Row[] = [];
  for (const f of readdirSync('samples/scenarios').filter((x) => x.endsWith('.json')).sort()) {
    const sc = JSON.parse(readFileSync(path.join('samples/scenarios', f), 'utf8')) as { id: string; customer_lines: Array<{ line_id: string; text_hi: string; text_en?: string }> };
    for (const l of sc.customer_lines) rows.push({ key: `${sc.id}.${l.line_id}`, native: l.text_hi, en: l.text_en ?? '' });
  }
  return rows;
}
const hiAll = parseTable('client/src/customer/strings.ts', 'hi').flatMap((s) => s.rows);
const hiSections = HI_ORDER.map(([section]) => ({ section, rows: [] as Row[] }));
for (const r of hiAll) hiSections[HI_ORDER.findIndex(([, re]) => re.test(r.key))]!.rows.push(r);
const hiInline = inlinePairs('hi', ['client/src/customer/strings.ts']);
write('docs/HINDI-REVIEW.md', 'Hindi strings (Deepak\'s phone)', 'Every fixed Hindi string the customer can see, with its English twin. Content from the server templates (read-back, review line, confirmation) is reviewed in `src/render/` separately; recorded Sarvam outputs are not edited by hand.', [...hiSections.filter((s) => s.rows.length > 0), { section: 'Receipt (src/render/receipt.ts)', rows: receiptRows('hi') }, { section: 'Urgency wording: customer chip (src/render/templates.ts) and RO receipt line (src/render/receipt.ts)', rows: urgencyRows('hi') }, { section: "Deepak's scripted lines (samples/scenarios)", rows: scenarioLines() }, ...(hiInline.length ? [{ section: 'Inline pairs in components', rows: hiInline }] : [])], 'Hindi');

const taSections = parseTable('client/src/garage/strings.ts', 'ta');
const taInline = inlinePairs('ta', ['client/src/garage/strings.ts']);
write('docs/TAMIL-REVIEW.md', 'Tamil strings (Selvam\'s workspace)', 'Every fixed Tamil string the mechanic can see, with its English twin, in the order of the workspace. Written in B8/B9.', [...taSections, { section: 'Receipt (src/render/receipt.ts; the garage receipt)', rows: receiptRows('ta') }, { section: 'Urgency wording: customer chip (src/render/templates.ts) and RO receipt line (src/render/receipt.ts)', rows: urgencyRows('ta') }, ...(taInline.length ? [{ section: 'Inline pairs in components', rows: taInline }] : [])], 'Tamil');
