import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { budgetOptions, MAX_OPTION_ITEMS } from './budget.ts';
import type { Item } from './state.ts';

function item(id: string, price: number, qty = 1, state: Item['state'] = 'SENT'): Item {
  return {
    item_id: id, version: 1, key: id, label: id, qty, unit_price_paise: price, price_source: 'rate_card',
    urgency: 'unspecified', urgency_source: null, urgency_source_phrase: null, item_origin: 'mechanic_manual',
    source_phrase: null, corrected_transcript: null, original_transcript: null, state, approval: null,
  } as Item;
}

describe('budgetOptions (rule 6, GL-15)', () => {
  it('GL-15: sorts by total descending, then by size ascending', () => {
    const r = budgetOptions([item('a', 100), item('b', 200), item('c', 300)], 300);
    if (r.kind !== 'options') throw new Error('options');
    expect(r.options.map((o) => [o.item_ids.join(''), o.total_paise])).toEqual([['c', 300], ['ab', 300], ['b', 200], ['a', 100]]);
  });
  it('GL-15: uses qty x unit price and only SENT items', () => {
    const r = budgetOptions([item('a', 100, 3), item('b', 50, 1, 'APPROVED')], 1000);
    if (r.kind !== 'options') throw new Error('options');
    expect(r.options).toEqual([{ item_ids: ['a'], keys: ['a'], total_paise: 300, size: 1 }]);
  });
  it('GL-15: more than 4 SENT items asks the customer to narrow first', () => {
    const many = [1, 2, 3, 4, 5].map((n) => item(`i${n}`, n * 100));
    expect(budgetOptions(many, 100000)).toEqual({ kind: 'narrow_first', sent_count: 5, max: MAX_OPTION_ITEMS });
  });
  it('GL-15: a zero budget yields no options; a negative or fractional budget is refused', () => {
    expect(budgetOptions([item('a', 100)], 0)).toEqual({ kind: 'options', options: [] });
    expect(() => budgetOptions([item('a', 100)], -1)).toThrow();
    expect(() => budgetOptions([item('a', 100)], 1.5)).toThrow();
  });
  it('GL-15 property: options are exactly the non-empty subsets within budget, totals equal item sums', () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 0, max: 200000 }), { minLength: 0, maxLength: 4 }), fc.integer({ min: 0, max: 500000 }), (prices, budget) => {
        const items = prices.map((p, i) => item(`i${i}`, p));
        const r = budgetOptions(items, budget);
        if (r.kind !== 'options') return false;
        const expected: string[] = [];
        for (let mask = 1; mask < 1 << items.length; mask += 1) {
          const chosen = items.filter((_, i) => mask & (1 << i));
          const total = chosen.reduce((s, x) => s + x.unit_price_paise, 0);
          if (total <= budget) expected.push(`${chosen.map((c) => c.item_id).join(',')}=${total}`);
        }
        const got = r.options.map((o) => `${o.item_ids.join(',')}=${o.total_paise}`);
        expect([...got].sort()).toEqual([...expected].sort());
        for (let i = 1; i < r.options.length; i += 1) {
          const a = r.options[i - 1]!;
          const b = r.options[i]!;
          expect(a.total_paise > b.total_paise || (a.total_paise === b.total_paise && a.size <= b.size)).toBe(true);
        }
        return true;
      }),
      { numRuns: 300, seed: 20261128 },
    );
  });
});
