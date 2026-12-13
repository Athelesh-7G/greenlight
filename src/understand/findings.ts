// Rule-based extraction of repair findings from the mechanic's corrected transcript (FR-M4, DEC-59: no LLM).
// Matches rate-card aliases (English, Tamil script, Tanglish); urgency is proposed only together with the exact
// clause that says it (GL-10); anything that names no known part goes to "Needs attention" (DEC-58).
import { normalizeForMatch } from '../engine/phrase.ts';
import type { RateCard } from '../engine/rate-card.ts';
import { packOf, type FindingLists } from './domain-pack.ts';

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
// The domain word lists (topic, part and repair words, clause suppressions) come from the case's domain pack
// (DEC-230, src/understand/domain-pack.ts); the garage pack holds the lists this file had before (DEC-58, DEC-177, DEC-181).
/** "no problem" is reassurance, not a fault */
const NO_PROBLEM = ['பிரச்சனை இல்லை', 'பிரச்சனை இல்ல', 'பிரச்னை இல்ல', 'problem இல்ல', 'no problem', 'problem illa'];
const VOCATIVES = ['அண்ணா', 'அண்ணே', 'அண்ணன்', 'anna', 'annan', 'anne', 'bro', 'sir', 'சார்'];
const REFERENCES = ['இதை', 'அதை', 'இது', 'அது', 'இத', 'அத', 'idhu', 'adhu', 'idha', 'adha', 'this', 'it', 'that'];

/** DEC-386: the spoken-language word lists the extractor uses. TAMIL_SPEECH is exactly the lists above (every case before
 * DEC-386 and every Tamil case after); a Hindi-speaking mechanic's case passes HINDI_SPEECH (src/understand/mechanic-language.ts). */
export interface SpeechLists {
  readonly lang: 'ta' | 'hi' | 'en';
  readonly urgent: readonly string[];
  readonly canWait: readonly string[];
  readonly negation: readonly string[];
  readonly postponeNot: readonly string[];
  /** DEC-397: negated phrases that mean "can wait" ("not urgent", "no hurry"); checked before the negation rule, like
   * postponeNot for "urgent". Absent for Tamil and Hindi (their behaviour is unchanged). */
  readonly waitNot?: readonly string[];
  readonly sequenceStart: readonly string[];
  /** A clause ending in this verb form keeps a clause-initial sequence word as "later" (Tamil -லாம்); null = none. */
  readonly canVerb: RegExp | null;
  readonly noProblem: readonly string[];
  readonly vocatives: readonly string[];
  readonly references: readonly string[];
  /** Conjunctions that also end a clause ("A घिस गया है और B बाद में" is two clauses); Tamil: none. */
  readonly joiners: readonly string[];
}
export const TAMIL_SPEECH: SpeechLists = {
  lang: 'ta',
  urgent: URGENT,
  canWait: CAN_WAIT,
  negation: NEGATION,
  postponeNot: POSTPONE_NOT,
  sequenceStart: SEQUENCE_START,
  canVerb: /லாம்(?![\u0B80-\u0BFF])/u,
  noProblem: NO_PROBLEM,
  vocatives: VOCATIVES,
  references: REFERENCES,
  joiners: [],
};

const LATIN = /\p{Script=Latin}/u;
const LETTER = /[\p{L}\p{M}]/u;
const DEVANAGARI = /[\u0900-\u097F]/u;
/** DEC-232: Hindi inflection endings a Devanagari alias may carry ("टायरों"); any other continuation is another word
 * ("वायर" must not match inside "वायरिंग"). */
const HI_SUFFIX = /^(?:ों|ें|े|ो|ी|ा|ं)?(?![\p{L}\p{M}])/u;

/** Index of a normalised needle in a normalised haystack, respecting word starts (and word ends for Latin). */
function findPhrase(hay: string, needle: string, from = 0): number {
  let i = hay.indexOf(needle, from);
  while (i >= 0) {
    const before = hay[i - 1] ?? ' ';
    const after = hay[i + needle.length] ?? ' ';
    const startOk = !LETTER.test(before);
    const last = needle.at(-1) ?? '';
    const endOk = DEVANAGARI.test(last) ? HI_SUFFIX.test(hay.slice(i + needle.length)) : !LATIN.test(last) || !LATIN.test(after);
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

function clauses(transcript: string, joiners: readonly string[] = []): Clause[] {
  const out: Clause[] = [];
  const re = /[^.!?।\n,;]+/gu;
  const push = (raw: string, at: number) => {
    const lead = raw.length - raw.trimStart().length;
    const text = raw.trim();
    if (!text) return;
    const start = at + lead;
    out.push({ text, start, end: start + text.length, norm: normalizeForMatch(text) });
  };
  // DEC-386: a joiner word between two words splits the clause; the joiner itself belongs to neither part.
  const split = joiners.length > 0 ? new RegExp(`(?<=\\s)(?:${joiners.map((j) => j.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?=\\s)`, 'gu') : null;
  for (const m of transcript.matchAll(re)) {
    if (!split) {
      push(m[0], m.index);
      continue;
    }
    let from = 0;
    for (const j of m[0].matchAll(split)) {
      push(m[0].slice(from, j.index), m.index + from);
      from = j.index + j[0].length;
    }
    push(m[0].slice(from), m.index + from);
  }
  return out;
}

/** Alias list for the mechanic side, longest first so "chain set" wins over "chain". */
export function mechanicAliases(card: RateCard, lang: SpeechLists['lang'] = 'ta'): Array<{ key: string; alias: string }> {
  const list: Array<{ key: string; alias: string }> = [];
  // DEC-397: an English-speaking mechanic's names are the card's English label and Latin-script aliases plus the
  // domain pack's English-only aliases (never the card's Tamil or Hindi forms; the card itself is unchanged).
  if (lang === 'en') {
    const latin = (a: string) => /^[\p{Script=Latin}\s'-]+$/u.test(a);
    for (const it of card.items) for (const a of [it.labels.en, ...it.aliases.filter(latin)]) list.push({ key: it.key, alias: normalizeForMatch(a.replace(/\s*\(.*\)$/, '')) });
    for (const e of packOf(card).english?.aliases ?? []) if (card.items.some((it) => it.key === e.key)) list.push({ key: e.key, alias: normalizeForMatch(e.alias) });
    return list.sort((a, b) => b.alias.length - a.alias.length);
  }
  // DEC-386: a Hindi-speaking mechanic's names are the card's Hindi label and Hindi aliases plus its Latin-script names
  // (English label and Latin aliases); the Tamil-script forms are not his.
  const namesOf = (it: RateCard['items'][number]) => (lang === 'hi' ? [it.labels.hi, ...(it.aliases_hi ?? []), it.labels.en, ...it.aliases.filter((a) => /^[\p{Script=Latin}\s'-]+$/u.test(a))] : [...it.aliases, it.labels.en, it.labels.ta]);
  for (const it of card.items) for (const a of namesOf(it)) list.push({ key: it.key, alias: normalizeForMatch(a.replace(/\s*\(.*\)$/, '')) });
  return list.sort((a, b) => b.alias.length - a.alias.length);
}

/**
 * DEC-370: words that name an item only in context, for the findings extractor only (voice commands and the meaning
 * gate do not use them). Saaras writes "break" for brake in Tanglish ("break-ஐ உடனே மாற்றணும்"); plain English
 * "take a break" must stay nothing, so "break"/"breaks" counts only with an attached Tamil suffix ("-ஐ", "-அ",
 * "ஐ") or before "pad"/"set". Patterns run on normalizeForMatch text (Latin lower-cased).
 */
export interface ContextAlias {
  readonly key: string;
  readonly pattern: RegExp;
}
const CONTEXT_ALIASES: readonly ContextAlias[] = [
  { key: 'brake_pad_set', pattern: /(?<![\p{L}\p{M}])breaks?(?=-?[\u0B80-\u0BFF]|\s+(?:pad|set)(?!\p{Script=Latin}))/gu },
];

/** The context aliases whose item is on this card. */
export function contextAliases(card: RateCard): ContextAlias[] {
  return CONTEXT_ALIASES.filter((c) => card.items.some((it) => it.key === c.key));
}

export function keysIn(norm: string, aliases: ReadonlyArray<{ key: string; alias: string }>, context: readonly ContextAlias[] = []): string[] {
  const taken: Array<[number, number]> = [];
  const hits: Array<{ key: string; at: number }> = [];
  const take = (key: string, at: number, end: number) => {
    if (taken.some(([s, e]) => at < e && end > s)) return;
    taken.push([at, end]);
    hits.push({ key, at });
  };
  for (const { key, alias } of aliases) {
    let from = 0;
    for (;;) {
      const at = findPhrase(norm, alias, from);
      if (at < 0) break;
      take(key, at, at + alias.length);
      from = at + 1;
    }
  }
  for (const { key, pattern } of context) for (const m of norm.matchAll(pattern)) take(key, m.index, m.index + m[0].length);
  const keys: string[] = [];
  for (const h of hits.sort((a, b) => a.at - b.at)) if (!keys.includes(h.key)) keys.push(h.key);
  return keys;
}

const isVocativeOnly = (norm: string, sp: SpeechLists) => sp.vocatives.some((v) => norm === normalizeForMatch(v));

/** Removes listed phrases (word-start matches) so another list does not see their words ("தள்ளிப்போட வேண்டாம்"). */
function without(norm: string, list: readonly string[]): string {
  let out = norm;
  for (const w of list) {
    const n = normalizeForMatch(w);
    for (let at = findPhrase(out, n); at >= 0; at = findPhrase(out, n)) out = `${out.slice(0, at)} ${out.slice(at + n.length)}`;
  }
  return out;
}

function urgencyOf(norm: string, sp: SpeechLists): { negated: boolean; urgency: Finding['urgency'] } {
  const waitNot = sp.waitNot ?? [];
  const negated = has(without(without(norm, sp.postponeNot), waitNot), sp.negation);
  const first = sp.sequenceStart.map(normalizeForMatch).find((w) => norm.startsWith(`${w} `));
  const rest = first ? norm.slice(first.length + 1) : norm;
  const forWait = first && !(sp.canVerb?.test(rest) ?? false) ? rest : norm;
  const urgency: Finding['urgency'] = has(norm, sp.postponeNot) ? 'urgent' : waitNot.length > 0 && has(norm, waitNot) ? 'can_wait' : negated ? 'unspecified' : has(norm, sp.urgent) ? 'urgent' : has(forWait, sp.canWait) ? 'can_wait' : 'unspecified';
  return { negated, urgency };
}

export function extractFindings(transcript: string, card: RateCard, lists: FindingLists = packOf(card).findings, sp: SpeechLists = TAMIL_SPEECH): Extraction {
  const aliases = mechanicAliases(card, sp.lang);
  const context = contextAliases(card);
  const TOPIC = lists.topic_words;
  const SUPPRESSED_BY_TOPIC = new Set(lists.suppressed_by_topic);
  const SUPPRESSED_IN_CLAUSE_BY = lists.suppressed_in_clause_by;
  const findings: Array<{ key: string; start: number; end: number; urgency: Finding['urgency']; urgency_phrase: string | null; lastClause: number }> = [];
  const unmatched: Unmatched[] = [];
  const cs = clauses(transcript, sp.joiners);
  let last: (typeof findings)[number] | null = null;
  // B6: an unknown topic ("oil leak") that later clauses may refer to; and the one part-less clause that may sit
  // between a finding and a clause continuing it ("tyre worn. slips in the rain. change it now.").
  let topic: { u: Unmatched; lastClause: number } | null = null;
  // DEC-377: `part` = the held clause names a part that is not on the card ("xyz filter dirty"); a later continuing
  // clause ("change it later") never bridges over it into the previous finding: both stay in Needs attention.
  let soft: { u: Unmatched; ci: number; part: boolean } | null = null;
  const drop = (u: Unmatched) => unmatched.splice(unmatched.indexOf(u), 1);

  cs.forEach((c, ci) => {
    if (isVocativeOnly(c.norm, sp)) return;
    const { negated, urgency } = urgencyOf(c.norm, sp);
    const isTopic = has(c.norm, TOPIC);
    const named = keysIn(c.norm, aliases, context).filter((k) => !(isTopic && SUPPRESSED_BY_TOPIC.has(k)));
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
    const reference = sp.references.some((r) => c.norm.startsWith(normalizeForMatch(r)));
    const namesOtherPart = hasWord(c.norm, lists.part_words) !== null;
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
    const bridged = soft as { u: Unmatched; ci: number; part: boolean } | null;
    const followsLast = f !== null && (f.lastClause === ci - 1 || (bridged !== null && !bridged.part && f.lastClause === ci - 2 && bridged.ci === ci - 1));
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
    soft = { u, ci, part: namesOtherPart };
    topic = null;
  });

  return {
    findings: findings.map((f, index) => ({ index, key: f.key, source_phrase: transcript.slice(f.start, f.end), start: f.start, end: f.end, urgency: f.urgency, urgency_phrase: f.urgency_phrase })),
    unmatched: needsAttention(transcript, unmatched, findings, lists, sp).map((u, index) => ({ ...u, index })),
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
function needsAttention(transcript: string, list: readonly Unmatched[], found: ReadonlyArray<{ start: number }>, lists: FindingLists, sp: SpeechLists): Unmatched[] {
  const { part_words: PART_WORDS, repair_words: REPAIR_WORDS, topic_words: TOPIC } = lists;
  type E = { start: number; end: number; part: string | null; verb: boolean; topic: boolean };
  const kept: E[] = [];
  for (const u of list) {
    const norm = normalizeForMatch(u.text);
    const part = hasWord(norm, PART_WORDS);
    const topic = has(norm, TOPIC);
    const verb = hasWord(without(norm, sp.noProblem), REPAIR_WORDS) !== null;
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

/** DEC-386: the urgency ideas a mechanic's own words carry, clause by clause, with the extractor's rules (a negated
 * clause carries none). Used by the meaning gate for a Hindi-speaking mechanic, so the gate and the findings agree. */
export function spokenIdeas(text: string, sp: SpeechLists): Set<'now' | 'later'> {
  const out = new Set<'now' | 'later'>();
  for (const c of clauses(text, sp.joiners)) {
    const { urgency } = urgencyOf(c.norm, sp);
    if (urgency === 'urgent') out.add('now');
    if (urgency === 'can_wait') out.add('later');
  }
  return out;
}
