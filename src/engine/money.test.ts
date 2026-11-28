import { describe, expect, it } from 'vitest';
import { assertPaise, assertQty, lineTotal, MoneyError, QuantityError, sumPaise } from './money.ts';

describe('money is integer paise (GL-6)', () => {
  it('accepts non-negative safe integers', () => {
    expect(assertPaise(0)).toBe(0);
    expect(assertPaise(45000)).toBe(45000);
  });
  it.each([
    [450.5, 'NOT_INTEGER'],
    [-1, 'NEGATIVE'],
    [Number.NaN, 'NOT_A_NUMBER'],
    [Number.POSITIVE_INFINITY, 'NOT_A_NUMBER'],
    ['450', 'NOT_A_NUMBER'],
    [2 ** 53, 'UNSAFE_INTEGER'],
  ])('rejects %s with %s', (value, code) => {
    expect(() => assertPaise(value)).toThrow(MoneyError);
    try {
      assertPaise(value);
    } catch (e) {
      expect((e as MoneyError).code).toBe(code);
    }
  });
  it('quantities are integers from 1 to 999', () => {
    expect(assertQty(1)).toBe(1);
    for (const bad of [0, -1, 1.5, Number.NaN, 1000]) expect(() => assertQty(bad)).toThrow(QuantityError);
  });
  it('line totals and sums stay exact integers', () => {
    expect(lineTotal(3, 12000)).toBe(36000);
    expect(sumPaise([45000, 12000])).toBe(57000);
    expect(() => sumPaise([Number.MAX_SAFE_INTEGER, 1])).toThrow(MoneyError);
  });
});
