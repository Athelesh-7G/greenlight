// Speech hints (Saaras v4 `keyterms`) from the rate card, within the provider limit (Finale Phase 3, DEC-178).
// Limit: "up to 50 terms, each <= 64 chars", Sarvam speech-to-text docs, checked 2026-11-28 (docs/PLATFORM_FACTS.md).
// Hints go only to calls whose transcript is written in the role's own script (mechanic: the parallel ta-IN
// transcribe-mode call, DEC-60/61; customer: hi-IN), so each item's native-script forms come first.
//
// Rule (deterministic): for each item, in card order, list its forms: the native-script label and aliases in card
// order, then the Latin-script ones in card order; drop a form already taken or longer than 64 characters. Then take
// round by round: every item's 1st form, then every item's 2nd form, and so on, until 50. Every item gets hint slots
// (at least 3 each while the card has at most 16 items); no item's names are dropped wholesale for being last.
import type { RateCard } from '../engine/rate-card.ts';
import { packOf } from './domain-pack.ts';

export const KEYTERM_MAX = 50;
export const KEYTERM_MAX_CHARS = 64;
/** DEC-235: hints come from the card's first 15 items only. With the 35-item garage card, 50 slots cannot give every
 * item three forms; the first 15 (the original items, unchanged) keep exactly their DEC-178 hints, so the rehearsed
 * Guided-demo forms keep their slots. Later items are still matched by their aliases; they get no speech hint. The
 * RO card has 15 items, so all of them get hints. Reorder a card to change which items are hinted. */
export const KEYTERM_ITEMS = 15;

const TAMIL = /[஀-௿]/u;
const DEVANAGARI = /[ऀ-ॿ]/u;

export function keytermsFor(card: RateCard, role: 'mechanic' | 'customer' | 'english'): string[] {
  // DEC-397: 'english' = an English-speaking mechanic: the English label and the Latin-script aliases, label first.
  const native = role === 'mechanic' ? TAMIL : role === 'customer' ? DEVANAGARI : /\p{Script=Latin}/u;
  // DEC-376: a card alias the pack lists as a mishearing is matched in transcripts but never offered as a hint.
  const seen = new Set<string>(packOf(card).misheard_aliases ?? []);
  const perItem = card.items.slice(0, KEYTERM_ITEMS).map((i) => {
    const forms = role === 'mechanic' ? [i.labels.ta, ...i.aliases] : role === 'customer' ? [i.labels.hi, ...(i.aliases_hi ?? [])] : [i.labels.en.replace(/\s*\(.*\)$/, ''), ...i.aliases.filter((a) => /^[\p{Script=Latin}\s'-]+$/u.test(a))];
    const ordered = [...forms.filter((f) => native.test(f)), ...forms.filter((f) => !native.test(f))];
    const out: string[] = [];
    for (const f of ordered) {
      if (f.length > KEYTERM_MAX_CHARS || seen.has(f)) continue;
      seen.add(f);
      out.push(f);
    }
    return out;
  });
  const terms: string[] = [];
  for (let round = 0; terms.length < KEYTERM_MAX && perItem.some((f) => f.length > round); round++) {
    for (const forms of perItem) {
      if (terms.length >= KEYTERM_MAX) break;
      const f = forms[round];
      if (f !== undefined) terms.push(f);
    }
  }
  return terms;
}
