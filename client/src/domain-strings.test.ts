// DEC-236: the RO domain's words. Flag off: the home is unchanged (no entry cards). Flag on: two Live entries of
// equal weight, garage first. RO cases swap the technician (Murugan), the title and the receipt noun; garage strings
// are untouched.
import { describe, expect, it } from 'vitest';
import { entryCards, heroCtas, type LiveState } from './Home.tsx';
import { pair, pairFor } from './customer/strings.ts';
import { DOMAIN_FORM, feedChip, forDomain, G } from './garage/strings.ts';
import { receiptWording, RECEIPT_TEXT } from '../../src/render/receipt.ts';
import { FIXED_TEMPLATES, fixedTemplatesFor } from '../../src/render/templates.ts';

const live = (domainRo?: boolean): LiveState => ({ kind: 'known', liveAvailable: true, mode: 'live', sampleEnabled: false, liveDemoUrl: null, ...(domainRo ? { domainRo } : {}) });

describe('DEC-236 home entries', () => {
  it('flag off: no entry cards, the hero actions are as before', () => {
    expect(entryCards(live())).toBeNull();
    expect(heroCtas(live()).map((c) => c.label)).toEqual(['Open the Live garage']);
    expect(entryCards({ kind: 'known', liveAvailable: false, mode: 'sample', sampleEnabled: true, liveDemoUrl: null, domainRo: true })).toBeNull();
  });
  it('flag on (Live): garage first, then the RO service, both links into the Live workspace', () => {
    expect(entryCards(live(true))!.map((e) => [e.title, e.href])).toEqual([
      ['Open the Live garage', '/garage'],
      ['Open the Live RO service', '/garage?domain=ro'],
    ]);
  });
});

describe('DEC-236 per-domain words', () => {
  it('customer: garage strings unchanged; RO swaps title, technician and the garage', () => {
    expect(pairFor('title', 'garage')).toEqual(pair('title'));
    expect(pairFor('title', 'ro').en).toBe('Your water purifier service');
    expect(pairFor('fromSelvam', 'ro')).toEqual({ hi: 'मुरुगन के बताए काम', en: 'Work Murugan found' });
    expect(pairFor('invalidLink', 'ro').en).toMatch(/service centre/);
  });
  it('DEC-379 case history: every chip server/views.ts writes; RO says "Murugan said", the garage is byte-identical', () => {
    const CHIPS = ['Selvam said', 'You added', 'From rate card', 'Your price', 'Voice', 'Typed', 'Machine-translated', 'Customer asked', 'Customer confirmed', 'Customer tapped', 'Heard (evidence only)', 'System', 'You', 'Customer'];
    for (const c of CHIPS) expect(feedChip(c, 'garage')).toBe(c);
    expect(feedChip('Selvam said', 'ro')).toBe('Murugan said');
    for (const c of CHIPS.slice(1)) expect(feedChip(c, 'ro')).toBe(c);
  });
  it('garage workspace: RO swaps the technician in Tamil (both forms) and English; garage keeps Selvam', () => {
    expect(forDomain(G.useClip, 'garage')).toBe(G.useClip);
    expect(forDomain(G.useClip, 'ro')).toEqual({ ta: 'முருகனின் குரல் குறிப்பை அனுப்பு', en: "Send Murugan's voice note" });
    expect(forDomain(G.saidTranscript, 'ro').ta).toBe('முருகன் சொன்னது (எழுத்து வடிவம்)');
    expect(forDomain(G.searchCard, 'ro').en).toBe('Search: membrane, filter, மெம்பரேன்…');
    expect(DOMAIN_FORM.ro).toMatchObject({ customer: 'Priya', customerTa: 'ப்ரியா' });
    expect(DOMAIN_FORM.garage).toMatchObject({ customer: 'Deepak', subjectDefault: 'Demo bike' });
  });
  it('receipt noun and fixed templates by case-ID prefix', () => {
    expect(receiptWording('en', 'cabc')).toBe(RECEIPT_TEXT.en);
    expect(receiptWording('en', 'ro-abc').vehicle).toBe('Water purifier');
    expect(receiptWording('hi', 'ro-abc').total).toBe(RECEIPT_TEXT.hi.total);
    expect(fixedTemplatesFor('cabc')).toBe(FIXED_TEMPLATES);
    expect(fixedTemplatesFor('ro-abc').greeting.en).toBe('Murugan has checked your water purifier. Tap to listen.');
    expect(fixedTemplatesFor('ro-abc').stale).toEqual(FIXED_TEMPLATES.stale);
  });
});
