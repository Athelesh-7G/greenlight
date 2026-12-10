// Lane T (DEC-360..369): Telugu ('te') as a customer language. Customer-facing Telugu comes from two committed tables,
// never from live translation: config/telugu/labels.json (rate-card item names, garage and RO cards) and
// config/telugu/strings.json (fixed template, receipt and customer-screen wording). Each entry is
// {english, text, reviewed}: `text` starts as a machine DRAFT (Sarvam-Translate, scripts/draft-telugu.ts) and becomes
// reviewed only through scripts/apply-telugu-review.ts with a native Telugu speaker's spreadsheet. An entry whose
// text is missing, or which lost a {placeholder} of its English, falls back to the English. Pure: no I/O (the JSON is
// bundled), so the server and the browser (/verify, receipt) read the same tables.
import { z } from 'zod';
import labelsJson from '../../config/telugu/labels.json' with { type: 'json' };
import stringsJson from '../../config/telugu/strings.json' with { type: 'json' };
import { labelFor, type Lang, type RateCard } from '../engine/rate-card.ts';

/** Customer languages: the rate-card languages plus Telugu (whose labels live in the Telugu table). */
export type CustomerLang = Lang | 'te';

const Entry = z.strictObject({ english: z.string().min(1), tamil: z.string().optional(), text: z.string().min(1).nullable(), reviewed: z.boolean() });
export const TeluguTableSchema = z.strictObject({ note: z.string(), entries: z.record(z.string().regex(/^[a-z][A-Za-z0-9_.]{1,60}$/), Entry) });
export type TeluguTable = z.infer<typeof TeluguTableSchema>;
export type TeluguEntry = z.infer<typeof Entry>;

const placeholders = (s: string) => [...s.matchAll(/\{[a-z_]+\}/g)].map((m) => m[0]).sort();
/** An entry's text is usable when present and it keeps every {placeholder} of its English exactly. */
export function usable(e: TeluguEntry): boolean {
  if (!e.text) return false;
  return JSON.stringify(placeholders(e.text)) === JSON.stringify(placeholders(e.english));
}

let tables: { labels: TeluguTable; strings: TeluguTable } = { labels: TeluguTableSchema.parse(labelsJson), strings: TeluguTableSchema.parse(stringsJson) };

/** Tests only: swap the tables; returns the function that restores the committed ones. */
export function setTeluguTablesForTest(next: { labels?: TeluguTable; strings?: TeluguTable }): () => void {
  const prev = tables;
  tables = { labels: next.labels ?? prev.labels, strings: next.strings ?? prev.strings };
  return () => {
    tables = prev;
  };
}
export const teluguTables = () => tables;

/** The Telugu item name from the label table (null when missing): never from translation (DEC-360). */
export function teLabel(key: string): string | null {
  const e = tables.labels.entries[key];
  return e && usable(e) ? e.text : null;
}

/** An item's name in a customer language; Telugu from the label table, English when the table has no usable entry. */
export function labelIn(card: RateCard, key: string, lang: CustomerLang): string {
  if (lang !== 'te') return labelFor(card, key, lang);
  return teLabel(key) ?? labelFor(card, key, 'en');
}

/** A Telugu string by key; the English when the table has no usable entry. Replaces {name} placeholders. */
export function teString(key: string, english: string, vars: Readonly<Record<string, string>> = {}): string {
  const e = tables.strings.entries[key];
  const base = e && usable(e) && e.english === english ? e.text! : english;
  return base.replace(/\{([a-z_]+)\}/g, (m, k: string) => vars[k] ?? m);
}

export interface TeluguReviewState {
  readonly labels: { readonly total: number; readonly reviewed: number };
  readonly strings: { readonly total: number; readonly reviewed: number };
  /** True when every label and every core-flow string has usable text and reviewed: true (the T5 gate). */
  readonly complete: boolean;
}
const count = (t: TeluguTable) => {
  const all = Object.values(t.entries);
  return { total: all.length, reviewed: all.filter((e) => e.reviewed && usable(e)).length };
};
export function teluguReviewState(): TeluguReviewState {
  const labels = count(tables.labels);
  const strings = count(tables.strings);
  return { labels, strings, complete: labels.total > 0 && strings.total > 0 && labels.reviewed === labels.total && strings.reviewed === strings.total };
}
