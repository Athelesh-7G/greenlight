// Reading numbers back out of text (the inverse of src/render/numbers.ts), for the budget parser and the
// translation number guard (DEC-56c). Digits (Latin and Devanagari) and Hindi, Tamil and English number words.
// Bare small words (< 10) such as "दो" (also the verb "give") or "एक" (also the article "a") count only next to a
// money or count word, or when a multiplier follows; this avoids rejecting ordinary sentences.
import { EN_0_19, EN_TENS, HI_0_99, TA_0_19, TA_HUNDREDS, TA_HUNDREDS_JOIN, TA_TENS, TA_TENS_JOIN, TA_THOUSAND_TENS, TA_THOUSAND_UNITS } from '../render/numbers.ts';

type Kind = 'unit' | 'hundred' | 'thousand' | 'lakh' | 'thousand_value';
interface Word {
  readonly value: number;
  readonly kind: Kind;
}

const WORDS = new Map<string, Word>();
const add = (w: string, value: number, kind: Kind = 'unit') => {
  if (w && !WORDS.has(w)) WORDS.set(w, { value, kind });
};
HI_0_99.forEach((w, i) => add(w, i));
for (const [w, v] of [['पांच', 5], ['छः', 6], ['छे', 6], ['उनतीस', 29], ['अड़तीस', 38], ['अढ़तीस', 38], ['उनचास', 49], ['पचहतर', 75], ['निन्यानबे', 99], ['नब्बे', 90]] as const) add(w, v);
add('सौ', 100, 'hundred');
add('हज़ार', 1000, 'thousand');
add('हजार', 1000, 'thousand');
add('लाख', 100000, 'lakh');
EN_0_19.forEach((w, i) => add(w, i));
EN_TENS.forEach((w, i) => i >= 2 && add(w, i * 10));
add('hundred', 100, 'hundred');
add('thousand', 1000, 'thousand');
add('lakh', 100000, 'lakh');
TA_0_19.forEach((w, i) => add(w, i));
add('ஒரு', 1);
TA_TENS.forEach((w, i) => i >= 2 && add(w, i * 10));
TA_TENS_JOIN.forEach((w, i) => i >= 2 && add(w, i * 10));
TA_HUNDREDS.forEach((w, i) => i >= 1 && add(w, i * 100));
TA_HUNDREDS_JOIN.forEach((w, i) => i >= 1 && add(w, i * 100));
const taJoin = (w: string) => w.replace(/ம்$/u, 'த்து');
TA_THOUSAND_UNITS.forEach((w, i) => {
  if (i >= 1) {
    add(w, i * 1000, 'thousand_value');
    add(taJoin(w), i * 1000, 'thousand_value');
  }
});
TA_THOUSAND_TENS.forEach((w, i) => {
  if (i >= 2) {
    add(w, i * 10000, 'thousand_value');
    add(taJoin(w), i * 10000, 'thousand_value');
  }
});

// Lane T (DEC-361): Telugu number words, so the translation number guard also sees amounts a Telugu translation
// writes in words. DRAFT list (not reviewed by a native Telugu speaker); joined forms (రెండువందలు) are not split.
const TE_0_19 = ['సున్నా', 'ఒకటి', 'రెండు', 'మూడు', 'నాలుగు', 'ఐదు', 'ఆరు', 'ఏడు', 'ఎనిమిది', 'తొమ్మిది', 'పది', 'పదకొండు', 'పన్నెండు', 'పదమూడు', 'పద్నాలుగు', 'పదిహేను', 'పదహారు', 'పదిహేడు', 'పద్దెనిమిది', 'పందొమ్మిది'];
const TE_TENS = ['', '', 'ఇరవై', 'ముప్పై', 'నలభై', 'యాభై', 'అరవై', 'డెబ్బై', 'ఎనభై', 'తొంభై'];
TE_0_19.forEach((w, i) => add(w, i));
add('ఒక', 1);
TE_TENS.forEach((w, i) => i >= 2 && add(w, i * 10));
for (const w of ['వంద', 'వందల', 'వందలు', 'నూరు', 'నూట']) add(w, 100, 'hundred');
for (const w of ['వెయ్యి', 'వేల', 'వేలు']) add(w, 1000, 'thousand');
for (const w of ['లక్ష', 'లక్షల', 'లక్షలు']) add(w, 100000, 'lakh');

/** Words that make a small bare number word count as a number. */
const CONTEXT = new Set(['రూపాయలు', 'రూపాయి', 'రూపాయల', 'రూ', 'रुपये', 'रुपया', 'रुपए', 'रु', 'rupees', 'rupee', 'rs', 'ரூபாய்', 'ரூ', 'पैसे', 'paise', 'नग', 'pcs', 'pieces', 'piece', 'எண்ணிக்கை', 'बार', 'times']);

const DEV_DIGITS = '०१२३४५६७८९';
// Lane T (DEC-361): Telugu digits U+0C66..U+0C6F read like Devanagari and Latin digits.
const TE_DIGITS = '౦౧౨౩౪౫౬౭౮౯';
const toLatinDigits = (s: string) => s.replace(/[०-९]/g, (d) => String(DEV_DIGITS.indexOf(d))).replace(/[౦-౯]/g, (d) => String(TE_DIGITS.indexOf(d)));

interface Token {
  readonly text: string;
  readonly start: number;
}

function tokens(text: string): Token[] {
  const out: Token[] = [];
  const re = /₹|[0-9०-९౦-౯][0-9०-९౦-౯,]*(?:\.[0-9]+)?|[\p{L}\p{M}]+/gu;
  for (const m of text.normalize('NFC').matchAll(re)) out.push({ text: m[0], start: m.index });
  return out;
}

export interface FoundNumber {
  readonly value: number;
  readonly start: number;
}

/** All numbers in a text, in order. */
export function findNumbers(text: string): FoundNumber[] {
  const toks = tokens(text);
  const found: FoundNumber[] = [];
  let i = 0;
  while (i < toks.length) {
    const t = toks[i]!;
    const raw = toLatinDigits(t.text);
    if (/^[0-9]/.test(raw)) {
      let value = Number(raw.replace(/,/g, ''));
      // "7 सौ", "2 हज़ार"
      const next = WORDS.get(toks[i + 1]?.text.toLowerCase() ?? '');
      if (next && (next.kind === 'hundred' || next.kind === 'thousand' || next.kind === 'lakh')) {
        value *= next.value;
        i += 1;
      }
      if (Number.isFinite(value)) found.push({ value: Math.round(value), start: t.start });
      i += 1;
      continue;
    }
    // A run of number words.
    let j = i;
    let total = 0;
    let current = 0;
    let words = 0;
    let multiplier = false;
    while (j < toks.length) {
      const w = WORDS.get(toks[j]!.text.toLowerCase());
      if (!w) break;
      words += 1;
      if (w.kind === 'unit') current += w.value;
      else if (w.kind === 'hundred') {
        current = (current || 1) * 100;
        multiplier = true;
      } else if (w.kind === 'thousand' || w.kind === 'lakh') {
        total += (current || 1) * w.value;
        current = 0;
        multiplier = true;
      } else {
        // Tamil "...ஆயிரம்" forms carry their own value; a preceding small part adds (இருபத்து ஐந்தாயிரம் = 25000).
        total += current > 0 && current < 100 ? (current + w.value / 1000) * 1000 : w.value + current;
        current = 0;
        multiplier = true;
      }
      j += 1;
    }
    if (words === 0) {
      i += 1;
      continue;
    }
    const value = total + current;
    const after = toks[j]?.text.toLowerCase() ?? '';
    const before = toks[i - 1]?.text.toLowerCase() ?? '';
    const bareSmall = words === 1 && !multiplier && value < 10;
    if (!bareSmall || CONTEXT.has(after) || before === '₹' || CONTEXT.has(before)) found.push({ value, start: t.start });
    i = j;
  }
  return found;
}

export function numbersIn(text: string): Set<number> {
  return new Set(findNumbers(text).map((n) => n.value));
}

/** The amount a customer states: the first number that sits next to a money word, ₹ or a budget word. */
export function parseAmountRupees(text: string): number | null {
  const found = findNumbers(text);
  if (found.length === 0) return null;
  return found[0]!.value;
}
