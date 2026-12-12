// Native Hindi review of the item names (lane notes alias-review.md, applied in DEC-373): side_stand_spring's
// Hindi LABEL is the full "साइड स्टैंड स्प्रिंग" ("स्टैंड स्प्रिंग" and "साइड स्टैंड" stay aliases only);
// wheel_bearing keeps "व्हील बेयरिंग" as its label and "छर्रे" is an alias only, never a label in any card.
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadRateCardFile } from '../ledger/rate-card-file.ts';
import { parseCustomerIntent } from './intent.ts';

const garage = loadRateCardFile(path.resolve('config/rate-card.json'));
const ro = loadRateCardFile(path.resolve('config/domains/ro/rate-card.json'));
const item = (k: string) => garage.items.find((i) => i.key === k)!;
const cust = (t: string) => {
  const i = parseCustomerIntent(t, garage);
  return i.kind === 'selection' ? [...i.keys, ...i.deferred_keys] : [];
};

describe('DEC-373 Hindi review: labels and aliases (FR-C2, GL-9)', () => {
  it('side_stand_spring: label "साइड स्टैंड स्प्रिंग"; the two short forms are aliases only', () => {
    expect(item('side_stand_spring').labels.hi).toBe('साइड स्टैंड स्प्रिंग');
    expect(item('side_stand_spring').aliases_hi).toEqual(expect.arrayContaining(['स्टैंड स्प्रिंग', 'साइड स्टैंड']));
  });
  it('wheel_bearing: label "व्हील बेयरिंग"; "छर्रे" is an alias', () => {
    expect(item('wheel_bearing').labels.hi).toBe('व्हील बेयरिंग');
    expect(item('wheel_bearing').aliases_hi).toContain('छर्रे');
  });
  it.each([
    ['साइड स्टैंड स्प्रिंग बदल दो', 'side_stand_spring'],
    ['स्टैंड स्प्रिंग बदल दो', 'side_stand_spring'],
    ['साइड स्टैंड ठीक कर दो', 'side_stand_spring'],
    ['व्हील बेयरिंग बदल दो', 'wheel_bearing'],
    ['छर्रे बदल दो', 'wheel_bearing'],
  ])('customer "%s" selects %s', (t, k) => {
    expect(cust(t)).toEqual([k]);
  });
  it('no Hindi label in the garage or the RO card is "छर्रे"', () => {
    for (const c of [garage, ro]) for (const i of c.items) expect(i.labels.hi, i.key).not.toBe('छर्रे');
  });
});
