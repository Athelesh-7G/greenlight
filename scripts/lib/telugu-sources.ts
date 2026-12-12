// Lane T: every Telugu table entry the product reads, with its English source (and the Tamil, for the reviewer).
// One list for the drafting script, the review CSVs, the apply script and the table-consistency test.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { englishForTe, TE_CORE_KEYS } from '../../client/src/customer/strings.ts';
import { receiptTeluguSources, RECEIPT_TEXT } from '../../src/render/receipt.ts';
import { FIXED_TEMPLATES, fixedTemplateSources } from '../../src/render/templates.ts';

export interface Source {
  readonly key: string;
  /** Must equal the English the code passes to teString (the table entry is ignored otherwise). */
  readonly english: string;
  readonly tamil: string;
  /** What is sent for the draft when the English is an abbreviation (e.g. "pcs" -> "pieces"). */
  readonly draftFrom?: string;
}

interface CardFile {
  readonly items: ReadonlyArray<{ readonly key: string; readonly labels: { readonly en: string; readonly ta: string } }>;
}
const card = (root: string, file: string): CardFile => JSON.parse(readFileSync(path.join(root, file), 'utf8')) as CardFile;

/** Garage card (35) then RO card (15). */
export function labelSources(root = process.cwd()): Source[] {
  return [...card(root, 'config/rate-card.json').items, ...card(root, 'config/domains/ro/rate-card.json').items].map((i) => ({ key: i.key, english: i.labels.en, tamil: i.labels.ta }));
}

type Fn = (...a: string[]) => string;
const taOf = (k: string): string => {
  const v = (RECEIPT_TEXT.ta as unknown as Record<string, string | Fn>)[k];
  return typeof v === 'string' ? v : typeof v === 'function' ? (v.length <= 1 ? v('{a}') : v('{a}', '{b}')) : '';
};

/** The core-flow strings (DEC-366): customer screen, confirm button, templates, receipt. */
export function stringSources(): Source[] {
  const fixedTa = FIXED_TEMPLATES as unknown as Record<string, { ta: string }>;
  return [
    ...TE_CORE_KEYS.map((k) => ({ key: `c.${k}`, english: englishForTe(k), tamil: '' })),
    { key: 'c.x_confirm_amount', english: 'Confirm {amount}', tamil: '' },
    { key: 'c.x_confirming', english: 'Confirming…', tamil: '' },
    { key: 'c.x_preparing', english: 'Preparing…', tamil: '' },
    { key: 't.rupees', english: 'rupees', tamil: 'ரூபாய்' },
    { key: 't.paise', english: 'paise', tamil: 'பைசா' },
    { key: 't.pieces', english: 'pcs', tamil: 'எண்ணிக்கை', draftFrom: 'pieces' },
    { key: 't.budget', english: 'Your budget is {a}.', tamil: 'உங்கள் பட்ஜெட் {a}.' },
    { key: 't.readback', english: 'You selected: {items}. Total {total}. Tap the green button to confirm.', tamil: 'நீங்கள் தேர்ந்தெடுத்த வேலைகள்: {items}. மொத்தம் {total}. உறுதி செய்ய பச்சை பொத்தானை அழுத்துங்கள்.' },
    { key: 't.confirmed', english: 'You confirmed work worth {a}.', tamil: 'நீங்கள் {a} வேலைகளை உறுதி செய்தீர்கள்.' },
    ...fixedTemplateSources().map((s) => ({ ...s, tamil: s.key.startsWith('t.ro_') ? '' : (fixedTa[s.key.slice(2)]?.ta ?? '') })),
    ...receiptTeluguSources().map((s) => ({ ...s, tamil: taOf(s.key.slice(2)) })),
  ];
}
