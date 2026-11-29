// B4 (npm run eval:answers): a code-only meaning check for the demo answer "change the brake now, the horn can wait".
// It looks for the now/immediately idea, the already/earlier inversion seen in B3 (DEC-63), both item names and the
// later idea, in the Hindi output and in its Tamil back-translation. Pattern lists are drafts pending a native
// speaker; a pass here is a screening result, not a translation-quality claim.
import type { RateCard } from '../engine/rate-card.ts';
import { normalizeForMatch } from '../engine/phrase.ts';
import { keysIn, mechanicAliases } from './findings.ts';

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
const LATER_HI = /(बाद में|बाद मे|later|next time|फिर कभी|रुक सकता|रुक सकते|इंतज़ार|इंतजार)/i;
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
// are drafts pending a native speaker; a pass is a screening result, not a quality claim (PLAN 17).


const URGENT_TA = /(இப்பவே|இப்போவே|இப்போதே|இப்பொழுதே|இப்போது|இப்பொழுது|இப்போ(?![஀-௿])|உடனே|உடனடியாக|அவசர|இன்னைக்கே|இன்றே|urgent|immediately|right now)/i;
const LATER_TA = /(அப்புறம்|அப்பறம்|பிறகு|அடுத்த தடவை|காத்திருக்கலாம்|later|wait)/i;
// B5 (live tunnel run): Mayura's Tamil read-back of the inversion said "beforehand"; B3 saw "முன்னாடியே".
const ALREADY_TA = /(ஏற்கனவே|ஏற்கெனவே|முன்பே|முன்னாடியே|already|beforehand)/i;
const NOW_HI_ANY = new RegExp(`(${START}(अभी|अब|तुरंत|तुरन्त|फ़ौरन|फौरन|आज ही|इसी वक़्त|इसी वक्त|इसी समय)${END}|right now|\\bnow\\b|immediately|urgent)`, 'i');
const INVERSION_HI_GATE = new RegExp(`(पहले ही|पहले से|already|earlier|beforehand|(बदल|change कर|change) (दिया|दी|दिए|चुके|चुका|चुकी)${END}|बदला जा चुका)`, 'i');

export type MeaningIssueKind = 'inversion' | 'urgency_lost' | 'later_lost' | 'item_lost' | 'item_renamed' | 'back_inversion' | 'back_urgency_lost';
export interface MeaningIssue {
  readonly kind: MeaningIssueKind;
  /** Plain English for the mechanic, naming what changed. */
  readonly detail: string;
}
export interface TranslationCheck {
  readonly ok: boolean;
  readonly issues: readonly MeaningIssue[];
}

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
  const base = mechanicAliases(card);
  const stems = base.filter((a) => a.alias.endsWith('\u0BCD') && a.alias.length > 3).map((a) => ({ key: a.key, alias: a.alias.slice(0, -1) }));
  return [...base, ...stems].sort((a, b) => b.alias.length - a.alias.length);
}

const enName = (card: RateCard, key: string) => card.items.find((i) => i.key === key)?.labels.en.replace(/\s*\(.*\)$/, '') ?? key;

export function checkTranslation(input: { source: string; hindi: string; back: string | null; card: RateCard }): TranslationCheck {
  const { source, hindi, back, card } = input;
  const issues: MeaningIssue[] = [];
  const sourceAlready = ALREADY_TA.test(source);
  const inv = INVERSION_HI_GATE.exec(hindi);
  if (inv && !sourceAlready) issues.push({ kind: 'inversion', detail: `The Hindi says "${inv[0]}" ("already" or "done"), which you did not say.` });
  const urgent = URGENT_TA.test(source);
  if (urgent && !NOW_HI_ANY.test(hindi)) issues.push({ kind: 'urgency_lost', detail: 'You said it is needed now; the Hindi does not say "now" or "urgent".' });
  if (LATER_TA.test(source) && !LATER_HI.test(hindi)) issues.push({ kind: 'later_lost', detail: 'You said something can wait; the Hindi does not say "later".' });
  const srcKeys = new Set(keysIn(normalizeForMatch(source), tamilAliases(card)));
  const hiKeys = new Set(keysIn(normalizeForMatch(hindi), hindiAliases(card)));
  for (const k of srcKeys) if (!hiKeys.has(k)) issues.push({ kind: 'item_lost', detail: `${enName(card, k)} is missing from the Hindi.` });
  for (const k of hiKeys) if (!srcKeys.has(k)) issues.push({ kind: 'item_renamed', detail: `The Hindi mentions ${enName(card, k)}, which you did not say.` });
  if (back !== null) {
    if (ALREADY_TA.test(back) && !sourceAlready) issues.push({ kind: 'back_inversion', detail: 'Read back into Tamil, it says "already".' });
    if (urgent && !URGENT_TA.test(back)) issues.push({ kind: 'back_urgency_lost', detail: 'Read back into Tamil, the "now" is gone.' });
  }
  return { ok: issues.length === 0, issues };
}
