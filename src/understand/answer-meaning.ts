// B4 (npm run eval:answers): a code-only meaning check for the demo answer "change the brake now, the horn can wait".
// It looks for the now/immediately idea, the already/earlier inversion seen in B3 (DEC-63), both item names and the
// later idea, in the Hindi output and in its Tamil back-translation. Pattern lists were reviewed by native
// speakers; a pass here is a screening result, not a translation-quality claim.
import type { RateCard } from '../engine/rate-card.ts';
import { normalizeForMatch } from '../engine/phrase.ts';
import { packOf } from './domain-pack.ts';
import { keysIn, mechanicAliases, spokenIdeas } from './findings.ts';
import type { CrossCheckNotice } from './cross-check.ts';
import { checkAddedContent, checkSensitive, sourceDivergence, SOURCE_MISMATCH, translationRisks, type RiskKind, type RiskNotice } from './translation-risk.ts';
import { ENGLISH_SPEECH, HINDI_SPEECH } from './mechanic-language.ts';

export type CheckNotice = RiskNotice | CrossCheckNotice;

// Devanagari has no \b in JS regexes: a word ends at whitespace, danda or punctuation.
const END = '(?=[\\s।.,!?]|$)';
const START = '(?:^|(?<=[\\s।.,!?]))';
const NOW_HI = new RegExp(`(${START}(अभी|अब|तुरंत|तुरन्त|फ़ौरन|फौरन|आज ही|इसी वक़्त|इसी वक्त|इसी समय)${END}|right now|\\bnow\\b|immediately|urgent)`, 'i');
// The B3 inversion ("पहले ही" = already) and completed-past forms. "कर दीजिए" (please do) is an imperative, not past.
const INVERSION_HI = new RegExp(`(पहले ही|पहले से|already|earlier|beforehand|(बदल|change कर|change) (दिया|दी|दिए|चुके|चुका|चुकी)${END}|बदला जा चुका|हो चुका)`, 'i');
const SOFTENED_HI = /(सकते हैं|सकती हैं|सकते हो|चाहें तो)/;
const CHANGE_HI = /(change|replace|बदल|बदलवा)/i;
const BRAKE = /(brake|ब्रेक)/i;
const HORN = /(horn|हॉर्न|हार्न|हौर्न)/i;
const LATER_HI = /(बाद में|बाद मे|later|next time|next week|फिर कभी|रुक सकता|रुक सकते|इंतज़ार|इंतजार|अगले हफ़्ते|अगले हफ्ते|अगले सप्ताह|अगले महीने|महीने बाद|एक महीना|एक महीने|month बाद|week बाद|next month|after a month)/i;
const NOW_TA = /(இப்ப|இப்போ|இப்பொழுது|இப்போது|உடனே|உடனடியாக|அவசர|இன்னைக்கே|இன்றே|now|urgent|immediately)/i;
const INVERSION_TA = /(ஏற்கனவே|ஏற்கெனவே|முன்பே|beforehand|already)/i;

/** The sentence that talks about the brake (Hindi sentences end with । or .). */
function brakeSentence(h: string): string {
  return h.split(/[।.!?]/).find((x) => BRAKE.test(x)) ?? '';
}

export interface AnswerMeaning {
  readonly now_idea: boolean;
  readonly inversion: boolean;
  readonly softened: boolean;
  /** The brake sentence uses a change/replace verb (not, for example, "apply the brake"). */
  readonly change_verb: boolean;
  readonly brake: boolean;
  readonly horn: boolean;
  readonly later: boolean;
  readonly back_now: boolean | null;
  readonly back_inversion: boolean | null;
  /** now idea and a change verb in the brake sentence, no inversion, both names, later idea. */
  readonly safe: boolean;
  readonly score: number;
  readonly notes: readonly string[];
}

export function checkAnswerMeaning(hindi: string | null, backTamil: string | null): AnswerMeaning {
  const h = hindi ?? '';
  const bs = brakeSentence(h);
  const now_idea = NOW_HI.test(bs);
  const inversion = INVERSION_HI.test(h);
  const softened = SOFTENED_HI.test(bs);
  const change_verb = CHANGE_HI.test(bs);
  const brake = BRAKE.test(h);
  const horn = HORN.test(h);
  const later = LATER_HI.test(h);
  const back_now = backTamil === null ? null : NOW_TA.test(backTamil);
  const back_inversion = backTamil === null ? null : INVERSION_TA.test(backTamil);
  const safe = hindi !== null && now_idea && change_verb && !inversion && brake && horn && later;
  const notes: string[] = [];
  if (hindi === null) notes.push('no translation');
  if (!now_idea) notes.push('brake sentence lacks the now/immediately idea');
  if (!change_verb) notes.push('brake sentence has no change/replace verb');
  if (inversion) notes.push('Hindi has the already/earlier inversion');
  if (softened) notes.push('brake sentence softens the instruction to "can"');
  if (!brake) notes.push('brake name missing');
  if (!horn) notes.push('horn name missing');
  if (!later) notes.push('later idea missing');
  if (back_now === false) notes.push('back-translation lacks the now idea');
  if (back_inversion) notes.push('back-translation says already/earlier');
  let score = 0;
  score += now_idea ? 4 : 0;
  score += change_verb ? 2 : 0;
  score += inversion ? -6 : 0;
  score += brake ? 2 : 0;
  score += horn ? 2 : 0;
  score += later ? 2 : 0;
  score += softened ? -1 : 0;
  score += back_now ? 1 : 0;
  score += back_inversion ? -2 : 0;
  return { now_idea, inversion, softened, change_verb, brake, horn, later, back_now, back_inversion, safe, score, notes };
}

export function rankAnswers<T extends { readonly meaning: AnswerMeaning }>(rows: readonly T[]): T[] {
  return [...rows].sort((a, b) => Number(b.meaning.safe) - Number(a.meaning.safe) || b.meaning.score - a.meaning.score);
}

// ---------------- B5: the translation meaning gate (answers block; reasons warn) ----------------
// Compares the mechanic's Tamil with the Hindi the customer would get and with its Tamil back-translation. Patterns
// were reviewed by native speakers; a pass is a screening result, not a quality claim (PLAN 17).


// B6 (DEC-117): "today itself" variants, "don't postpone" and "next week / after a month".
const POSTPONE_NOT_TA = /(தள்ளிப் ?போடாதீங்க|தள்ளிப் ?போடாதே|தள்ளிப் ?போட வேண்டாம்|don'?t postpone)/i;
const URGENT_TA = /(இப்பவே|இப்போவே|இப்போதே|இப்பொழுதே|இப்போது|இப்பொழுது|இப்போ(?![஀-௿])|உடனே|உடனடியாக|அவசர|இன்னைக்கே|இன்றைக்கே|இன்னிக்கே|இன்றே|தள்ளிப் ?போடாதீங்க|தள்ளிப் ?போட வேண்டாம்|urgent|immediately|right now)/i;
const LATER_TA = /(அப்புறம்|அப்பறம்|பிறகு|அடுத்த தடவை|காத்திருக்கலாம்|அடுத்த வாரம்|மாசம் கழிச்சு|மாதம் கழித்து|அடுத்த மாசம்|அடுத்த மாதம்|later|wait|next week)/i;
// "Postpone" in the Hindi; and a negation next to it in the same sentence (मत टालिए / टालें नहीं).
const POSTPONE_HI = /(टाल|स्थगित|postpone|आगे बढ़ा)/i;
const NEG_HI = /(मत|नहीं|न करें|ना करें|don'?t|not)/i;
// B5 (live tunnel run): Mayura's Tamil read-back of the inversion said "beforehand"; B3 saw "முன்னாடியே".
const ALREADY_TA = /(ஏற்கனவே|ஏற்கெனவே|முன்பே|முன்னாடியே|already|beforehand)/i;
const NOW_HI_ANY = new RegExp(`(${START}(अभी|अब|तुरंत|तुरन्त|फ़ौरन|फौरन|आज ही|इसी वक़्त|इसी वक्त|इसी समय)${END}|right now|\\bnow\\b|immediately|urgent|today|(मत|न) टाल|टाल(िए|ें|ना|ो)? (मत|नहीं)|देर (मत|न) कर)`, 'i');
// B7 (DEC-126): "without delay" and "soon" forms also carry the urgency into Hindi for
// the lost-urgency comparison only (they never create urgency, and every inversion check stays as it was).
const SOON_HI = new RegExp(`(बिना delay|बिना देरी|बिना देर|जल्दी|जल्द${END}|${START}आज ही${END}|as soon as|without delay|quickly)`, 'i');
// "சீக்கிரம்" (soon / quickly) is a SOON signal, not "immediately": it asks the Hindi to keep some urgency or soon form,
// and a read-back that says it keeps the urgency; it never makes a finding Urgent (findings.ts does not list it) and
// never counts in a clause that also says "later".
const SOON_TA = /(சீக்கிரம்|சீக்கிரமா|சீக்கிரமாக)/;
const clausesOf = (t: string) => t.split(/[.!?।,;\n]+/u);
const soonWithoutLater = (t: string) => clausesOf(t).some((c) => SOON_TA.test(c) && !LATER_TA.test(c));
const INVERSION_HI_GATE = new RegExp(`(पहले ही|पहले से|already|earlier|beforehand|(बदल|change कर|change) (दिया|दी|दिए|चुके|चुका|चुकी)${END}|बदला जा चुका)`, 'i');

/** The kinds a sent answer's record can name (src/engine/events.ts: ANSWER_SENT meaning_check; the engine is frozen). */
export const RECORDED_KINDS = ['inversion', 'urgency_lost', 'later_lost', 'item_lost', 'item_renamed', 'back_inversion', 'back_urgency_lost'] as const;
export type RecordedKind = (typeof RECORDED_KINDS)[number];
/** Finale Phase 2 (A3) adds the deterministic risk screens (translation-risk.ts); they warn like the others. */
export type MeaningIssueKind = RecordedKind | RiskKind | 'read_back_missing';
export interface MeaningIssue {
  readonly kind: MeaningIssueKind;
  /** Plain English for the mechanic, naming what changed. */
  readonly detail: string;
}
export interface TranslationCheck {
  readonly ok: boolean;
  readonly issues: readonly MeaningIssue[];
  /** Neutral notices that never block (sensitive wording he said himself; the optional anchor cross-check, which is
   * shown only and never recorded); present only when there is one. */
  readonly notices?: readonly CheckNotice[];
}
export const isRecordedKind = (k: string): k is RecordedKind => (RECORDED_KINDS as readonly string[]).includes(k);

function hindiAliases(card: RateCard): Array<{ key: string; alias: string }> {
  const list: Array<{ key: string; alias: string }> = [];
  for (const it of card.items) {
    const latin = it.aliases.filter((a) => /^[\p{Script=Latin}\s'-]+$/u.test(a));
    for (const a of [it.labels.hi, ...(it.aliases_hi ?? []), it.labels.en.replace(/\s*\(.*\)$/, ''), ...latin]) list.push({ key: it.key, alias: normalizeForMatch(a) });
  }
  return list.sort((a, b) => b.alias.length - a.alias.length);
}

/** Tamil aliases plus their stems without the final virama, so inflected forms match (ஹாரன் -> ஹாரனை, பிரேக் -> பிரேக்கை). */
function tamilAliases(card: RateCard): Array<{ key: string; alias: string }> {
  // B6: Saaras writes "break" for brake in Tanglish answers (S1 synthetic answer clip); gate-only, not a rate-card alias.
  // DEC-230: such gate-only aliases are the pack's (the garage pack has exactly this one).
  const base = [...mechanicAliases(card), ...packOf(card).meaning.gate_aliases.map((g) => ({ key: g.key, alias: normalizeForMatch(g.alias) }))];
  const stems = base.filter((a) => a.alias.endsWith('\u0BCD') && a.alias.length > 3).map((a) => ({ key: a.key, alias: a.alias.slice(0, -1) }));
  return [...base, ...stems].sort((a, b) => b.alias.length - a.alias.length);
}

/** Rate-card item keys named in a Hindi text (the same alias table the meaning gate uses; used by the cross-check). */
export function hindiItemKeys(text: string, card: RateCard): Set<string> {
  return new Set(keysIn(normalizeForMatch(text), hindiAliases(card)));
}

/** The urgency ideas a Hindi text carries: "now" (now / urgent / soon) and "later" (can wait / later). */
export function hindiUrgency(text: string): Set<'now' | 'later'> {
  const out = new Set<'now' | 'later'>();
  if (NOW_HI_ANY.test(text) || SOON_HI.test(text)) out.add('now');
  if (LATER_HI.test(text)) out.add('later');
  return out;
}

/** Rate-card item keys named in a Tamil text (the gate's Tamil alias table; used by scripts/cross-check-eval.ts). */
export function tamilItemKeys(text: string, card: RateCard): Set<string> {
  return new Set(keysIn(normalizeForMatch(text), tamilAliases(card)));
}

/** The urgency ideas a Tamil text carries (the gate's Tamil patterns). */
export function tamilUrgency(text: string): Set<'now' | 'later'> {
  const out = new Set<'now' | 'later'>();
  if (URGENT_TA.test(text) || soonWithoutLater(text)) out.add('now');
  if (LATER_TA.test(text)) out.add('later');
  return out;
}

export const enName = (card: RateCard, key: string) => card.items.find((i) => i.key === key)?.labels.en.replace(/\s*\(.*\)$/, '') ?? key;

/** `source` is the text sent to translation; `reviewed` (optional) the text Selvam checked, for the consistency screen. */
export function checkTranslation(input: { source: string; hindi: string; back: string | null; card: RateCard; reviewed?: string | null }): TranslationCheck {
  const { source, hindi, back, card } = input;
  const issues: MeaningIssue[] = [];
  const sourceAlready = ALREADY_TA.test(source);
  const inv = INVERSION_HI_GATE.exec(hindi);
  if (inv && !sourceAlready) issues.push({ kind: 'inversion', detail: `The Hindi says "${inv[0]}" ("already" or "done"), which you did not say.` });
  // B6: "don't postpone" must not come out as "postpone" (the S2 negation risk).
  if (POSTPONE_NOT_TA.test(source)) {
    const s = hindi.split(/[।.!?]/).find((x) => POSTPONE_HI.test(x));
    if (s && !NEG_HI.test(s)) issues.push({ kind: 'inversion', detail: 'The Hindi says to postpone; you said not to postpone.' });
  }
  const urgent = URGENT_TA.test(source) || soonWithoutLater(source);
  if (urgent && !NOW_HI_ANY.test(hindi) && !SOON_HI.test(hindi)) issues.push({ kind: 'urgency_lost', detail: 'You said it is needed now; the Hindi does not say "now" or "urgent".' });
  if (LATER_TA.test(source) && !LATER_HI.test(hindi)) issues.push({ kind: 'later_lost', detail: 'You said something can wait; the Hindi does not say "later".' });
  const srcKeys = new Set(keysIn(normalizeForMatch(source), tamilAliases(card)));
  const hiKeys = new Set(keysIn(normalizeForMatch(hindi), hindiAliases(card)));
  for (const k of srcKeys) if (!hiKeys.has(k)) issues.push({ kind: 'item_lost', detail: `${enName(card, k)} is missing from the Hindi.` });
  for (const k of hiKeys) if (!srcKeys.has(k)) issues.push({ kind: 'item_renamed', detail: `The Hindi mentions ${enName(card, k)}, which you did not say.` });
  if (back !== null) {
    if (ALREADY_TA.test(back) && !sourceAlready) issues.push({ kind: 'back_inversion', detail: 'Read back into Tamil, it says "already".' });
    if (urgent && !URGENT_TA.test(back) && !soonWithoutLater(back)) issues.push({ kind: 'back_urgency_lost', detail: 'Read back into Tamil, the "now" is gone.' });
  }
  const risk = translationRisks({ reviewed: input.reviewed ?? null, source, hindi, back }, packOf(card).risk);
  // One line per kind and wording (the Hindi and the read-back can both carry the same problem).
  for (const r of risk.issues) if (!issues.some((i) => i.kind === r.kind && i.detail === r.detail)) issues.push({ kind: r.kind, detail: r.detail });
  return { ok: issues.length === 0, issues, ...(risk.notices.length > 0 ? { notices: risk.notices } : {}) };
}

// ---------------- B6: the same screening for recorded English glosses (Mayura ta->en / hi->en) ----------------
// Mirrors checkTranslation's now / already / later / item checks with English patterns. Drafts, like the Hindi ones;
// used to record honestly whether a gloss inverted the meaning (manifest "checks"), never to approve anything.
const NOW_EN = /\b(now|right now|immediately|right away|today|at once|urgent(ly)?|without delay|don'?t (delay|postpone|put (it )?off))\b/i;
const LATER_EN = /\b(later|next week|next time|in a month|after a month|a month later|can wait|wait)\b/i;
const ALREADY_EN = /\b(already|earlier|beforehand|has been (changed|replaced)|have (changed|replaced))\b/i;

export function checkEnglishGloss(input: { source: string; english: string; card: RateCard }): TranslationCheck {
  const { source, english, card } = input;
  const issues: MeaningIssue[] = [];
  if (POSTPONE_NOT_TA.test(source)) {
    const s = english.split(/[.!?]/).find((x) => /postpone|put (it )?off|delay/i.test(x));
    if (s && !/(don'?t|do not|not|never)/i.test(s)) issues.push({ kind: 'inversion', detail: 'The English says to postpone; the Tamil says not to.' });
  }
  const inv = ALREADY_EN.exec(english);
  if (inv && !ALREADY_TA.test(source)) issues.push({ kind: 'inversion', detail: `The English says "${inv[0]}", which the Tamil does not say.` });
  if (URGENT_TA.test(source) && !NOW_EN.test(english)) issues.push({ kind: 'urgency_lost', detail: 'The Tamil says it is needed now; the English does not.' });
  if (LATER_TA.test(source) && !LATER_EN.test(english)) issues.push({ kind: 'later_lost', detail: 'The Tamil says something can wait; the English does not say "later".' });
  const srcKeys = new Set(keysIn(normalizeForMatch(source), tamilAliases(card)));
  const enKeys = new Set(keysIn(normalizeForMatch(english), hindiAliases(card)));
  for (const k of srcKeys) if (!enKeys.has(k)) issues.push({ kind: 'item_lost', detail: `${enName(card, k)} is missing from the English.` });
  for (const k of enKeys) if (!srcKeys.has(k)) issues.push({ kind: 'item_renamed', detail: `The English mentions ${enName(card, k)}, which the Tamil does not.` });
  return { ok: issues.length === 0, issues };
}

// ---------------- Lane T (DEC-362): the meaning gate for a Telugu translation ----------------
// No Telugu urgency or item word lists exist (they would need a native Telugu speaker), so a Telugu output is screened
// only through its Tamil read-back (Sarvam-Translate te -> ta): urgency, "later", "already" and item names must survive
// the round trip, judged by the same native-reviewed Tamil patterns and alias tables as the Hindi gate. Without a
// read-back there is nothing to judge, so the check FAILS CLOSED (read_back_missing): an answer then needs the explicit
// override, exactly as a Hindi meaning issue does; a reason warns. Tamil letters in the Telugu are a script leak.
const TELUGU_LETTER = /\p{Script=Telugu}/u;
const TAMIL_IN = /[\u0B80-\u0BFF]/u;
export function checkTranslationTe(input: { source: string; telugu: string; back: string | null; card: RateCard; reviewed?: string | null }): TranslationCheck {
  const { source, telugu, back, card } = input;
  const issues: MeaningIssue[] = [];
  const div = input.reviewed ? sourceDivergence(input.reviewed, source) : null;
  if (div) issues.push({ kind: 'source_mismatch', detail: `${SOURCE_MISMATCH} (${div})` });
  const tamil = [...new Set([...telugu].filter((ch) => TAMIL_IN.test(ch)))];
  if (tamil.length > 0 || ![...telugu].some((ch) => TELUGU_LETTER.test(ch))) issues.push({ kind: 'script_leak', detail: 'The Telugu is not in Telugu script (or contains Tamil letters).' });
  if (back === null) {
    issues.push({ kind: 'read_back_missing', detail: 'The Tamil read-back of the Telugu is unavailable, so the meaning could not be checked.' });
    return { ok: false, issues };
  }
  const sourceAlready = ALREADY_TA.test(source);
  if (ALREADY_TA.test(back) && !sourceAlready) issues.push({ kind: 'back_inversion', detail: 'Read back into Tamil, it says "already".' });
  const urgent = URGENT_TA.test(source) || soonWithoutLater(source);
  if (urgent && !URGENT_TA.test(back) && !soonWithoutLater(back)) issues.push({ kind: 'back_urgency_lost', detail: 'Read back into Tamil, the "now" is gone.' });
  if (LATER_TA.test(source) && !LATER_TA.test(back)) issues.push({ kind: 'later_lost', detail: 'You said something can wait; read back into Tamil, the "later" is gone.' });
  const srcKeys = new Set(keysIn(normalizeForMatch(source), tamilAliases(card)));
  const backKeys = new Set(keysIn(normalizeForMatch(back), tamilAliases(card)));
  for (const k of srcKeys) if (!backKeys.has(k)) issues.push({ kind: 'item_lost', detail: `${enName(card, k)} is missing from the Telugu (read back into Tamil).` });
  for (const k of backKeys) if (!srcKeys.has(k)) issues.push({ kind: 'item_renamed', detail: `Read back into Tamil, the Telugu mentions ${enName(card, k)}, which you did not say.` });
  for (const r of checkAddedContent(source, telugu, back)) issues.push({ kind: r.kind, detail: r.where === 'back' ? r.detail : 'The Telugu is much longer than what you said.' });
  return { ok: issues.length === 0, issues };
}

// ---------------- DEC-386: the meaning gate for a Hindi-speaking mechanic ----------------
// The source is the mechanic's Hindi. Its urgency ideas come from the findings extractor's Hindi lists (spokenIdeas, the
// same words that set a finding's urgency); its item names from the card's Hindi and Latin names. Those Hindi lists are
// DRAFTS (DEC-386, not native-reviewed); the output-side patterns are the existing ones (English NOW/LATER/ALREADY; the
// Hindi output patterns of the Tamil->Hindi gate, here applied to a Hindi read-back).
//  - English customer: the English output is screened against the Hindi source; a Hindi read-back (en -> hi), when
//    there is one, adds the read-back screens.
//  - Telugu customer: no Telugu word lists exist, so the Telugu is judged ONLY through its Hindi read-back
//    (Sarvam-Translate te -> hi). Without a read-back nothing can be judged: FAIL CLOSED (read_back_missing), the
//    check is "not checked", never passed.
//  - Any other target: not checked (fail closed).
const DEVANAGARI_IN = /\p{Script=Devanagari}/u;
export function checkTranslationFromHindi(input: { source: string; out: string; back: string | null; target: string; card: RateCard; reviewed?: string | null }): TranslationCheck {
  const { source, out, back, target, card } = input;
  const issues: MeaningIssue[] = [];
  const notCheckable = (detail: string): TranslationCheck => ({ ok: false, issues: [...issues, { kind: 'read_back_missing', detail }] });
  const div = input.reviewed ? sourceDivergence(input.reviewed, source) : null;
  if (div) issues.push({ kind: 'source_mismatch', detail: `${SOURCE_MISMATCH} (${div})` });
  if (target !== 'en' && target !== 'te') return notCheckable('This translation cannot be checked for a Hindi-speaking mechanic, so its meaning was not checked.');
  const name = target === 'te' ? 'Telugu' : 'English';
  if (target === 'te' && (DEVANAGARI_IN.test(out) || ![...out].some((ch) => TELUGU_LETTER.test(ch)))) issues.push({ kind: 'script_leak', detail: 'The Telugu is not in Telugu script (or contains Hindi letters).' });
  if (target === 'te' && back === null) return notCheckable('The Hindi read-back of the Telugu is unavailable, so the meaning was not checked.');
  const ideas = spokenIdeas(source, HINDI_SPEECH);
  const sourceAlready = INVERSION_HI_GATE.test(source);
  const srcKeys = new Set(keysIn(normalizeForMatch(source), mechanicAliases(card, 'hi')));
  if (target === 'en') {
    const inv = ALREADY_EN.exec(out);
    if (inv && !sourceAlready) issues.push({ kind: 'inversion', detail: `The English says "${inv[0]}" ("already" or "done"), which you did not say.` });
    if (ideas.has('now') && !NOW_EN.test(out)) issues.push({ kind: 'urgency_lost', detail: 'You said it is needed now; the English does not say "now" or "urgent".' });
    if (ideas.has('later') && !LATER_EN.test(out)) issues.push({ kind: 'later_lost', detail: 'You said something can wait; the English does not say "later".' });
    const outKeys = new Set(keysIn(normalizeForMatch(out), hindiAliases(card)));
    for (const k of srcKeys) if (!outKeys.has(k)) issues.push({ kind: 'item_lost', detail: `${enName(card, k)} is missing from the English.` });
    for (const k of outKeys) if (!srcKeys.has(k)) issues.push({ kind: 'item_renamed', detail: `The English mentions ${enName(card, k)}, which you did not say.` });
  }
  if (back !== null) {
    const backIdeas = hindiUrgency(back);
    if (INVERSION_HI_GATE.test(back) && !sourceAlready) issues.push({ kind: 'back_inversion', detail: 'Read back into Hindi, it says "already".' });
    if (ideas.has('now') && !backIdeas.has('now')) issues.push({ kind: 'back_urgency_lost', detail: 'Read back into Hindi, the "now" is gone.' });
    if (target === 'te') {
      if (ideas.has('later') && !backIdeas.has('later')) issues.push({ kind: 'later_lost', detail: 'You said something can wait; read back into Hindi, the "later" is gone.' });
      const backKeys = new Set(keysIn(normalizeForMatch(back), hindiAliases(card)));
      for (const k of srcKeys) if (!backKeys.has(k)) issues.push({ kind: 'item_lost', detail: `${enName(card, k)} is missing from the Telugu (read back into Hindi).` });
      for (const k of backKeys) if (!srcKeys.has(k)) issues.push({ kind: 'item_renamed', detail: `Read back into Hindi, the Telugu mentions ${enName(card, k)}, which you did not say.` });
    }
  }
  const sens = checkSensitive(source, out, back, packOf(card).risk);
  for (const r of sens.issues) if (!issues.some((i) => i.kind === r.kind)) issues.push({ kind: r.kind, detail: r.detail });
  for (const r of checkAddedContent(source, out, back)) issues.push({ kind: r.kind, detail: r.where === 'back' ? 'Read back into Hindi, it is much longer than what you said.' : `The ${name} is much longer than what you said.` });
  return { ok: issues.length === 0, issues, ...(sens.notices.length > 0 ? { notices: sens.notices } : {}) };
}

// ---------------- DEC-397: the meaning gate for an English-speaking mechanic ----------------
// The source is the mechanic's English. Its urgency ideas come from the extractor's English lists (spokenIdeas with
// ENGLISH_SPEECH, the same words that set a finding's urgency); its item names from the card's English names and the
// pack's English aliases. The read-back is English (out -> en), judged with the English output patterns above.
//  - Hindi customer: the Hindi is screened with the Hindi output patterns of the Tamil -> Hindi gate (now, later,
//    already, "don't postpone", item names); the English read-back adds the read-back screens.
//  - Telugu customer: no Telugu word lists exist, so the Telugu is judged ONLY through its English read-back. Without
//    one nothing can be judged: FAIL CLOSED (read_back_missing), "not checked", never passed.
//  - Any other target: not checked (fail closed).
// The Tamil-only screens (Tamil letters, romanised Tamil words) are not used: they would misread English words.
const TAMIL_OR_TELUGU_IN = /[஀-௿ఀ-౿]/u;
const TAMIL_OR_DEVANAGARI_IN = /[஀-௿ऀ-ॿ]/u;
const NOT_EN = /\b(don'?t|do not|not|never|no need)\b/i;
export function checkTranslationFromEnglish(input: { source: string; out: string; back: string | null; target: string; card: RateCard; reviewed?: string | null }): TranslationCheck {
  const { source, out, back, target, card } = input;
  const issues: MeaningIssue[] = [];
  const notCheckable = (detail: string): TranslationCheck => ({ ok: false, issues: [...issues, { kind: 'read_back_missing', detail }] });
  const div = input.reviewed ? sourceDivergence(input.reviewed, source) : null;
  if (div) issues.push({ kind: 'source_mismatch', detail: `${SOURCE_MISMATCH} (${div})` });
  if (target !== 'hi' && target !== 'te') return notCheckable('This translation cannot be checked for an English-speaking mechanic, so its meaning was not checked.');
  const name = target === 'te' ? 'Telugu' : 'Hindi';
  if (target === 'hi' && (TAMIL_OR_TELUGU_IN.test(out) || !DEVANAGARI_IN.test(out))) issues.push({ kind: 'script_leak', detail: 'The Hindi is not in Hindi script (or contains Tamil or Telugu letters).' });
  if (target === 'te' && (TAMIL_OR_DEVANAGARI_IN.test(out) || ![...out].some((ch) => TELUGU_LETTER.test(ch)))) issues.push({ kind: 'script_leak', detail: 'The Telugu is not in Telugu script (or contains Tamil or Hindi letters).' });
  if (target === 'te' && back === null) return notCheckable('The English read-back of the Telugu is unavailable, so the meaning was not checked.');
  const ideas = spokenIdeas(source, ENGLISH_SPEECH);
  const sourceAlready = ALREADY_EN.test(source);
  const enAliases = mechanicAliases(card, 'en');
  const srcKeys = new Set(keysIn(normalizeForMatch(source), enAliases));
  if (target === 'hi') {
    const inv = INVERSION_HI_GATE.exec(out);
    if (inv && !sourceAlready) issues.push({ kind: 'inversion', detail: `The Hindi says "${inv[0]}" ("already" or "done"), which you did not say.` });
    if (ENGLISH_SPEECH.postponeNot.some((p) => normalizeForMatch(source).includes(normalizeForMatch(p)))) {
      const s = out.split(/[।.!?]/).find((x) => POSTPONE_HI.test(x));
      if (s && !NEG_HI.test(s)) issues.push({ kind: 'inversion', detail: 'The Hindi says to postpone; you said not to postpone.' });
    }
    const outIdeas = hindiUrgency(out);
    // "change it today" (an English urgency phrase) comes out as plain आज; that keeps the idea for a "today" source.
    if (/\btoday\b/i.test(source) && new RegExp(`${START}आज${END}`).test(out)) outIdeas.add('now');
    if (ideas.has('now') && !outIdeas.has('now')) issues.push({ kind: 'urgency_lost', detail: 'You said it is needed now; the Hindi does not say "now" or "urgent".' });
    if (ideas.has('later') && !outIdeas.has('later')) issues.push({ kind: 'later_lost', detail: 'You said something can wait; the Hindi does not say "later".' });
    const outKeys = new Set(keysIn(normalizeForMatch(out), hindiAliases(card)));
    for (const k of srcKeys) if (!outKeys.has(k)) issues.push({ kind: 'item_lost', detail: `${enName(card, k)} is missing from the Hindi.` });
    for (const k of outKeys) if (!srcKeys.has(k)) issues.push({ kind: 'item_renamed', detail: `The Hindi mentions ${enName(card, k)}, which you did not say.` });
  }
  if (back !== null) {
    const inv = ALREADY_EN.exec(back);
    if (inv && !sourceAlready) issues.push({ kind: 'back_inversion', detail: `Read back into English, it says "${inv[0]}".` });
    if (ideas.has('now') && !NOW_EN.test(back)) issues.push({ kind: 'back_urgency_lost', detail: 'Read back into English, the "now" is gone.' });
    if (ENGLISH_SPEECH.postponeNot.some((p) => normalizeForMatch(source).includes(normalizeForMatch(p)))) {
      const s = back.split(/[.!?]/).find((x) => /postpone|put (it )?off|delay|wait/i.test(x));
      if (s && !NOT_EN.test(s)) issues.push({ kind: 'back_inversion', detail: 'Read back into English, it says to postpone; you said not to postpone.' });
    }
    if (target === 'te') {
      if (ideas.has('later') && !LATER_EN.test(back)) issues.push({ kind: 'later_lost', detail: 'You said something can wait; read back into English, the "later" is gone.' });
      const backKeys = new Set(keysIn(normalizeForMatch(back), enAliases));
      for (const k of srcKeys) if (!backKeys.has(k)) issues.push({ kind: 'item_lost', detail: `${enName(card, k)} is missing from the Telugu (read back into English).` });
      for (const k of backKeys) if (!srcKeys.has(k)) issues.push({ kind: 'item_renamed', detail: `Read back into English, the Telugu mentions ${enName(card, k)}, which you did not say.` });
    }
  }
  const sens = checkSensitive(source, out, back, packOf(card).risk);
  for (const r of sens.issues) if (!issues.some((i) => i.kind === r.kind)) issues.push({ kind: r.kind, detail: r.detail });
  for (const r of checkAddedContent(source, out, back)) issues.push({ kind: r.kind, detail: r.where === 'back' ? 'Read back into English, it is much longer than what you said.' : `The ${name} is much longer than what you said.` });
  return { ok: issues.length === 0, issues, ...(sens.notices.length > 0 ? { notices: sens.notices } : {}) };
}
