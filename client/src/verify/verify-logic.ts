// /verify logic (B4). Runs entirely in the browser: WebCrypto SHA-256 over the same canonical JSON the server uses,
// then a re-fold of the events with the real engine to recompute what was authorised and compare it with the printed
// receipt in the file. Nothing is sent anywhere.
import rateCardJson from '../../../config/rate-card.json';
import roRateCardJson from '../../../config/domains/ro/rate-card.json';
import { parseRateCard, type RateCard } from '../../../src/engine/rate-card.ts';
import { domainOfCase, type Domain } from '../../../src/understand/domain-pack.ts';
import { buildReceipt, checkPrintedReceipt, ReceiptError, RECEIPT_FORMAT, type PrintedCheck, type Receipt } from '../../../src/render/receipt.ts';
import { parseChainLines, verifyChainWith, webCryptoSha256, type ChainLine, type Sha256Hex } from '../../../src/ledger/verify-core.ts';

// DEC-230: both domain cards are bundled; a record's case ID prefix ("ro-" = RO service) picks the card, never the other.
const cards = new Map<Domain, RateCard>();
const CARD_JSON: Record<Domain, unknown> = { garage: rateCardJson, ro: roRateCardJson };
export const rateCardFor = (caseId: string): RateCard => {
  const d = domainOfCase(caseId);
  let c = cards.get(d);
  if (!c) cards.set(d, (c = parseRateCard(CARD_JSON[d])));
  return c;
};
const caseIdOf = (lines: readonly ChainLine[]): string => String((lines[0]?.event as { case_id?: unknown } | undefined)?.case_id ?? '');

export type VerifyReport =
  | { readonly kind: 'unreadable'; readonly message: string }
  | { readonly kind: 'invalid'; readonly seq: number; readonly reason: string; readonly plain: string }
  | { readonly kind: 'valid'; readonly length: number; readonly head: string; readonly receipt: Receipt | null; readonly note: string | null; readonly printed: PrintedCheck };

/** Plain-language reading of a chain failure. */
export function plainReason(seq: number, reason: string): string {
  if (/^hash mismatch/.test(reason)) return `Entry ${seq} was changed after it was recorded.`;
  if (/^prev_hash mismatch/.test(reason)) return `Entry ${seq} does not link to the entry before it: an entry was removed, added or moved.`;
  if (/^sequence gap/.test(reason)) return `Entries are missing or out of order at entry ${seq}.`;
  if (/cannot be hashed/.test(reason)) return `Entry ${seq} cannot be read.`;
  return reason;
}

export function parseRecordText(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

export async function verifyRecord(file: unknown, sha: Sha256Hex = webCryptoSha256): Promise<VerifyReport> {
  if (!file || typeof file !== 'object') return { kind: 'unreadable', message: 'This is not a Greenlight record file. Choose the .json file from "Download record".' };
  const f = file as { format?: unknown; receipt?: unknown; events?: unknown };
  if (f.format !== RECEIPT_FORMAT) return { kind: 'unreadable', message: `This file is not in the Greenlight record format (${RECEIPT_FORMAT}).` };
  const parsed = parseChainLines(f.events);
  if (!parsed.ok) return { kind: 'invalid', seq: parsed.seq, reason: parsed.reason, plain: parsed.seq > 0 ? `Entry ${parsed.seq} is damaged or incomplete.` : 'The file has no list of entries.' };
  const chain = await verifyChainWith(parsed.lines, sha);
  if (!chain.ok) return { kind: 'invalid', seq: chain.seq, reason: chain.reason, plain: plainReason(chain.seq, chain.reason) };
  return { kind: 'valid', length: chain.length, head: chain.head, ...recompute(parsed.lines, f.receipt) };
}

function recompute(lines: readonly ChainLine[], printed: unknown): { receipt: Receipt | null; note: string | null; printed: PrintedCheck } {
  const g = (printed as { generated_at?: unknown } | null)?.generated_at;
  const at = typeof g === 'string' && Number.isFinite(Date.parse(g)) ? g : String((lines.at(-1)?.event as { at?: unknown } | undefined)?.at ?? '2000-01-01T00:00:00.000Z');
  try {
    return { receipt: buildReceipt(lines, rateCardFor(caseIdOf(lines)), at), note: null, printed: checkPrintedReceipt(printed, lines) };
  } catch (err) {
    const msg = err instanceof ReceiptError && err.code === 'NO_CONFIRMATION' ? 'The entries are intact, but nothing in them was confirmed.' : `The entries are linked correctly, but they do not replay as a valid case (${err instanceof Error ? err.message : 'error'}).`;
    return { receipt: null, note: msg, printed: { ok: false, mismatches: [msg] } };
  }
}

export interface Tamper {
  readonly file: unknown;
  readonly seq: number;
  readonly key: string;
  readonly from_paise: number;
  readonly to_paise: number;
}

/** "Try tampering": a copy of the file in memory with one proposed price changed (the printed receipt is left alone). */
export function tamperOnePrice(file: unknown): Tamper | null {
  const copy = JSON.parse(JSON.stringify(file)) as { events?: { seq: number; event: { type?: string; payload?: { item?: { key: string; unit_price_paise: number } } } }[] };
  const line = copy.events?.find((l) => l.event?.type === 'ITEM_PROPOSED' && typeof l.event.payload?.item?.unit_price_paise === 'number');
  const item = line?.event.payload?.item;
  if (!line || !item) return null;
  const from = item.unit_price_paise;
  const to = from >= 10_000 ? from - 5_000 : from + 5_000;
  item.unit_price_paise = to;
  return { file: copy, seq: line.seq, key: item.key, from_paise: from, to_paise: to };
}
