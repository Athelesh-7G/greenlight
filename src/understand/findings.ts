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

// B6 additions (real Saaras transcripts of the S2-S4 clips; DEC-117): "today itself",
// "don't postpone", "next week", "after a month", negative verb forms and "not needed".
const POSTPONE_NOT = ['தள்ளிப் போடாதீங்க', 'தள்ளிப்போடாதீங்க', 'தள்ளிப் போட வேண்டாம்', 'தள்ளிப்போட வேண்டாம்', "don't postpone", 'dont postpone'];
const URGENT = ['urgent', 'urgently', 'immediately', 'right now', 'அர்ஜெண்ட்', 'அர்ஜென்ட்', 'அவசரம்', 'அவசரமா', 'இப்பவே', 'இப்போதே', 'உடனே', 'romba mukkiyam', 'ரொம்ப முக்கியம்', 'udane', 'ippove', 'ippave', 'இன்னைக்கே', 'இன்றைக்கே', 'இன்னிக்கே', 'இன்றே', 'today itself', ...POSTPONE_NOT];
// Finale Phase 1 (bug 5): colloquial adverb forms Saaras also writes (அப்புறமா / அப்பறமா / அப்றம் / அப்றமா, with -க).
const CAN_WAIT = ['அப்புறம் பார்த்துக்கலாம்', 'அப்புறம்', 'அப்பறம்', 'அப்புறமா', 'அப்பறமா', 'அப்றம்', 'அப்றமா', 'பிறகு', 'later', 'appuram', 'apram', 'appurama', 'aprama', 'can wait', 'next time', 'அடுத்த தடவை', 'அடுத்த வாரம்', 'அடுத்த வாரத்துல', 'next week', 'மாசம் கழிச்சு', 'மாதம் கழித்து', 'மாசத்துக்கு அப்புறம்', 'அடுத்த மாசம்', 'அடுத்த மாதம்', 'next month'];
const NEGATION = ['இல்லை', 'இல்ல', 'வேண்டாம்', 'not', 'no need', 'illa', 'vendam', 'ஆகலை', 'ஆகல', 'ஆகவில்லை', 'தேவையில்லை', 'தேவையில்ல', 'தேவை இல்லை'];
/** A clause-initial அப்புறம் ("and then") is a sequence word, not "later", unless the clause ends in a -லாம் ("can") verb. */
const SEQUENCE_START = ['அப்புறம்', 'அப்பறம்', 'அப்புறமா', 'அப்பறமா', 'அப்றம்', 'அப்றமா', 'appuram', 'apram', 'appurama', 'aprama'];
/** A part-like word that names no rate-card item and needs diagnosis: always Needs attention (DEC-58), never "oil". */
const TOPIC = ['leak', 'லீக்', 'லீக்கேஜ்', 'leakage'];
const SUPPRESSED_BY_TOPIC = new Set(['engine_oil']);
/** Finale Phase 3 (DEC-177): within ONE clause, naming the second item means the first is only its location ("பின் டயர்ல
 * பஞ்சர்", "tyre-ல puncture": a puncture repair, not a new front tyre). Inert if a key is not on the card. */
const SUPPRESSED_IN_CLAUSE_BY: Readonly<Record<string, readonly string[]>> = { front_tyre: ['puncture_repair'] };
/** Finale Phase 4 D3 (DEC-181): what makes a clause with no card item worth a Needs-attention entry. A PART word (a
 * two-wheeler part that is not on the card) or a REPAIR word (a change or repair verb, or a fault word). A clause with
 * neither ("So", "Also", "Okay", "பண்ணிடலாம் அண்ணா", "பிரச்சனை இல்ல") creates nothing; its words stay in the turn. Tamil
 * forms are loanword spellings of the English part names plus the verbs already used in this file's tests. */
const PART_WORDS = ['silencer', 'சைலன்சர்', 'சைலென்சர்', 'mirror', 'மிரர்', 'seat', 'சீட்', 'stand', 'ஸ்டாண்ட்', 'handle', 'ஹேண்டில்', 'gear', 'கியர்', 'meter', 'மீட்டர்', 'speedometer', 'wiring', 'வயரிங்', 'indicator', 'இண்டிகேட்டர்', 'mudguard', 'suspension', 'shock absorber', 'ஷாக்', 'wheel', 'வீல்', 'rim', 'ரிம்', 'spoke', 'bearing', 'பேரிங்', 'kick', 'கிக்', 'self start', 'piston', 'பிஸ்டன்', 'valve', 'gasket', 'radiator', 'tank', 'டேங்க்', 'lock', 'லாக்', 'disc', 'டிஸ்க்', 'fork', 'tail light', 'light', 'லைட்'];
const REPAIR_WORDS = ['மாத்த', 'மாற்ற', 'மாத்து', 'மாத்தி', 'ரிப்பேர்', 'சரி பண்ண', 'சரிபண்ண', 'ஒட்ட', 'சர்வீஸ்', 'repair', 'change', 'replace', 'fix', 'service', 'பிரச்சனை', 'பிரச்னை', 'problem', 'சத்தம்', 'noise', 'லூஸ்', 'loose', 'தேஞ்ச', 'worn', 'உடைஞ்ச', 'உடைந்த', 'broken', 'கிழிஞ்ச', 'அடைச்ச', 'போச்சு', 'போயிடுச்சு', 'வேலை செய்யல', 'work ஆகல', 'damage'];
/** "no problem" is reassurance, not a fault */
const NO_PROBLEM = ['பிரச்சனை இல்லை', 'பிரச்சனை இல்ல', 'பிரச்னை இல்ல', 'problem இல்ல', 'no problem', 'problem illa'];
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

/** Removes listed phrases (word-start matches) so another list does not see their words ("தள்ளிப்போட வேண்டாம்"). */
function without(norm: string, list: readonly string[]): string {
  let out = norm;
  for (const w of list) {
    const n = normalizeForMatch(w);
    for (let at = findPhrase(out, n); at >= 0; at = findPhrase(out, n)) out = `${out.slice(0, at)} ${out.slice(at + n.length)}`;
  }
  return out;
}

function urgencyOf(norm: string): { negated: boolean; urgency: Finding['urgency'] } {
  const negated = has(without(norm, POSTPONE_NOT), NEGATION);
  const first = SEQUENCE_START.map(normalizeForMatch).find((w) => norm.startsWith(`${w} `));
  const rest = first ? norm.slice(first.length + 1) : norm;
  const forWait = first && !/லாம்(?![\u0B80-\u0BFF])/u.test(rest) ? rest : norm;
  const urgency: Finding['urgency'] = has(norm, POSTPONE_NOT) ? 'urgent' : negated ? 'unspecified' : has(norm, URGENT) ? 'urgent' : has(forWait, CAN_WAIT) ? 'can_wait' : 'unspecified';
  return { negated, urgency };
}

export function extractFindings(transcript: string, card: RateCard): Extraction {
  const aliases = mechanicAliases(card);
  const findings: Array<{ key: string; start: number; end: number; urgency: Finding['urgency']; urgency_phrase: string | null; lastClause: number }> = [];
  const unmatched: Unmatched[] = [];
  const cs = clauses(transcript);
  let last: (typeof findings)[number] | null = null;
  // B6: an unknown topic ("oil leak") that later clauses may refer to; and the one part-less clause that may sit
  // between a finding and a clause continuing it ("tyre worn. slips in the rain. change it now.").
  let topic: { u: Unmatched; lastClause: number } | null = null;
  let soft: { u: Unmatched; ci: number } | null = null;
  const drop = (u: Unmatched) => unmatched.splice(unmatched.indexOf(u), 1);

  cs.forEach((c, ci) => {
    if (isVocativeOnly(c.norm)) return;
    const { negated, urgency } = urgencyOf(c.norm);
    const isTopic = has(c.norm, TOPIC);
    const named = keysIn(c.norm, aliases).filter((k) => !(isTopic && SUPPRESSED_BY_TOPIC.has(k)));
    const keys = named.filter((k) => !(SUPPRESSED_IN_CLAUSE_BY[k] ?? []).some((by) => named.includes(by)));
    if (keys.length === 0 && isTopic) {
      const u = { index: unmatched.length, text: c.text, start: c.start, end: c.end };
      unmatched.push(u);
      topic = { u, lastClause: ci };
      last = null;
      soft = null;
      return;
    }
    if (keys.length > 0) {
      topic = null;
      soft = null;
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
    const reference = REFERENCES.some((r) => c.norm.startsWith(normalizeForMatch(r)));
    const continues = urgency !== 'unspecified' || reference || negated;
    // A clause about the unknown topic ("it needs checking") stays with it in Needs attention.
    const t = topic as { u: Unmatched; lastClause: number } | null;
    if (t && continues && t.lastClause === ci - 1) {
      const u = t.u;
      unmatched[unmatched.indexOf(u)] = { ...u, text: transcript.slice(u.start, c.end), end: c.end };
      t.u = unmatched.find((x) => x.start === u.start)!;
      t.lastClause = ci;
      return;
    }
    const f = last as (typeof findings)[number] | null;
    const bridged = soft as { u: Unmatched; ci: number } | null;
    const followsLast = f !== null && (f.lastClause === ci - 1 || (bridged !== null && f.lastClause === ci - 2 && bridged.ci === ci - 1));
    if (f && followsLast && continues) {
      if (bridged && bridged.ci === ci - 1) drop(bridged.u);
      soft = null;
      f.end = c.end;
      f.lastClause = ci;
      if (urgency !== 'unspecified' && f.urgency === 'unspecified') {
        f.urgency = urgency;
        f.urgency_phrase = c.text;
      }
      return;
    }
    const u = { index: unmatched.length, text: c.text, start: c.start, end: c.end };
    unmatched.push(u);
    soft = { u, ci };
    topic = null;
  });

  return {
    findings: findings.map((f, index) => ({ index, key: f.key, source_phrase: transcript.slice(f.start, f.end), start: f.start, end: f.end, urgency: f.urgency, urgency_phrase: f.urgency_phrase })),
    unmatched: needsAttention(transcript, unmatched, findings).map((u, index) => ({ ...u, index })),
  };
}

/** The first listed word in a clause (word starts respected; Latin words must also end: "stand" is not in "understand"). */
function hasWord(norm: string, list: readonly string[]): string | null {
  for (const w of list) {
    const n = normalizeForMatch(w);
    if (findPhrase(norm, n) >= 0) return n;
  }
  return null;
}

/** Finale Phase 4 D3 (DEC-181), after the clause pass: (1) an entry with no part word, no repair word and no topic
 * creates nothing; (2) a repair-only entry next to an unknown-part entry joins it; (3) one entry per unknown part
 * (the next clause about the same part joins it; a later, separate mention adds nothing). "Next to" means no card
 * item and no other kept entry in between (dropped fillers may be). Every entry stays an exact transcript slice. */
function needsAttention(transcript: string, list: readonly Unmatched[], found: ReadonlyArray<{ start: number }>): Unmatched[] {
  type E = { start: number; end: number; part: string | null; verb: boolean; topic: boolean };
  const kept: E[] = [];
  for (const u of list) {
    const norm = normalizeForMatch(u.text);
    const part = hasWord(norm, PART_WORDS);
    const topic = has(norm, TOPIC);
    const verb = hasWord(without(norm, NO_PROBLEM), REPAIR_WORDS) !== null;
    if (!part && !verb && !topic) continue;
    const prev = kept[kept.length - 1];
    const adjacent = prev !== undefined && !found.some((f) => f.start > prev.end && f.start < u.start);
    if (prev && adjacent && !topic && !prev.topic && ((part && (prev.part === part || prev.part === null)) || (!part && prev.part))) {
      prev.end = u.end;
      prev.part = prev.part ?? part;
      continue;
    }
    if (part && !topic && kept.some((k) => k.part === part)) continue;
    kept.push({ start: u.start, end: u.end, part, verb, topic });
  }
  return kept.map((k, index) => ({ index, text: transcript.slice(k.start, k.end), start: k.start, end: k.end }));
}
