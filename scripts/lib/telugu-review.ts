// Lane T (T3/T4): apply a native Telugu speaker's edited review CSV to a Telugu table. Pure (no I/O).
// Columns: key, english, tamil, draft_telugu, corrected_telugu, ok (y/n). A row with ok=y becomes reviewed: true with
// corrected_telugu when filled, else draft_telugu. ok=n (or blank) keeps reviewed: false (a filled correction is kept as
// the new draft). Any problem rejects the whole file (nothing is half-applied).
import { usable, type TeluguTable } from '../../src/render/telugu.ts';

export const HEADER = ['key', 'english', 'tamil', 'draft_telugu', 'corrected_telugu', 'ok'] as const;

export interface ReviewResult {
  readonly table: TeluguTable;
  readonly reviewed: number;
  readonly corrected: number;
  readonly pending: number;
  readonly errors: readonly string[];
}

export function applyReview(table: TeluguTable, rows: readonly (readonly string[])[]): ReviewResult {
  const errors: string[] = [];
  const [head, ...body] = rows;
  const idx = Object.fromEntries(HEADER.map((h) => [h, (head ?? []).map((c) => c.trim().toLowerCase()).indexOf(h)])) as Record<(typeof HEADER)[number], number>;
  for (const h of HEADER) if (idx[h] < 0) errors.push(`missing column "${h}"`);
  if (errors.length > 0) return { table, reviewed: 0, corrected: 0, pending: 0, errors };
  const entries = { ...table.entries };
  const seen = new Set<string>();
  let reviewed = 0;
  let corrected = 0;
  let pending = 0;
  body.forEach((r, i) => {
    const at = `row ${i + 2}`;
    const get = (h: (typeof HEADER)[number]) => (r[idx[h]] ?? '').trim();
    const key = get('key');
    const e = entries[key];
    if (!e) return void errors.push(`${at}: unknown key "${key}"`);
    // A string whose English ends in a space is a prefix joined to more text (r.share_intro): keep that tail.
    const tail = /\s$/.test(e.english);
    const text_ = (h: 'english' | 'corrected_telugu' | 'draft_telugu') => (tail ? (r[idx[h]] ?? '').trimStart() : get(h));
    if (seen.has(key)) return void errors.push(`${at}: key "${key}" appears twice`);
    seen.add(key);
    if (text_('english') !== e.english) return void errors.push(`${at}: "${key}" English changed since the CSV was made (re-export it)`);
    const ok = get('ok').toLowerCase();
    if (!['y', 'n', ''].includes(ok)) return void errors.push(`${at}: ok must be y or n (got "${get('ok')}")`);
    const fix = get('corrected_telugu') ? text_('corrected_telugu').normalize('NFC') : '';
    const text = fix || (get('draft_telugu') ? text_('draft_telugu').normalize('NFC') : '') || e.text;
    const next = { ...e, text: text || null, reviewed: ok === 'y' };
    if (ok === 'y' && !usable(next)) return void errors.push(`${at}: "${key}" has no usable Telugu (empty, or a {placeholder} of the English is missing)`);
    if (fix) corrected += 1;
    if (ok === 'y') reviewed += 1;
    else pending += 1;
    entries[key] = next;
  });
  return errors.length > 0 ? { table, reviewed: 0, corrected: 0, pending: 0, errors } : { table: { ...table, entries }, reviewed, corrected, pending, errors };
}
