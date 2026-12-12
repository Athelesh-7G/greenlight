// DEC-386: the workspace strings of a Hindi-speaking mechanic's case. The fixed strings (strings.ts) name the mechanic's
// language as Tamil and the customer's as Hindi; in a Hindi-mechanic case the mechanic speaks Hindi and the customer
// English or Telugu. Every string whose English or Tamil names Tamil has an explicit override below (no substring
// guessing on the Tamil side); the English side is rewritten customer language first ("Hindi" -> English/Telugu),
// then "Tamil" -> "Hindi". Tamil-case rendering is untouched (the transform is applied only for a Hindi case).
//
// The Tamil texts below were written for DEC-386 and reviewed by a native Tamil speaker (the maintainer, 12 Dec 2026,
// DEC-387). {c:loc} etc. are the customer language's Tamil case forms. Since DEC-387 the Hindi case's workspace shows
// Hindi (hindi-garage-strings.ts); the English rewrite below is what it shows beside the Hindi.
import type { Pair } from '../ui/tx.tsx';
import { G, TA_LANGUAGE_FORMS, TA_LANGUAGE_SLOTS, type GKey, type TaCase } from './strings.ts';

export type HiCustomer = 'en' | 'te';

/** Tamil case forms of "English" (DEC-386; reviewed by the maintainer, DEC-387). Telugu reuses the DEC-374 table. */
export const TA_ENGLISH_FORMS: Readonly<Record<TaCase, string>> = { nom: 'ஆங்கிலம்', acc: 'ஆங்கிலத்தை', loc: 'ஆங்கிலத்தில்', abl: 'ஆங்கிலத்திலிருந்து', dat: 'ஆங்கிலத்துக்கு' };
const taForms = (c: HiCustomer): Readonly<Record<TaCase, string>> => (c === 'te' ? TA_LANGUAGE_FORMS.te : TA_ENGLISH_FORMS);

/** Overrides: `ta` always; `en` only where the English rewrite would be wrong. */
export const HI_MECH_OVERRIDES: Readonly<Partial<Record<GKey, { readonly ta: string; readonly en?: string }>>> = {
  findHint: { ta: 'செல்வம் பிரச்சினையை இந்தியில் சொல்கிறார். வாடிக்கையாளருக்கு எதுவும் போகும் முன் எழுத்து வடிவைச் சரிபாருங்கள்.' },
  recordTa: { ta: 'இந்தியில் பேசுங்கள்' },
  typeLabel: { ta: 'இந்தியில் (அல்லது Hinglish-ல்) தட்டச்சு செய்யுங்கள்' },
  checkLabel: { ta: 'இந்தி எழுத்து வடிவைச் சரிபார்த்துத் திருத்துங்கள்' },
  tamilCheck: { ta: 'இந்திச் சரிபார்ப்பு' },
  checkInTamil: { ta: 'இந்தியில் சரிபார்' },
  noTamilCheck: { ta: '(இந்திச் சரிபார்ப்பு கிடைக்கவில்லை)' },
  tamilCheckUnavailable: { ta: 'இந்திச் சரிபார்ப்பு கிடைக்கவில்லை' },
  noQuestions: { ta: 'இன்னும் கேள்விகள் இல்லை. அவை இந்தியில் மொழிபெயர்க்கப்பட்டு இங்கே வரும்.' },
  tamilCheckBack: { ta: 'இந்திச் சரிபார்ப்பு · பொருளைச் சரிபார்க்க மீண்டும் இந்தியில்' },
  gatePass: { ta: 'தானியங்கி சரிபார்ப்பில் தெரிந்த ஆபத்தான முறை எதுவும் இல்லை. அது எல்லாவற்றையும் கண்டுபிடிக்காது. அனுப்பும் முன் இந்திச் சரிபார்ப்பைப் படியுங்கள்.' },
  crossCheckHint: { ta: 'இரண்டாவது மொழிபெயர்ப்பு சில முக்கிய விவரங்களில் வேறுபடுகிறது. அனுப்பும் முன் இந்திச் சரிபார்ப்பைப் படியுங்கள். இது அனுப்புவதைத் தடுக்காது.' },
  riskAddedBack: { ta: 'இந்தியில் திரும்பப் படிக்கும்போது, நீங்கள் சொன்னதை விட மிக நீளமாக உள்ளது.' },
  riskLeakTamil: { ta: '{c:loc} இந்தி எழுத்துகள் உள்ளன.' },
  riskLeakTanglish: { ta: 'நீங்கள் சொல்லாத, ஆங்கில எழுத்தில் எழுதிய இந்திச் சொற்கள் மொழிபெயர்ப்பில் உள்ளன.' },
  answerInTamil: { ta: 'இந்தியில் பதில் சொல்லுங்கள்' },
  errLanguage: { ta: 'இந்த மொழி புரியவில்லை. இந்தியில் பேசுங்கள்.' },
  // The committed clip IS Tamil; a Hindi case never offers it (server 409 CLIP_LANGUAGE), so the text stays true as is.
  liveClipNote: { ta: G.liveClipNote.ta!, en: G.liveClipNote.en },
  convCaption: { ta: '{nameTa} {c:loc} கேட்கிறார் → நீங்கள் இந்தியில் படிக்கிறீர்கள். நீங்கள் இந்தியில் பதில் சொல்கிறீர்கள் → {nameTa} {c:loc} படிக்கிறார்.' },
  questionDir: { ta: '{nameTa} {c:loc} கேட்டது → உங்களுக்கு இந்தியில்' },
  answerDir: { ta: 'நீங்கள் இந்தியில் சொன்னது → {nameTa}-க்கு {c:loc}' },
  simplerHint: {
    ta: 'எளிய வார்த்தைகளைப் பயன்படுத்துங்கள்: ஒவ்வொரு பொருளுக்கும் ஒரு சிறிய வாக்கியம், உதாரணமாக "ब्रेक अभी बदलना है।"',
    en: 'Use simpler words: one short sentence per item, for example "ब्रेक अभी बदलना है।"',
  },
  searchCard: { ta: 'தேடுங்கள்: brake, chain, ब्रेक…', en: 'Search: brake, chain, ब्रेक…' },
};

const fillCases = (ta: string, c: HiCustomer): string => ta.replace(/\{c:(nom|acc|loc|abl|dat)\}/g, (_m, k: TaCase) => taForms(c)[k]);
/** The customer language's English name. */
const custEn = (c: HiCustomer) => (c === 'te' ? 'Telugu' : 'English');

/** A Tamil string with the customer's Hindi mentions in the DEC-374 slots swapped for the customer language. */
function taCustomerOnly(k: GKey, ta: string, c: HiCustomer): string {
  const slots = TA_LANGUAGE_SLOTS[k];
  if (!slots) return ta;
  let out = '';
  let rest = ta;
  for (const cs of slots) {
    const at = rest.indexOf(TA_LANGUAGE_FORMS.hi[cs]);
    if (at < 0) throw new Error(`Tamil string ${k}: no ${cs} form of the language name`);
    out += rest.slice(0, at) + taForms(c)[cs];
    rest = rest.slice(at + TA_LANGUAGE_FORMS.hi[cs].length);
  }
  return out + rest;
}

/** DEC-386: a workspace string for a Hindi-speaking mechanic's case with an English or Telugu customer. */
export function forHindiMechanic(k: GKey, p: Pair, c: HiCustomer): Pair {
  const o = HI_MECH_OVERRIDES[k];
  const en = o?.en ?? p.en.replace(/\bHindi\b/g, custEn(c)).replace(/\bTamil\b/g, 'Hindi').replace(/\bTanglish\b/g, 'Hinglish');
  const ta = o ? fillCases(o.ta, c) : p.ta !== undefined ? taCustomerOnly(k, p.ta, c) : undefined;
  return { en, ...(p.hi !== undefined ? { hi: p.hi } : {}), ...(ta !== undefined ? { ta } : {}) };
}
