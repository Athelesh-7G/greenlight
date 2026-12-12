import { describe, expect, it } from 'vitest';
import { HINDI_DEVIATIONS, HINDI_SOURCE_1_99 } from './hindi-numbers-source.ts';
import { formatAmountDigits, formatRupees, NumberWordsError, rupeesToWords } from './numbers.ts';

// PLAN 9.4 table (Hindi validated against the web source and reviewed by a native Hindi speaker; Tamil reviewed by a native Tamil speaker, the maintainer).
const TABLE: Array<[number, string, string]> = [
  [120, 'एक सौ बीस', 'நூற்று இருபது'],
  [250, 'दो सौ पचास', 'இருநூற்று ஐம்பது'],
  [450, 'चार सौ पचास', 'நானூற்று ஐம்பது'],
  [480, 'चार सौ अस्सी', 'நானூற்று எண்பது'],
  [570, 'पाँच सौ सत्तर', 'ஐநூற்று எழுபது'],
  [600, 'छह सौ', 'அறுநூறு'],
  [700, 'सात सौ', 'எழுநூறு'],
  [820, 'आठ सौ बीस', 'எண்ணூற்று இருபது'],
];

describe('formatRupees (GL-9 display amounts)', () => {
  it('shows whole rupees without paise', () => {
    expect(formatRupees(57000)).toBe('₹570');
    expect(formatRupees(0)).toBe('₹0');
    expect(formatRupees(100)).toBe('₹1');
  });
  it('shows paise only when non-zero', () => {
    expect(formatRupees(45050)).toBe('₹450.50');
    expect(formatRupees(45005)).toBe('₹450.05');
  });
  it('groups digits the Indian way', () => {
    expect(formatRupees(180000)).toBe('₹1,800');
    expect(formatRupees(9999999)).toBe('₹99,999.99');
    expect(formatRupees(10000000)).toBe('₹1,00,000');
    expect(formatRupees(1234567800)).toBe('₹1,23,45,678');
    expect(formatAmountDigits(57000)).toBe('570');
  });
  it('rejects non-integer, negative and NaN paise', () => {
    expect(() => formatRupees(450.5)).toThrow();
    expect(() => formatRupees(-1)).toThrow();
    expect(() => formatRupees(Number.NaN)).toThrow();
  });
});

describe('rupeesToWords Hindi', () => {
  it.each(TABLE)('PLAN 9.4 row %i -> %s', (n, hi) => {
    expect(rupeesToWords(n, 'hi')).toBe(hi);
  });

  it('1..99 match the fetched web source, except the four documented deviations', () => {
    for (let n = 1; n <= 99; n += 1) {
      const deviation = HINDI_DEVIATIONS[n];
      expect(rupeesToWords(n, 'hi'), `n=${n}`).toBe(deviation ? deviation.ours : HINDI_SOURCE_1_99[n]);
    }
    expect(Object.keys(HINDI_DEVIATIONS).map(Number).sort((a, b) => a - b)).toEqual([5, 38, 49, 75]);
  });

  it('composes hundreds and thousands', () => {
    expect(rupeesToWords(100, 'hi')).toBe('एक सौ');
    expect(rupeesToWords(1000, 'hi')).toBe('एक हज़ार');
    expect(rupeesToWords(1800, 'hi')).toBe('एक हज़ार आठ सौ');
    expect(rupeesToWords(25050, 'hi')).toBe('पच्चीस हज़ार पचास');
    expect(rupeesToWords(99999, 'hi')).toBe('निन्यानवे हज़ार नौ सौ निन्यानवे');
  });
});

describe('rupeesToWords Tamil (reviewed by a native Tamil speaker)', () => {
  it.each(TABLE)('PLAN 9.4 row %i -> %s / %s', (n, _hi, ta) => {
    expect(rupeesToWords(n, 'ta')).toBe(ta);
  });

  it('uses the sandhi (combining) forms of every hundred and of thousands', () => {
    expect(rupeesToWords(101, 'ta')).toBe('நூற்று ஒன்று');
    expect(rupeesToWords(310, 'ta')).toBe('முந்நூற்று பத்து');
    expect(rupeesToWords(650, 'ta')).toBe('அறுநூற்று ஐம்பது');
    expect(rupeesToWords(905, 'ta')).toBe('தொள்ளாயிரத்து ஐந்து');
    expect(rupeesToWords(900, 'ta')).toBe('தொள்ளாயிரம்');
    expect(rupeesToWords(1000, 'ta')).toBe('ஆயிரம்');
    expect(rupeesToWords(1800, 'ta')).toBe('ஆயிரத்து எண்ணூறு');
    expect(rupeesToWords(2500, 'ta')).toBe('இரண்டாயிரத்து ஐநூறு');
    expect(rupeesToWords(25000, 'ta')).toBe('இருபத்து ஐந்தாயிரம்');
    expect(rupeesToWords(99999, 'ta')).toBe('தொண்ணூற்று ஒன்பதாயிரத்து தொள்ளாயிரத்து தொண்ணூற்று ஒன்பது');
  });
});

describe('rupeesToWords English', () => {
  it('spells amounts', () => {
    expect(rupeesToWords(570, 'en')).toBe('five hundred seventy');
    expect(rupeesToWords(1800, 'en')).toBe('one thousand eight hundred');
    expect(rupeesToWords(21, 'en')).toBe('twenty-one');
  });
});

describe('rupeesToWords domain and determinism', () => {
  it('covers 0..99,999 and rejects everything else with a typed error', () => {
    expect(rupeesToWords(0, 'hi')).toBe('शून्य');
    for (const bad of [-1, 100000, 1.5, Number.NaN]) {
      expect(() => rupeesToWords(bad, 'hi')).toThrow(NumberWordsError);
    }
  });

  it('round-trip: every amount 0..99,999 has distinct words per language (the words decode to one number)', () => {
    for (const lang of ['hi', 'ta', 'en'] as const) {
      const seen = new Map<string, number>();
      for (let n = 0; n <= 99999; n += 1) {
        const w = rupeesToWords(n, lang);
        expect(seen.has(w), `${lang}: "${w}" for ${n} and ${seen.get(w)}`).toBe(false);
        seen.set(w, n);
      }
    }
  });

  it('never contains digits or doubled spaces', () => {
    for (let n = 0; n <= 99999; n += 97) {
      for (const lang of ['hi', 'ta', 'en'] as const) {
        const w = rupeesToWords(n, lang);
        expect(w).not.toMatch(/[0-9]|\s\s|^\s|\s$/);
      }
    }
  });
});
