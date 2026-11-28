// Deterministic money formatting and number words (PLAN 9.4). Table-driven; no Intl, no locale data.
// Hindi 1..99 checked against a published list (docs/PLATFORM_FACTS.md); Tamil pending native validation.

export class NumberWordsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NumberWordsError';
  }
}

export type WordsLang = 'hi' | 'ta' | 'en';
export const MAX_WORDS = 99_999;

function checkPaise(paise: number): void {
  if (typeof paise !== 'number' || !Number.isSafeInteger(paise) || paise < 0) throw new NumberWordsError(`amount must be whole, non-negative paise (got ${paise})`);
}

/** Indian digit grouping: 1,00,000. */
function groupIndian(n: number): string {
  const s = String(n);
  if (s.length <= 3) return s;
  const last3 = s.slice(-3);
  const rest = s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${rest},${last3}`;
}

/** "570", "1,800", "450.50" (paise shown only when non-zero). */
export function formatAmountDigits(paise: number): string {
  checkPaise(paise);
  const rupees = Math.floor(paise / 100);
  const p = paise % 100;
  return p === 0 ? groupIndian(rupees) : `${groupIndian(rupees)}.${String(p).padStart(2, '0')}`;
}

/** "₹570", "₹450.50", "₹1,00,000". */
export function formatRupees(paise: number): string {
  return `₹${formatAmountDigits(paise)}`;
}

// ---------------- Hindi ----------------
// prettier-ignore
export const HI_0_99 = [
  'शून्य', 'एक', 'दो', 'तीन', 'चार', 'पाँच', 'छह', 'सात', 'आठ', 'नौ',
  'दस', 'ग्यारह', 'बारह', 'तेरह', 'चौदह', 'पंद्रह', 'सोलह', 'सत्रह', 'अठारह', 'उन्नीस',
  'बीस', 'इक्कीस', 'बाईस', 'तेईस', 'चौबीस', 'पच्चीस', 'छब्बीस', 'सत्ताईस', 'अट्ठाईस', 'उन्तीस',
  'तीस', 'इकतीस', 'बत्तीस', 'तैंतीस', 'चौंतीस', 'पैंतीस', 'छत्तीस', 'सैंतीस', 'अड़तीस', 'उनतालीस',
  'चालीस', 'इकतालीस', 'बयालीस', 'तैंतालीस', 'चवालीस', 'पैंतालीस', 'छियालीस', 'सैंतालीस', 'अड़तालीस', 'उनचास',
  'पचास', 'इक्यावन', 'बावन', 'तिरपन', 'चौवन', 'पचपन', 'छप्पन', 'सत्तावन', 'अट्ठावन', 'उनसठ',
  'साठ', 'इकसठ', 'बासठ', 'तिरसठ', 'चौंसठ', 'पैंसठ', 'छियासठ', 'सड़सठ', 'अड़सठ', 'उनहत्तर',
  'सत्तर', 'इकहत्तर', 'बहत्तर', 'तिहत्तर', 'चौहत्तर', 'पचहत्तर', 'छिहत्तर', 'सतहत्तर', 'अठहत्तर', 'उन्यासी',
  'अस्सी', 'इक्यासी', 'बयासी', 'तिरासी', 'चौरासी', 'पचासी', 'छियासी', 'सत्तासी', 'अट्ठासी', 'नवासी',
  'नब्बे', 'इक्यानवे', 'बानवे', 'तिरानवे', 'चौरानवे', 'पंचानवे', 'छियानवे', 'सत्तानवे', 'अट्ठानवे', 'निन्यानवे',
] as const;

function hiWords(n: number): string {
  const parts: string[] = [];
  const thousands = Math.floor(n / 1000);
  const hundreds = Math.floor((n % 1000) / 100);
  const rest = n % 100;
  if (thousands > 0) parts.push(`${HI_0_99[thousands]} हज़ार`);
  if (hundreds > 0) parts.push(`${HI_0_99[hundreds]} सौ`);
  if (rest > 0) parts.push(HI_0_99[rest]!);
  return parts.join(' ');
}

// ---------------- Tamil (pending native validation) ----------------
// prettier-ignore
export const TA_0_19 = [
  'பூஜ்ஜியம்', 'ஒன்று', 'இரண்டு', 'மூன்று', 'நான்கு', 'ஐந்து', 'ஆறு', 'ஏழு', 'எட்டு', 'ஒன்பது',
  'பத்து', 'பதினொன்று', 'பன்னிரண்டு', 'பதிமூன்று', 'பதினான்கு', 'பதினைந்து', 'பதினாறு', 'பதினேழு', 'பதினெட்டு', 'பத்தொன்பது',
] as const;
// Round tens, and their combining forms when units follow.
export const TA_TENS = ['', '', 'இருபது', 'முப்பது', 'நாற்பது', 'ஐம்பது', 'அறுபது', 'எழுபது', 'எண்பது', 'தொண்ணூறு'] as const;
export const TA_TENS_JOIN = ['', '', 'இருபத்து', 'முப்பத்து', 'நாற்பத்து', 'ஐம்பத்து', 'அறுபத்து', 'எழுபத்து', 'எண்பத்து', 'தொண்ணூற்று'] as const;
// Hundreds, and their sandhi forms when more follows.
export const TA_HUNDREDS = ['', 'நூறு', 'இருநூறு', 'முந்நூறு', 'நானூறு', 'ஐநூறு', 'அறுநூறு', 'எழுநூறு', 'எண்ணூறு', 'தொள்ளாயிரம்'] as const;
export const TA_HUNDREDS_JOIN = ['', 'நூற்று', 'இருநூற்று', 'முந்நூற்று', 'நானூற்று', 'ஐநூற்று', 'அறுநூற்று', 'எழுநூற்று', 'எண்ணூற்று', 'தொள்ளாயிரத்து'] as const;
// "n thousand" for n = 1..19, and the round tens.
// prettier-ignore
export const TA_THOUSAND_UNITS = [
  '', 'ஆயிரம்', 'இரண்டாயிரம்', 'மூவாயிரம்', 'நான்காயிரம்', 'ஐந்தாயிரம்', 'ஆறாயிரம்', 'ஏழாயிரம்', 'எட்டாயிரம்', 'ஒன்பதாயிரம்',
  'பத்தாயிரம்', 'பதினோராயிரம்', 'பன்னிரண்டாயிரம்', 'பதின்மூன்றாயிரம்', 'பதினான்காயிரம்', 'பதினைந்தாயிரம்', 'பதினாறாயிரம்', 'பதினேழாயிரம்', 'பதினெட்டாயிரம்', 'பத்தொன்பதாயிரம்',
] as const;
export const TA_THOUSAND_TENS = ['', '', 'இருபதாயிரம்', 'முப்பதாயிரம்', 'நாற்பதாயிரம்', 'ஐம்பதாயிரம்', 'அறுபதாயிரம்', 'எழுபதாயிரம்', 'எண்பதாயிரம்', 'தொண்ணூறாயிரம்'] as const;

function ta0to99(n: number): string {
  if (n < 20) return TA_0_19[n]!;
  const t = Math.floor(n / 10);
  const u = n % 10;
  return u === 0 ? TA_TENS[t]! : `${TA_TENS_JOIN[t]} ${TA_0_19[u]}`;
}

function taThousands(t: number): string {
  if (t < 20) return TA_THOUSAND_UNITS[t]!;
  const tens = Math.floor(t / 10);
  const u = t % 10;
  return u === 0 ? TA_THOUSAND_TENS[tens]! : `${TA_TENS_JOIN[tens]} ${TA_THOUSAND_UNITS[u]}`;
}

/** "...ஆயிரம்" becomes "...ஆயிரத்து" when more follows. */
const taJoin = (w: string): string => w.replace(/ம்$/u, 'த்து');

function taWords(n: number): string {
  if (n === 0) return TA_0_19[0];
  const thousands = Math.floor(n / 1000);
  const hundreds = Math.floor((n % 1000) / 100);
  const rest = n % 100;
  const parts: string[] = [];
  if (thousands > 0) {
    const w = taThousands(thousands);
    parts.push(hundreds > 0 || rest > 0 ? taJoin(w) : w);
  }
  if (hundreds > 0) parts.push(rest > 0 ? TA_HUNDREDS_JOIN[hundreds]! : TA_HUNDREDS[hundreds]!);
  if (rest > 0) parts.push(ta0to99(rest));
  return parts.join(' ');
}

// ---------------- English ----------------
// prettier-ignore
export const EN_0_19 = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'] as const;
export const EN_TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'] as const;

function en0to99(n: number): string {
  if (n < 20) return EN_0_19[n]!;
  const u = n % 10;
  return u === 0 ? EN_TENS[Math.floor(n / 10)]! : `${EN_TENS[Math.floor(n / 10)]}-${EN_0_19[u]}`;
}

function enWords(n: number): string {
  if (n === 0) return 'zero';
  const thousands = Math.floor(n / 1000);
  const hundreds = Math.floor((n % 1000) / 100);
  const rest = n % 100;
  const parts: string[] = [];
  if (thousands > 0) parts.push(`${en0to99(thousands)} thousand`);
  if (hundreds > 0) parts.push(`${EN_0_19[hundreds]} hundred`);
  if (rest > 0) parts.push(en0to99(rest));
  return parts.join(' ');
}

/** Integer rupees 0..99,999 as words. Deterministic; throws NumberWordsError outside the range. */
export function rupeesToWords(rupees: number, lang: WordsLang): string {
  if (typeof rupees !== 'number' || !Number.isInteger(rupees) || rupees < 0 || rupees > MAX_WORDS) {
    throw new NumberWordsError(`rupeesToWords covers whole rupees 0..${MAX_WORDS} (got ${rupees})`);
  }
  if (lang === 'hi') return rupees === 0 ? HI_0_99[0] : hiWords(rupees);
  if (lang === 'ta') return taWords(rupees);
  return enWords(rupees);
}

/** Small counts (quantities) as words, same tables. */
export function countToWords(n: number, lang: WordsLang): string {
  return rupeesToWords(n, lang);
}
