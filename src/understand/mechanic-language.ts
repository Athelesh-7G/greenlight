// DEC-386: the mechanic's spoken language, in ONE typed place. A case's mechanic speaks Tamil (default, every case before
// DEC-386) or Hindi. Everything that depends on it (speech-to-text language, accepted scripts, the wrong-language
// message, item names, urgency and negation words, speech hints) is read from the profile below, so a Tamil case uses
// exactly the values it used before and a Hindi path is chosen only by the case's stored language.
//
// The Hindi word lists here were written for DEC-386 and reviewed by a native Hindi speaker (12 Dec 2026, DEC-387); they
// are screening rules for proposals the mechanic still accepts or edits, never a decision. Pure: no I/O.
import type { RateCard } from '../engine/rate-card.ts';
import { packOf, type FindingLists } from './domain-pack.ts';
import { extractFindings, TAMIL_SPEECH, type Extraction, type SpeechLists } from './findings.ts';
import { keytermsFor } from './keyterms.ts';

export const MECHANIC_LANGUAGES = ['ta', 'hi', 'en'] as const;
export type MechLang = (typeof MECHANIC_LANGUAGES)[number];
export const isMechLang = (v: unknown): v is MechLang => v === 'ta' || v === 'hi' || v === 'en';

/** DEC-397: the customer languages offered with each mechanic language (the same language on both sides is never
 * offered; Telugu still needs its review gate on top of this). Tamil: Hindi, English, Telugu. Hindi: English, Telugu.
 * English: Hindi, Telugu. */
export const CUSTOMER_LANGUAGES_FOR: Readonly<Record<MechLang, readonly ('hi' | 'en' | 'te')[]>> = { ta: ['hi', 'en', 'te'], hi: ['en', 'te'], en: ['hi', 'te'] };
export const customerLanguageAllowed = (mech: MechLang, customer: string): boolean => (CUSTOMER_LANGUAGES_FOR[mech] as readonly string[]).includes(customer);

// ---------------- Hindi (Devanagari, plus the Latin forms Saaras writes in Hinglish) ----------------
const POSTPONE_NOT_HI = ['मत टालो', 'मत टालिए', 'टालो मत', 'टालिए मत', 'टालना नहीं', 'टालना मत', 'देर मत करो', 'देर मत कीजिए', 'देर नहीं करनी', "don't postpone", 'dont postpone'];
/** Bare "अभी" (now / still: "अभी ठीक है") and "जल्दी" (soon) are left out on purpose, like Tamil சீக்கிரம். */
const URGENT_HI = ['तुरंत', 'तुरन्त', 'फ़ौरन', 'फौरन', 'अभी के अभी', 'अभी बदल', 'अभी बदलना', 'अभी बदलो', 'आज ही', 'अर्जेंट', 'अर्जेन्ट', 'ज़रूरी है', 'जरूरी है', 'बहुत ज़रूरी', 'बहुत जरूरी', 'urgent', 'urgently', 'immediately', 'right now', 'today itself', 'turant', 'abhi ke abhi', 'aaj hi', ...POSTPONE_NOT_HI];
const CAN_WAIT_HI = ['बाद में', 'बाद मे', 'अगली बार', 'अगले हफ़्ते', 'अगले हफ्ते', 'अगले महीने', 'महीने बाद', 'रुक सकता है', 'रुक सकते हैं', 'रुक सकती है', 'फिर कभी', 'later', 'can wait', 'next time', 'next week', 'next month', 'baad mein', 'baad me'];
const NEGATION_HI = ['नहीं', 'नही', 'मत', 'ज़रूरत नहीं', 'जरूरत नहीं', 'not', 'no need', 'nahi', 'nahin'];
const NO_PROBLEM_HI = ['कोई दिक्कत नहीं', 'दिक्कत नहीं', 'कोई प्रॉब्लम नहीं', 'प्रॉब्लम नहीं', 'कोई समस्या नहीं', 'समस्या नहीं', 'no problem'];
const VOCATIVES_HI = ['भैया', 'भाई', 'भाई साहब', 'साहब', 'सर', 'जी', 'bhaiya', 'bhai', 'sir', 'bro'];
const REFERENCES_HI = ['इसे', 'इसको', 'उसे', 'उसको', 'यह', 'ये', 'वह', 'वो', 'इसका', 'उसका', 'this', 'it', 'that'];

/** Hindi spoken lists for the findings extractor. No sequence words: Hindi "बाद में" (later) and "उसके बाद" (after
 * that) are different phrases, so the Tamil அப்புறம் ambiguity does not arise. */
export const HINDI_SPEECH: SpeechLists = {
  lang: 'hi',
  urgent: URGENT_HI,
  canWait: CAN_WAIT_HI,
  negation: NEGATION_HI,
  postponeNot: POSTPONE_NOT_HI,
  sequenceStart: [],
  canVerb: null,
  noProblem: NO_PROBLEM_HI,
  vocatives: VOCATIVES_HI,
  references: REFERENCES_HI,
  joiners: ['और', 'लेकिन', 'मगर'],
};

// ---------------- English (DEC-397: Indian English, Latin script) ----------------
// Bare "now" and "soon" are left out on purpose (like Hindi अभी and Tamil சீக்கிரம்): "it is fine now" says nothing
// about urgency. "Change it now" style phrases carry it instead.
const POSTPONE_NOT_EN = ["don't postpone", 'dont postpone', 'do not postpone', "don't delay", 'dont delay', 'do not delay', "don't wait", 'do not wait', "don't put it off", "can't wait", 'cannot wait', 'should not wait', "shouldn't wait"];
const URGENT_EN = ['urgent', 'urgently', 'immediately', 'right now', 'right away', 'straight away', 'at once', 'asap', 'as soon as possible', 'today itself', 'now itself', 'today only', 'without delay', 'change it now', 'change now', 'change it today', 'change them today', 'change today', 'replace it today', 'replace them today', 'replace today', 'fix it today', 'do it today', 'replace it now', 'replace now', 'fix it now', 'do it now', 'needed now', 'needs it now', 'must change', 'must be changed', 'must be replaced', 'very important', 'important to change', ...POSTPONE_NOT_EN];
const WAIT_NOT_EN = ['not urgent', 'no hurry', 'no rush', 'not needed now', 'not now', 'not required now', "don't need to change it now", 'need not change now'];
const CAN_WAIT_EN = ['can wait', 'later', 'next time', 'next service', 'next visit', 'next week', 'next month', 'in a month', 'after a month', 'after some time', 'some other time', 'can be done later', 'leave it for now', 'it is okay for now', "it's okay for now", 'okay for now', 'ok for now', 'fine for now', 'for now it is fine', 'postpone', 'postponed', 'can postpone', ...WAIT_NOT_EN];
const NEGATION_EN = ['not', 'no need', "don't", 'dont', 'do not', "doesn't", 'does not', "isn't", 'is not', 'never', 'nothing'];
const NO_PROBLEM_EN = ['no problem', 'no issue', 'no issues', 'not a problem', 'nothing wrong'];
const VOCATIVES_EN = ['sir', 'madam', 'maam', "ma'am", 'bro', 'boss', 'brother', 'anna', 'bhaiya', 'ji'];
const REFERENCES_EN = ['this', 'it', 'that', 'these', 'those', 'they', 'both'];

/** English spoken lists for the findings extractor. "and" / "but" also end a clause ("the chain is loose and the horn
 * can wait" is two clauses), like the Hindi joiners. */
export const ENGLISH_SPEECH: SpeechLists = {
  lang: 'en',
  urgent: URGENT_EN,
  canWait: CAN_WAIT_EN,
  negation: NEGATION_EN,
  postponeNot: POSTPONE_NOT_EN,
  waitNot: WAIT_NOT_EN,
  sequenceStart: [],
  canVerb: null,
  noProblem: NO_PROBLEM_EN,
  vocatives: VOCATIVES_EN,
  references: REFERENCES_EN,
  joiners: ['and', 'but'],
};

/** English inflections and fault words added to every domain's repair list for an English-speaking mechanic (the
 * packs' lists are base forms: "change" does not match "changing"). Domain names come from the pack's `english`. */
const ENGLISH_REPAIR_WORDS = ['changing', 'changed', 'replacing', 'replaced', 'repaired', 'fixing', 'worn out', 'wearing', 'damaged', 'cracked', 'leaking', 'weak', 'dead', 'faulty', 'not working', 'stopped working', 'tighten', 'tightening', 'adjust', 'adjusting', 'clean', 'cleaning', 'bent', 'rusted', 'rusty', 'dirty', 'jammed', 'stuck', 'choked', 'blocked', 'noisy', 'making noise', 'overdue', 'gone', 'finished'];

/** Hindi words added to the garage pack's topic / part / repair lists (the pack's English entries still apply). */
const HINDI_FINDING_WORDS = {
  topic_words: ['लीक', 'लीकेज', 'रिसाव'],
  part_words: ['साइलेंसर', 'सीट', 'स्टैंड', 'हैंडल', 'गियर', 'मीटर', 'स्पीडोमीटर', 'वायरिंग', 'इंडिकेटर', 'मडगार्ड', 'सस्पेंशन', 'शॉकर', 'व्हील', 'पहिया', 'रिम', 'तीली', 'बेयरिंग', 'किक', 'पिस्टन', 'वाल्व', 'गैस्केट', 'रेडिएटर', 'टंकी', 'टैंक', 'लॉक', 'ताला', 'डिस्क', 'फोर्क', 'लाइट'],
  repair_words: ['बदल', 'बदलना', 'बदलो', 'बदलने', 'बदलवा', 'ठीक करना', 'ठीक कर', 'रिपेयर', 'सर्विस', 'मरम्मत', 'खराब', 'ख़राब', 'टूट', 'टूटा', 'टूटी', 'घिस', 'घिसा', 'घिसी', 'ढीला', 'ढीली', 'आवाज़', 'आवाज', 'दिक्कत', 'प्रॉब्लम', 'समस्या', 'काम नहीं', 'चल नहीं'],
} as const;

export interface MechanicProfile {
  readonly lang: MechLang;
  /** Saaras language_code for both mechanic calls (codemix and the parallel transcribe call). */
  readonly sttCode: 'ta-IN' | 'hi-IN' | 'en-IN';
  /** Detected codes accepted from Saaras. */
  readonly allowedCodes: readonly string[];
  /** Scripts a mechanic transcript may be written in (GL-12 script check). */
  readonly scripts: readonly ('Latin' | 'Devanagari' | 'Tamil')[];
  readonly wrongLanguage: string;
  readonly speech: SpeechLists;
  /** English name of the language, for server messages. */
  readonly nameEn: 'Tamil' | 'Hindi' | 'English';
}

export const MECHANIC_PROFILES: Readonly<Record<MechLang, MechanicProfile>> = {
  ta: { lang: 'ta', sttCode: 'ta-IN', allowedCodes: ['ta-IN', 'en-IN'], scripts: ['Tamil', 'Latin'], wrongLanguage: 'I could not understand this language. Please speak Tamil.', speech: TAMIL_SPEECH, nameEn: 'Tamil' },
  hi: { lang: 'hi', sttCode: 'hi-IN', allowedCodes: ['hi-IN', 'en-IN'], scripts: ['Devanagari', 'Latin'], wrongLanguage: 'I could not understand this language. Please speak Hindi.', speech: HINDI_SPEECH, nameEn: 'Hindi' },
  // DEC-397: Indian English. Latin script only, so a clip transcribed in another script is refused (wrong language).
  en: { lang: 'en', sttCode: 'en-IN', allowedCodes: ['en-IN'], scripts: ['Latin'], wrongLanguage: 'I could not understand this language. Please speak English.', speech: ENGLISH_SPEECH, nameEn: 'English' },
};

export const profileOf = (lang: MechLang | undefined): MechanicProfile => MECHANIC_PROFILES[lang ?? 'ta'];

/** The finding lists for a card in a language: the pack's lists as they are (Tamil), plus the Hindi words (Hindi). */
export function findingListsFor(card: RateCard, lang: MechLang): FindingLists {
  const pack = packOf(card);
  const base = pack.findings;
  if (lang === 'ta') return base;
  if (lang === 'en') return { ...base, part_words: [...base.part_words, ...(pack.english?.part_words ?? [])], repair_words: [...base.repair_words, ...ENGLISH_REPAIR_WORDS, ...(pack.english?.repair_words ?? [])] };
  return {
    ...base,
    topic_words: [...base.topic_words, ...HINDI_FINDING_WORDS.topic_words],
    part_words: [...base.part_words, ...HINDI_FINDING_WORDS.part_words],
    repair_words: [...base.repair_words, ...HINDI_FINDING_WORDS.repair_words],
  };
}

/** Findings of a mechanic transcript in the case's language (Tamil: exactly extractFindings(transcript, card)). */
export function extractFindingsIn(transcript: string, card: RateCard, lang: MechLang = 'ta'): Extraction {
  return lang === 'ta' ? extractFindings(transcript, card) : extractFindings(transcript, card, findingListsFor(card, lang), profileOf(lang).speech);
}

/** Speech hints for the mechanic's calls: Tamil = the mechanic hints (DEC-178); Hindi = the Hindi forms (labels.hi and
 * aliases_hi, Devanagari first), the same list a Hindi customer's call gets. */
export function mechanicKeyterms(card: RateCard, lang: MechLang): string[] {
  return keytermsFor(card, lang === 'ta' ? 'mechanic' : lang === 'hi' ? 'customer' : 'english');
}

/** Every name the voice-command grammar may match for one item, for the mechanic's language. */
export function mechanicItemNames(item: RateCard['items'][number], lang: MechLang): string[] {
  if (lang === 'ta') return [...item.aliases, item.labels.en, item.labels.ta];
  // DEC-397: English: the English label and Latin-script aliases only (pack English aliases are for findings).
  if (lang === 'en') return [item.labels.en, ...item.aliases.filter((a) => /^[\p{Script=Latin}\s'-]+$/u.test(a))];
  return [...(item.aliases_hi ?? []), item.labels.hi, item.labels.en, ...item.aliases.filter((a) => /^[\p{Script=Latin}\s'-]+$/u.test(a))];
}
