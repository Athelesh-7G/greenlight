// Deterministic steps around machine translation (DEC-56): strip a leading vocative before ta->hi, normalise
// item names back to the rate-card form after translation, and reject any translation that carries a number the
// speaker did not say (GL-9: customer-visible money and quantities come only from templates and the ledger).
import type { RateCard } from '../engine/rate-card.ts';
import { numbersIn } from './numbers.ts';

const VOCATIVE = /^\s*(அண்ணா|அண்ணே|அண்ணன்|anna|annan|anne)\b[\s,.!-]*/iu;

export function stripVocative(text: string): string {
  // \b does not work for Tamil letters, so check the Tamil forms explicitly.
  const t = text.trimStart();
  for (const v of ['அண்ணா', 'அண்ணே', 'அண்ணன்', 'भैया', 'भाई साहब', 'भाई']) {
    if (t.startsWith(v)) return t.slice(v.length).replace(/^[\s,.!-]+/u, '');
  }
  return t.replace(VOCATIVE, '');
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** "horns" -> "horn", "chains" -> "chain": English plurals of rate-card aliases become the rate-card form. */
export function normaliseItemNames(text: string, card: RateCard): string {
  let out = text;
  const latin = card.items.flatMap((i) => [...i.aliases, i.labels.en.replace(/\s*\(.*\)$/, '')]).filter((a) => /^[A-Za-z ]+$/.test(a));
  for (const a of latin.sort((x, y) => y.length - x.length)) {
    out = out.replace(new RegExp(`\\b(${escape(a)})(e?s)\\b`, 'gi'), '$1');
  }
  // Mayura sometimes spells brake as "break" (B0 and B3 evals); in a repair sentence it always means the part.
  out = out.replace(/\b([Bb])reak(s?)\b/g, '$1rake$2');
  return out;
}

export type GuardResult = { readonly ok: true } | { readonly ok: false; readonly extra: number[] };

/** Every number in the translation must also be in the source (by value, across scripts and languages). */
export function guardNumbers(source: string, translated: string): GuardResult {
  const allowed = numbersIn(source);
  const extra = [...numbersIn(translated)].filter((n) => !allowed.has(n));
  return extra.length === 0 ? { ok: true } : { ok: false, extra };
}
