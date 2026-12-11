// Customer-facing templates (PLAN Appendix B). Every amount and quantity comes from ledger values (integer paise,
// integer qty) through numbers.ts; no figure is ever taken from free text or translation (GL-9).
// Tamil strings reviewed by a native Tamil speaker (the maintainer); Hindi strings reviewed by a native Hindi speaker.
import type { Lang, RateCard } from '../engine/rate-card.ts';
import { labelIn, teString, type CustomerLang } from './telugu.ts';
import { countToWords, formatAmountDigits, formatRupees, rupeesToWords } from './numbers.ts';

export interface Rendered {
  /** For the screen: digits. */
  readonly display: string;
  /** For speech (Bulbul): number words, so the voice never interprets digits. */
  readonly spoken: string;
}

export interface LineValues {
  readonly key: string;
  readonly qty: number;
  readonly unit_price_paise: number;
}

export interface SnapshotValues {
  readonly items: readonly LineValues[];
  readonly total_paise: number;
}

const CURRENCY = { hi: { rupees: 'रुपये', paise: 'पैसे' }, ta: { rupees: 'ரூபாய்', paise: 'பைசா' }, en: { rupees: 'rupees', paise: 'paise' } } as const;
const PIECES = { hi: 'नग', ta: 'எண்ணிக்கை', en: 'pcs' } as const;
const PIECES_SPOKEN = { hi: 'नग', ta: 'எண்ணிக்கை', en: 'pieces' } as const;

function checkInt(value: number, what: string, min = 0): void {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min) throw new TypeError(`${what} must be an integer >= ${min} (got ${value})`);
}

// Lane T (DEC-363): Telugu wording comes from the Telugu strings table (draft until reviewed; English fallback). No
// Telugu number words exist for speech, so a Telugu `spoken` form keeps the digits (Telugu speech is not offered).
const teCurrency = () => ({ rupees: teString('t.rupees', 'rupees'), paise: teString('t.paise', 'paise') });

/** "450 रुपये" / "चार सौ पचास रुपये" (paise added only when non-zero). */
export function amount(lang: CustomerLang, paise: number): Rendered {
  checkInt(paise, 'paise');
  if (lang === 'te') {
    const c = teCurrency();
    const display = `${formatAmountDigits(paise)} ${c.rupees}`;
    return { display, spoken: display };
  }
  const rupees = Math.floor(paise / 100);
  const p = paise % 100;
  const c = CURRENCY[lang];
  const spoken = p === 0 ? `${rupeesToWords(rupees, lang)} ${c.rupees}` : `${rupeesToWords(rupees, lang)} ${c.rupees} ${rupeesToWords(p, lang)} ${c.paise}`;
  return { display: `${formatAmountDigits(paise)} ${c.rupees}`, spoken };
}

function lineTotal(line: LineValues): number {
  checkInt(line.qty, 'qty', 1);
  checkInt(line.unit_price_paise, 'unit_price_paise');
  const t = line.qty * line.unit_price_paise;
  checkInt(t, 'line total');
  return t;
}

function itemName(lang: CustomerLang, line: LineValues, card: RateCard): Rendered {
  const label = labelIn(card, line.key, lang);
  if (line.qty === 1) return { display: label, spoken: label };
  if (lang === 'te') {
    const d = `${label} (${line.qty} ${teString('t.pieces', 'pcs')})`;
    return { display: d, spoken: d };
  }
  return { display: `${label} (${line.qty} ${PIECES[lang]})`, spoken: `${label} (${countToWords(line.qty, lang)} ${PIECES_SPOKEN[lang]})` };
}

function joinList(lang: CustomerLang, parts: readonly string[]): string {
  if (lang === 'ta' || lang === 'te') return parts.join(', ');
  const and = lang === 'hi' ? ' और ' : ' and ';
  if (parts.length <= 1) return parts.join('');
  return `${parts.slice(0, -1).join(', ')}${and}${parts.at(-1)}`;
}

/** Appendix B "item line": "{name}, {price} रुपये". */
export function itemLine(lang: CustomerLang, line: LineValues, card: RateCard): Rendered {
  const name = itemName(lang, line, card);
  const a = amount(lang, lineTotal(line));
  return { display: `${name.display}, ${a.display}`, spoken: `${name.spoken}, ${a.spoken}` };
}

const BUDGET = {
  hi: (a: string) => `आपका बजट ${a} है।`,
  ta: (a: string) => `உங்கள் பட்ஜெட் ${a}.`,
  en: (a: string) => `Your budget is ${a}.`,
} as const;

export function budgetSet(lang: CustomerLang, budgetPaise: number): Rendered {
  const a = amount(lang, budgetPaise);
  if (lang === 'te') return { display: teString('t.budget', 'Your budget is {a}.', { a: a.display }), spoken: teString('t.budget', 'Your budget is {a}.', { a: a.spoken }) };
  return { display: BUDGET[lang](a.display), spoken: BUDGET[lang](a.spoken) };
}

const READBACK = {
  hi: (items: string, total: string) => `आपने ये काम चुने हैं: ${items}। कुल ${total}। पक्का करने के लिए हरा बटन दबाइए।`,
  ta: (items: string, total: string) => `நீங்கள் தேர்ந்தெடுத்த வேலைகள்: ${items}. மொத்தம் ${total}. உறுதி செய்ய பச்சை பொத்தானை அழுத்துங்கள்.`,
  en: (items: string, total: string) => `You selected: ${items}. Total ${total}. Tap the green button to confirm.`,
} as const;

/** Selection read-back from a snapshot. Refuses a snapshot whose total differs from its lines. */
export function readback(lang: CustomerLang, snapshot: SnapshotValues, card: RateCard): Rendered {
  if (snapshot.items.length === 0) throw new TypeError('read-back needs at least one item');
  const totals = snapshot.items.map(lineTotal);
  const sum = totals.reduce((s, t) => s + t, 0);
  checkInt(snapshot.total_paise, 'total_paise');
  if (sum !== snapshot.total_paise) throw new TypeError(`snapshot total ${snapshot.total_paise} differs from its lines (${sum})`);
  const segments = snapshot.items.map((line, i) => {
    const name = itemName(lang, line, card);
    const a = amount(lang, totals[i]!);
    return { display: `${name.display} ${a.display}`, spoken: `${name.spoken} ${a.spoken}` };
  });
  const total = amount(lang, sum);
  if (lang === 'te') {
    const en = 'You selected: {items}. Total {total}. Tap the green button to confirm.';
    return {
      display: teString('t.readback', en, { items: joinList(lang, segments.map((s) => s.display)), total: total.display }),
      spoken: teString('t.readback', en, { items: joinList(lang, segments.map((s) => s.spoken)), total: total.spoken }),
    };
  }
  return {
    display: READBACK[lang](joinList(lang, segments.map((s) => s.display)), total.display),
    spoken: READBACK[lang](joinList(lang, segments.map((s) => s.spoken)), total.spoken),
  };
}

const CONFIRMED = {
  hi: (a: string) => `आपने ${a} के काम पक्के किए।`,
  ta: (a: string) => `நீங்கள் ${a} வேலைகளை உறுதி செய்தீர்கள்.`,
  en: (a: string) => `You confirmed work worth ${a}.`,
} as const;

export function confirmedNotice(lang: CustomerLang, totalPaise: number): Rendered {
  const a = amount(lang, totalPaise);
  if (lang === 'te') return { display: teString('t.confirmed', 'You confirmed work worth {a}.', { a: a.display }), spoken: teString('t.confirmed', 'You confirmed work worth {a}.', { a: a.spoken }) };
  return { display: CONFIRMED[lang](a.display), spoken: CONFIRMED[lang](a.spoken) };
}

/**
 * Mechanic-facing, third person (B3 fix 1): "Deepak confirmed work worth ₹700". The customer's own screen keeps the
 * second-person confirmedNotice. The amount is a ledger value through formatRupees (GL-9).
 */
export function confirmedByCustomer(lang: Lang, name: string, totalPaise: number): string {
  const a = formatRupees(totalPaise);
  if (lang === 'ta') return `${name} ${a} மதிப்புள்ள வேலைகளை உறுதி செய்தார்`;
  if (lang === 'hi') return `${name} ने ${a} के काम पक्के किए`;
  return `${name} confirmed work worth ${a}`;
}

/** Fixed (figure-free) templates from Appendix B. */
export const FIXED_TEMPLATES = {
  greeting: {
    hi: 'सेल्वम ने आपकी गाड़ी देख ली है। सुनने के लिए बटन दबाइए।',
    ta: 'செல்வம் உங்கள் வண்டியைப் பார்த்துவிட்டார். கேட்க பொத்தானை அழுத்துங்கள்.',
    en: 'Selvam has checked your vehicle. Tap to listen.',
  },
  review_prompt: {
    hi: 'मैंने जो सुना वह देखिए। चयन और रकम सही हो तभी हरा बटन दबाइए।',
    ta: 'நான் கேட்டதைப் பாருங்கள். தேர்வும் தொகையும் சரியாக இருந்தால் மட்டும் பச்சை பொத்தானை அழுத்துங்கள்.',
    en: 'Review what I heard. Tap Confirm only if the selection and amount are correct.',
  },
  /** For a selection the customer made by taps (B3 fix 8). */
  review_selection: {
    hi: 'अपना चयन देखिए। चयन और रकम सही हो तभी हरा बटन दबाइए।',
    ta: 'உங்கள் தேர்வைப் பாருங்கள். தேர்வும் தொகையும் சரியாக இருந்தால் மட்டும் பச்சை பொத்தானை அழுத்துங்கள்.',
    en: 'Review your selection. Tap Confirm only if the selection and amount are correct.',
  },
  answer_label: {
    hi: 'सेल्वम का जवाब · मशीन अनुवाद · आवाज़ Greenlight की',
    ta: 'செல்வத்தின் பதில் · இயந்திர மொழிபெயர்ப்பு · குரல் Greenlight',
    en: "Selvam's answer · machine-translated · spoken by Greenlight",
  },
  reason_chip: {
    hi: 'सेल्वम ने कहा · मशीन अनुवाद',
    ta: 'செல்வம் சொன்னது · இயந்திர மொழிபெயர்ப்பு',
    en: 'Selvam said · machine-translated',
  },
  stale: {
    hi: 'कुछ बदल गया है। कृपया नया विवरण देखिए।',
    ta: 'ஏதோ மாறிவிட்டது. புதிய விவரத்தைப் பாருங்கள்.',
    en: 'Something changed. Please review the new details.',
  },
  urgent_chip: {
    hi: 'मैकेनिक ने इसे अर्जेंट बताया',
    ta: 'மெக்கானிக் இதை அவசரம் என்று குறிப்பிட்டார்',
    en: 'Mechanic marked this urgent',
  },
  machine_label: {
    hi: 'मशीन अनुवाद',
    ta: 'இயந்திர மொழிபெயர்ப்பு',
    en: 'Machine-translated',
  },
  retry: {
    hi: 'फिर से कोशिश कीजिए, या लिखकर बताइए।',
    ta: 'மீண்டும் முயலுங்கள், அல்லது தட்டச்சு செய்யுங்கள்.',
    en: 'Try again, or type instead.',
  },
} as const satisfies Record<string, Record<Lang, string>>;

export const reviewPrompt = (lang: Lang): string => FIXED_TEMPLATES.review_prompt[lang];
export const staleNotice = (lang: Lang): string => FIXED_TEMPLATES.stale[lang];
export const urgentChip = (lang: Lang): string => FIXED_TEMPLATES.urgent_chip[lang];
export const machineLabel = (lang: Lang): string => FIXED_TEMPLATES.machine_label[lang];
export const greeting = (lang: Lang): string => FIXED_TEMPLATES.greeting[lang];
export const retryPrompt = (lang: Lang): string => FIXED_TEMPLATES.retry[lang];

/** DEC-236: the fixed templates that name the technician or the vehicle, for the RO / water-purifier service ("ro-"
 * cases; technician Murugan, synthetic like Selvam). Every other template is the same in both domains. Hindi and
 * Tamil of greeting, answer_label and reason_chip need native review; urgent_chip was reviewed natively (DEC-381). server/views.ts uses FIXED_TEMPLATES; switching it to fixedTemplatesFor(caseId) is an
 * integrator step (views.ts is outside lane B). */
const RO_FIXED = {
  greeting: {
    hi: 'मुरुगन ने आपका वॉटर प्यूरीफ़ायर देख लिया है। सुनने के लिए बटन दबाइए।',
    ta: 'முருகன் உங்கள் வாட்டர் ப்யூரிஃபையரைப் பார்த்துவிட்டார். கேட்க பொத்தானை அழுத்துங்கள்.',
    en: 'Murugan has checked your water purifier. Tap to listen.',
  },
  answer_label: {
    hi: 'मुरुगन का जवाब · मशीन अनुवाद · आवाज़ Greenlight की',
    ta: 'முருகனின் பதில் · இயந்திர மொழிபெயர்ப்பு · குரல் Greenlight',
    en: "Murugan's answer · machine-translated · spoken by Greenlight",
  },
  reason_chip: {
    hi: 'मुरुगन ने कहा · मशीन अनुवाद',
    ta: 'முருகன் சொன்னது · இயந்திர மொழிபெயர்ப்பு',
    en: 'Murugan said · machine-translated',
  },
  /** DEC-381: as given by native speakers of Hindi, Tamil (the maintainer) and Telugu on 11 Dec 2026. */
  urgent_chip: {
    hi: 'टेक्नीशियन ने इसे अर्जेंट बताया',
    ta: 'டெக்னீஷியன் இதை அவசரம் என்று குறிப்பிட்டார்',
    en: 'Technician marked this urgent',
  },
} as const;
export function fixedTemplatesFor(caseId: string): Readonly<Record<keyof typeof FIXED_TEMPLATES, Readonly<Record<Lang, string>>>> {
  return caseId.startsWith('ro-') ? { ...FIXED_TEMPLATES, ...RO_FIXED } : FIXED_TEMPLATES;
}

/** Lane T: a fixed template in a customer language; Telugu from the strings table ("t.<name>", RO: "t.ro_<name>"). */
export function fixedTemplate(name: keyof typeof FIXED_TEMPLATES, lang: CustomerLang, caseId: string): string {
  const t = fixedTemplatesFor(caseId)[name];
  if (lang !== 'te') return t[lang];
  const ro = caseId.startsWith('ro-') && name in RO_FIXED;
  return teString(ro ? `t.ro_${name}` : `t.${name}`, t.en);
}
/** Lane T: the fixed templates' Telugu table keys with their English (for the drafting and review scripts). */
export function fixedTemplateSources(): Array<{ key: string; english: string }> {
  return [
    ...Object.entries(FIXED_TEMPLATES).map(([k, v]) => ({ key: `t.${k}`, english: v.en })),
    ...Object.entries(RO_FIXED).map(([k, v]) => ({ key: `t.ro_${k}`, english: v.en })),
  ];
}
