import { describe, expect, it } from 'vitest';
import rateCardJson from '../../config/rate-card.json' with { type: 'json' };
import { labelFor, parseRateCard, RateCardError, rateItem } from './rate-card.ts';

describe('rate card (rule 8)', () => {
  const card = parseRateCard(rateCardJson);
  it('loads the seed prices and labels, marked illustrative', () => {
    expect(card.label).toBe('illustrative prices');
    expect(rateItem(card, 'brake_pad_set')?.unit_price_paise).toBe(45000);
    expect(rateItem(card, 'chain_set')?.unit_price_paise).toBe(12000);
    expect(rateItem(card, 'horn')?.unit_price_paise).toBe(25000);
    expect(labelFor(card, 'brake_pad_set', 'hi')).toBe('ब्रेक पैड सेट');
    expect(labelFor(card, 'chain_set', 'ta')).toBe('செயின் செட்');
    expect(labelFor(card, 'horn', 'hi')).toBe('हॉर्न');
    expect(card.items.length).toBeGreaterThanOrEqual(9);
  });
  it('rejects fractional prices, duplicate keys and aliases shared by two items', () => {
    const bad = (patch: (c: typeof rateCardJson) => unknown) => () => parseRateCard(patch(structuredClone(rateCardJson)));
    expect(bad((c) => ({ ...c, items: [{ ...c.items[0], unit_price_paise: 450.5 }] }))).toThrow(RateCardError);
    expect(bad((c) => ({ ...c, items: [c.items[0], c.items[0]] }))).toThrow(/duplicate key/);
    expect(bad((c) => ({ ...c, items: [c.items[0], { ...c.items[1], aliases: ['BRAKE  pad'] }] }))).toThrow(/alias/);
    expect(bad((c) => ({ ...c, label: 'market prices' }))).toThrow(RateCardError);
  });
});
