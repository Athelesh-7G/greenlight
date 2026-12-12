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

export const MECHANIC_LANGUAGES = ['ta', 'hi'] as const;
export type MechLang = (typeof MECHANIC_LANGUAGES)[number];
export const isMechLang = (v: unknown): v is MechLang => v === 'ta' || v === 'hi';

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

/** Hindi words added to the garage pack's topic / part / repair lists (the pack's English entries still apply). */
const HINDI_FINDING_WORDS = {
  topic_words: ['लीक', 'लीकेज', 'रिसाव'],
  part_words: ['साइलेंसर', 'सीट', 'स्टैंड', 'हैंडल', 'गियर', 'मीटर', 'स्पीडोमीटर', 'वायरिंग', 'इंडिकेटर', 'मडगार्ड', 'सस्पेंशन', 'शॉकर', 'व्हील', 'पहिया', 'रिम', 'तीली', 'बेयरिंग', 'किक', 'पिस्टन', 'वाल्व', 'गैस्केट', 'रेडिएटर', 'टंकी', 'टैंक', 'लॉक', 'ताला', 'डिस्क', 'फोर्क', 'लाइट'],
  repair_words: ['बदल', 'बदलना', 'बदलो', 'बदलने', 'बदलवा', 'ठीक करना', 'ठीक कर', 'रिपेयर', 'सर्विस', 'मरम्मत', 'खराब', 'ख़राब', 'टूट', 'टूटा', 'टूटी', 'घिस', 'घिसा', 'घिसी', 'ढीला', 'ढीली', 'आवाज़', 'आवाज', 'दिक्कत', 'प्रॉब्लम', 'समस्या', 'काम नहीं', 'चल नहीं'],
} as const;

export interface MechanicProfile {
  readonly lang: MechLang;
  /** Saaras language_code for both mechanic calls (codemix and the parallel transcribe call). */
  readonly sttCode: 'ta-IN' | 'hi-IN';
  /** Detected codes accepted from Saaras. */
  readonly allowedCodes: readonly string[];
  /** Scripts a mechanic transcript may be written in (GL-12 script check). */
  readonly scripts: readonly ('Latin' | 'Devanagari' | 'Tamil')[];
  readonly wrongLanguage: string;
  readonly speech: SpeechLists;
  /** English name of the language, for server messages. */
  readonly nameEn: 'Tamil' | 'Hindi';
}

export const MECHANIC_PROFILES: Readonly<Record<MechLang, MechanicProfile>> = {
  ta: { lang: 'ta', sttCode: 'ta-IN', allowedCodes: ['ta-IN', 'en-IN'], scripts: ['Tamil', 'Latin'], wrongLanguage: 'I could not understand this language. Please speak Tamil.', speech: TAMIL_SPEECH, nameEn: 'Tamil' },
  hi: { lang: 'hi', sttCode: 'hi-IN', allowedCodes: ['hi-IN', 'en-IN'], scripts: ['Devanagari', 'Latin'], wrongLanguage: 'I could not understand this language. Please speak Hindi.', speech: HINDI_SPEECH, nameEn: 'Hindi' },
};

export const profileOf = (lang: MechLang | undefined): MechanicProfile => MECHANIC_PROFILES[lang ?? 'ta'];

/** The finding lists for a card in a language: the pack's lists as they are (Tamil), plus the Hindi words (Hindi). */
export function findingListsFor(card: RateCard, lang: MechLang): FindingLists {
  const base = packOf(card).findings;
  if (lang === 'ta') return base;
  return {
    ...base,
    topic_words: [...base.topic_words, ...HINDI_FINDING_WORDS.topic_words],
    part_words: [...base.part_words, ...HINDI_FINDING_WORDS.part_words],
    repair_words: [...base.repair_words, ...HINDI_FINDING_WORDS.repair_words],
  };
}

/** Findings of a mechanic transcript in the case's language (Tamil: exactly extractFindings(transcript, card)). */
export function extractFindingsIn(transcript: string, card: RateCard, lang: MechLang = 'ta'): Extraction {
  return lang === 'ta' ? extractFindings(transcript, card) : extractFindings(transcript, card, findingListsFor(card, 'hi'), HINDI_SPEECH);
}

/** Speech hints for the mechanic's calls: Tamil = the mechanic hints (DEC-178); Hindi = the Hindi forms (labels.hi and
 * aliases_hi, Devanagari first), the same list a Hindi customer's call gets. */
export function mechanicKeyterms(card: RateCard, lang: MechLang): string[] {
  return keytermsFor(card, lang === 'ta' ? 'mechanic' : 'customer');
}

/** Every name the voice-command grammar may match for one item, for the mechanic's language. */
export function mechanicItemNames(item: RateCard['items'][number], lang: MechLang): string[] {
  if (lang === 'ta') return [...item.aliases, item.labels.en, item.labels.ta];
  return [...(item.aliases_hi ?? []), item.labels.hi, item.labels.en, ...item.aliases.filter((a) => /^[\p{Script=Latin}\s'-]+$/u.test(a))];
}
