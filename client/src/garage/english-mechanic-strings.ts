// DEC-397: the workspace strings of an English-speaking mechanic's case. The fixed strings (strings.ts) name the
// mechanic's language as Tamil and the customer's as Hindi; here the mechanic speaks English and the customer Hindi or
// Telugu. The workspace shows English only (no Tamil or Hindi side), so this needs no new Tamil, Hindi or Telugu text.
// The English is rewritten customer language first ("Hindi" -> Telugu for a Telugu customer), then "Tamil" and
// "Tanglish" -> "English"; the strings where that rewrite would read wrong have an explicit override.
import type { Pair } from '../ui/tx.tsx';
import { forDomain, G, type GarageDomain, type GKey } from './strings.ts';

export type EnCustomer = 'hi' | 'te';

export const EN_MECH_OVERRIDES: Readonly<Partial<Record<GKey, string>>> = {
  typeLabel: 'Type in English',
  searchCard: 'Search: brake, chain, horn…',
  simplerHint: 'Use simpler words: one short sentence per item, for example "Change the brake now."',
  // The English-source gate names its script problem in the detail itself (riskKey shows the detail); kept true here.
  riskLeakTamil: 'The translation is not in the customer\'s script.',
  riskLeakTanglish: 'The translation contains words you did not say.',
  // The committed clip IS Tamil; an English case never offers it (server 409 CLIP_LANGUAGE), so the text stays as is.
  liveClipNote: G.liveClipNote.en,
};

/** DEC-397: a workspace string for an English-speaking mechanic's case: English only, in the case's domain. */
export function englishWorkspacePair(k: GKey, c: EnCustomer, domain: GarageDomain = 'garage'): Pair {
  const o = EN_MECH_OVERRIDES[k];
  const base = forDomain({ en: o ?? G[k].en }, domain).en;
  if (o !== undefined) return { en: base };
  const en = (c === 'te' ? base.replace(/\bHindi\b/g, 'Telugu') : base).replace(/\bTamil\b/g, 'English').replace(/\bTanglish\b/g, 'English');
  return { en };
}
