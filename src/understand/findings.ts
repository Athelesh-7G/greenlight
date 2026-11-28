// Rule-based extraction of repair findings from the mechanic's corrected transcript (FR-M4, DEC-59: no LLM).
// Matches rate-card aliases (English, Tamil script, Tanglish); urgency is proposed only together with the exact
// clause that says it (GL-10); anything that names no known part goes to "Needs attention" (DEC-58).
import { normalizeForMatch } from '../engine/phrase.ts';
import type { RateCard } from '../engine/rate-card.ts';

export interface Finding {
  readonly index: number;
  readonly key: string;
  /** Exact substring of the transcript: the clauses that describe this item (the reason). */
  readonly source_phrase: string;
  readonly start: number;
  readonly end: number;
  readonly urgency: 'urgent' | 'can_wait' | 'unspecified';
  /** Exact clause that carries the urgency, or null. */
  readonly urgency_phrase: string | null;
}

export interface Unmatched {
  readonly index: number;
  readonly text: string;
  readonly start: number;
  readonly end: number;
}

export interface Extraction {
  readonly findings: readonly Finding[];
  readonly unmatched: readonly Unmatched[];
}

const URGENT = ['urgent', 'urgently', 'immediately', 'right now', 'அர்ஜெண்ட்', 'அர்ஜென்ட்', 'அவசரம்', 'அவசரமா', 'இப்பவே', 'இப்போதே', 'உடனே', 'romba mukkiyam', 'ரொம்ப முக்கியம்', 'udane', 'ippove', 'ippave'];
const CAN_WAIT = ['அப்புறம் பார்த்துக்கலாம்', 'அப்புறம்', 'அப்பறம்', 'பிறகு', 'later', 'appuram', 'apram', 'can wait', 'next time', 'அடுத்த தடவை'];
const NEGATION = ['இல்லை', 'இல்ல', 'வேண்டாம்', 'not', 'no need', 'illa', 'vendam'];
const VOCATIVES = ['அண்ணா', 'அண்ணே', 'அண்ணன்', 'anna', 'annan', 'anne', 'bro', 'sir', 'சார்'];
const REFERENCES = ['இதை', 'அதை', 'இது', 'அது', 'இத', 'அத', 'idhu', 'adhu', 'idha', 'adha', 'this', 'it', 'that'];

const LATIN = /\p{Script=Latin}/u;
const LETTER = /[\p{L}\p{M}]/u;

/** Index of a normalised needle in a normalised haystack, respecting word starts (and word ends for Latin). */
function findPhrase(hay: string, needle: string, from = 0): number {
  let i = hay.indexOf(needle, from);
  while (i >= 0) {
    const before = hay[i - 1] ?? ' ';
    const after = hay[i + needle.length] ?? ' ';
    const startOk = !LETTER.test(before);
    const endOk = !LATIN.test(needle.at(-1) ?? '') || !LATIN.test(after);
    if (startOk && endOk) return i;
    i = hay.indexOf(needle, i + 1);
  }
  return -1;
}

const has = (clauseNorm: string, list: readonly string[]) => list.some((w) => findPhrase(clauseNorm, normalizeForMatch(w)) >= 0);

interface Clause {
  readonly text: string;
  readonly start: number;
  readonly end: number;
  readonly norm: string;
}

function clauses(transcript: string): Clause[] {
  const out: Clause[] = [];
  const re = /[^.!?।\n,;]+/gu;
  for (const m of transcript.matchAll(re)) {
    const raw = m[0];
    const lead = raw.length - raw.trimStart().length;
    const text = raw.trim();
    if (!text) continue;
    const start = m.index + lead;
    out.push({ text, start, end: start + text.length, norm: normalizeForMatch(text) });
  }
  return out;
}

/** Alias list for the mechanic side, longest first so "chain set" wins over "chain". */
export function mechanicAliases(card: RateCard): Array<{ key: string; alias: string }> {
  const list: Array<{ key: string; alias: string }> = [];
  for (const it of card.items) for (const a of [...it.aliases, it.labels.en, it.labels.ta]) list.push({ key: it.key, alias: normalizeForMatch(a.replace(/\s*\(.*\)$/, '')) });
  return list.sort((a, b) => b.alias.length - a.alias.length);
}

export function keysIn(norm: string, aliases: ReadonlyArray<{ key: string; alias: string }>): string[] {
  const taken: Array<[number, number]> = [];
  const hits: Array<{ key: string; at: number }> = [];
  for (const { key, alias } of aliases) {
    let from = 0;
    for (;;) {
      const at = findPhrase(norm, alias, from);
      if (at < 0) break;
      const end = at + alias.length;
      if (!taken.some(([s, e]) => at < e && end > s)) {
        taken.push([at, end]);
        hits.push({ key, at });
      }
      from = at + 1;
    }
  }
  const keys: string[] = [];
  for (const h of hits.sort((a, b) => a.at - b.at)) if (!keys.includes(h.key)) keys.push(h.key);
  return keys;
}

const isVocativeOnly = (norm: string) => VOCATIVES.some((v) => norm === normalizeForMatch(v));

export function extractFindings(transcript: string, card: RateCard): Extraction {
  const aliases = mechanicAliases(card);
  const findings: Array<{ key: string; start: number; end: number; urgency: Finding['urgency']; urgency_phrase: string | null; lastClause: number }> = [];
  const unmatched: Unmatched[] = [];
  const cs = clauses(transcript);
  let last: (typeof findings)[number] | null = null;

  cs.forEach((c, ci) => {
    if (isVocativeOnly(c.norm)) return;
    const negated = has(c.norm, NEGATION);
    const urgency: Finding['urgency'] = negated ? 'unspecified' : has(c.norm, URGENT) ? 'urgent' : has(c.norm, CAN_WAIT) ? 'can_wait' : 'unspecified';
    const keys = keysIn(c.norm, aliases);
    if (keys.length > 0) {
      for (const key of keys) {
        const existing = findings.find((f) => f.key === key);
        if (existing) {
          // Same part again: extend its reason only if this clause directly follows it.
          if (existing.lastClause === ci - 1) {
            existing.end = c.end;
            existing.lastClause = ci;
          }
          if (existing.urgency === 'unspecified' && urgency !== 'unspecified') {
            existing.urgency = urgency;
            existing.urgency_phrase = c.text;
          }
          last = existing;
        } else {
          const f = { key, start: c.start, end: c.end, urgency, urgency_phrase: urgency === 'unspecified' ? null : c.text, lastClause: ci };
          findings.push(f);
          last = f;
        }
      }
      return;
    }
    const followsLast = last !== null && last.lastClause === ci - 1;
    if (followsLast && urgency !== 'unspecified') {
      last!.end = c.end;
      last!.lastClause = ci;
      if (last!.urgency === 'unspecified') {
        last!.urgency = urgency;
        last!.urgency_phrase = c.text;
      }
      return;
    }
    if (followsLast && (REFERENCES.some((r) => c.norm.startsWith(normalizeForMatch(r))) || negated)) {
      last!.end = c.end;
      last!.lastClause = ci;
      return;
    }
    unmatched.push({ index: unmatched.length, text: c.text, start: c.start, end: c.end });
  });

  return {
    findings: findings.map((f, index) => ({ index, key: f.key, source_phrase: transcript.slice(f.start, f.end), start: f.start, end: f.end, urgency: f.urgency, urgency_phrase: f.urgency_phrase })),
    unmatched,
  };
}
