// Optional translation cross-check (GL_SECOND_TRANSLATOR=1, default off; UI label "Cross-check").
// A second machine translation of the same Tamil source, from Sarvam-Translate: the SAME vendor as the main
// translation (Mayura), so it is a second opinion from the same provider, never a check by a different vendor. Only ANCHORS are
// compared between the two Hindi outputs: numbers and amounts, rate-card item names (the case's domain card) and
// urgency words. A difference is a warn-only notice for the mechanic: it never blocks sending, never changes the Hindi
// the customer gets, and is not written to the ledger. No AI here: digit normalisation, alias tables, word lists.
import type { RateCard } from '../engine/rate-card.ts';
import { enName, hindiItemKeys, hindiUrgency } from './answer-meaning.ts';
import { numbersIn } from './numbers.ts';

export const CROSS_CHECK_KIND = 'anchor_cross_check';
export const CROSS_CHECK_PREFIX = 'A second translation differs on: ';

export type AnchorKind = 'number' | 'item' | 'urgency';
export interface AnchorDiff {
  readonly kind: AnchorKind;
  /** Plain English, e.g. "amount (450 vs 540)", "item Brake pad set", "urgency (now vs none)". */
  readonly label: string;
}
export interface CrossCheckNotice {
  readonly kind: typeof CROSS_CHECK_KIND;
  readonly detail: string;
  readonly anchors: readonly string[];
}

/** Tamil digits (U+0BE6..U+0BEF) to Western; Devanagari digits are handled by numbersIn. */
export const normaliseTamilDigits = (s: string): string => s.replace(/[௦-௯]/gu, (d) => String(d.charCodeAt(0) - 0x0be6));

const numbersOf = (t: string): Set<number> => numbersIn(normaliseTamilDigits(t));
const sorted = (xs: Iterable<number | string>) => [...xs].sort((a, b) => (typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b))));
const list = (xs: Iterable<number | string>) => sorted(xs).join(', ') || 'none';
const sameSet = <T>(a: Set<T>, b: Set<T>) => a.size === b.size && [...a].every((x) => b.has(x));

/** Anchor differences between the main Hindi and the second Hindi of the same source. Empty = the anchors agree. */
export function compareAnchors(primary: string, second: string, card: RateCard): AnchorDiff[] {
  const out: AnchorDiff[] = [];
  const na = numbersOf(primary);
  const nb = numbersOf(second);
  if (!sameSet(na, nb)) out.push({ kind: 'number', label: `amount or number (${list(na)} vs ${list(nb)})` });
  const ia = hindiItemKeys(primary, card);
  const ib = hindiItemKeys(second, card);
  for (const k of sorted(new Set([...ia, ...ib]))) if (ia.has(String(k)) !== ib.has(String(k))) out.push({ kind: 'item', label: `item ${enName(card, String(k))}` });
  const ua = hindiUrgency(primary);
  const ub = hindiUrgency(second);
  if (!sameSet(ua, ub)) out.push({ kind: 'urgency', label: `urgency (${list(ua)} vs ${list(ub)})` });
  return out;
}

/** The warn-only notice for a set of differences, or null when the anchors agree. */
export function crossCheckNotice(diffs: readonly AnchorDiff[]): CrossCheckNotice | null {
  if (diffs.length === 0) return null;
  const anchors = diffs.map((d) => d.label);
  return { kind: CROSS_CHECK_KIND, detail: `${CROSS_CHECK_PREFIX}${anchors.join('; ')}`, anchors };
}
