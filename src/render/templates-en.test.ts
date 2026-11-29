// B7 Task 2: every deterministic template has an exact English rendering from the template layer (computed, never a
// translation call): item names, amounts, totals, read-back, budget and status lines.
import { describe, expect, it } from 'vitest';
import { testRateCard } from '../engine/test-helpers.ts';
import { amount, budgetSet, confirmedNotice, FIXED_TEMPLATES, itemLine, readback } from './templates.ts';

const card = testRateCard();
describe('B7 English template renderings (computed)', () => {
  it('every fixed template has hi, ta and en, and the English is not a copy of the Hindi', () => {
    for (const [name, t] of Object.entries(FIXED_TEMPLATES)) {
      expect(t.en.trim(), name).not.toBe('');
      expect(t.en, name).not.toBe(t.hi);
      expect(/[ऀ-ॿ஀-௿]/.test(t.en), name).toBe(false);
    }
  });
  it('item line, amount, budget, read-back and confirmation are exact English with the ledger figures', () => {
    expect(amount('en', 57000)).toEqual({ display: '570 rupees', spoken: 'five hundred seventy rupees' });
    expect(itemLine('en', { key: 'brake_pad_set', qty: 1, unit_price_paise: 45000 }, card).display).toBe('Brake pad set (front), 450 rupees');
    expect(budgetSet('en', 70000).display).toBe('Your budget is 700 rupees.');
    const sel = { items: [{ key: 'brake_pad_set', qty: 1, unit_price_paise: 45000 }, { key: 'chain_set', qty: 1, unit_price_paise: 12000 }], total_paise: 57000 };
    expect(readback('en', sel, card).display).toBe('You selected: Brake pad set (front) 450 rupees and Chain set 120 rupees. Total 570 rupees. Tap the green button to confirm.');
    expect(confirmedNotice('en', 60000).display).toBe('You confirmed work worth 600 rupees.');
  });
});
