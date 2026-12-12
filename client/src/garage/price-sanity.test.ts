import { describe, expect, it } from 'vitest';
import { priceSanity } from './price-sanity.ts';

// GL-6 is unchanged: this only reads two integer paise values (the item's price and the case's rate-card price).
describe('price-sanity note (DEC-350): exact 3x boundaries in integer paise', () => {
  const card = 45_000; // brake pad set, ₹450
  it.each([
    ['equal', 45_000, false],
    ['2.99x (just below 3x)', 134_550, false],
    ['3x - 1 paisa', 134_999, false],
    ['exactly 3x', 135_000, true],
    ['10x (₹4,500 typo)', 450_000, true],
    ['just above 1/3', 15_001, false],
    ['exactly 1/3', 15_000, true],
    ['below 1/3', 14_999, true],
    ['zero', 0, true],
  ] as const)('%s', (_name, price, note) => {
    const r = priceSanity(price, card);
    expect(r !== null).toBe(note);
    if (r) expect(r).toEqual({ card_paise: card, set_paise: price });
  });

  it('a card price not divisible by 3 uses exact integer arithmetic (price*3 <= card)', () => {
    // card 10_000: one third is 3_333.33; 3_333*3 = 9_999 <= 10_000 (note), 3_334*3 = 10_002 (no note)
    expect(priceSanity(3_333, 10_000)).not.toBeNull();
    expect(priceSanity(3_334, 10_000)).toBeNull();
  });

  it('no card price (custom item), a zero card price, or a bad value: no note', () => {
    expect(priceSanity(450_000, null)).toBeNull();
    expect(priceSanity(450_000, undefined)).toBeNull();
    expect(priceSanity(450_000, 0)).toBeNull();
    expect(priceSanity(1.5, 45_000)).toBeNull();
  });

  it('an RO card price (ro_membrane ₹1,800) follows the same rule', () => {
    expect(priceSanity(180_000, 180_000)).toBeNull();
    expect(priceSanity(1_800_000, 180_000)).not.toBeNull();
    expect(priceSanity(18_000, 180_000)).not.toBeNull();
  });
});
