import { describe, expect, it } from 'vitest';
import { testRateCard } from '../engine/test-helpers.ts';
import {
  budgetSet,
  confirmedByCustomer,
  confirmedNotice,
  FIXED_TEMPLATES,
  fixedTemplate,
  itemLine,
  machineLabel,
  readback,
  reviewPrompt,
  staleNotice,
  urgentChip,
} from './templates.ts';

const card = testRateCard();
const A5 = {
  items: [
    { item_id: 'i1', version: 1, key: 'brake_pad_set', qty: 1, unit_price_paise: 45000 },
    { item_id: 'i2', version: 1, key: 'chain_set', qty: 1, unit_price_paise: 12000 },
  ],
  total_paise: 57000,
};

describe('read-back (GL-9: amounts only from ledger values via numbers.ts)', () => {
  it('A5 Hindi spoken read-back is exact', () => {
    expect(readback('hi', A5, card).spoken).toBe(
      'आपने ये काम चुने हैं: ब्रेक पैड सेट चार सौ पचास रुपये और चेन सेट एक सौ बीस रुपये। कुल पाँच सौ सत्तर रुपये। पक्का करने के लिए हरा बटन दबाइए।',
    );
  });
  it('A5 Hindi display twin uses digits', () => {
    expect(readback('hi', A5, card).display).toBe(
      'आपने ये काम चुने हैं: ब्रेक पैड सेट 450 रुपये और चेन सेट 120 रुपये। कुल 570 रुपये। पक्का करने के लिए हरा बटन दबाइए।',
    );
  });
  it('Tamil read-back (display and spoken) follows Appendix B', () => {
    const r = readback('ta', A5, card);
    expect(r.spoken).toBe(
      'நீங்கள் தேர்ந்தெடுத்த வேலைகள்: பிரேக் பேட் செட் நானூற்று ஐம்பது ரூபாய், செயின் செட் நூற்று இருபது ரூபாய். மொத்தம் ஐநூற்று எழுபது ரூபாய். உறுதி செய்ய பச்சை பொத்தானை அழுத்துங்கள்.',
    );
    expect(r.display).toBe(
      'நீங்கள் தேர்ந்தெடுத்த வேலைகள்: பிரேக் பேட் செட் 450 ரூபாய், செயின் செட் 120 ரூபாய். மொத்தம் 570 ரூபாய். உறுதி செய்ய பச்சை பொத்தானை அழுத்துங்கள்.',
    );
  });
  it('English read-back', () => {
    expect(readback('en', A5, card).display).toBe(
      'You selected: Brake pad set (front) 450 rupees and Chain set 120 rupees. Total 570 rupees. Tap the green button to confirm.',
    );
  });
  it('three items join with commas and a final "and"', () => {
    const three = { items: [...A5.items, { item_id: 'i3', version: 1, key: 'horn', qty: 1, unit_price_paise: 25000 }], total_paise: 82000 };
    expect(readback('hi', three, card).display).toBe(
      'आपने ये काम चुने हैं: ब्रेक पैड सेट 450 रुपये, चेन सेट 120 रुपये और हॉर्न 250 रुपये। कुल 820 रुपये। पक्का करने के लिए हरा बटन दबाइए।',
    );
  });
  it('the total comes from the line values, and a mismatched snapshot total is refused', () => {
    expect(() => readback('hi', { ...A5, total_paise: 57001 }, card)).toThrow(/total/);
  });
  it('quantities are rendered from the ledger qty, and the line total is qty x unit price', () => {
    const two = { items: [{ item_id: 'i9', version: 1, key: 'spark_plug', qty: 2, unit_price_paise: 15000 }], total_paise: 30000 };
    const r = readback('hi', two, card);
    expect(r.display).toContain('स्पार्क प्लग (2 नग) 300 रुपये');
    expect(r.spoken).toContain('स्पार्क प्लग (दो नग) तीन सौ रुपये');
  });
  it('the Tamil quantity word is எண்ணிக்கை (never எண்ணம்)', () => {
    const two = { items: [{ item_id: 'i9', version: 1, key: 'spark_plug', qty: 2, unit_price_paise: 15000 }], total_paise: 30000 };
    const r = readback('ta', two, card);
    expect(r.display).toContain('(2 எண்ணிக்கை)');
    expect(`${r.display}${r.spoken}`).not.toContain('எண்ணம்');
  });
  it('rejects non-integer money and unknown keys', () => {
    expect(() => readback('hi', { items: [{ ...A5.items[0]!, unit_price_paise: 450.5 }], total_paise: 450.5 }, card)).toThrow();
    expect(() => readback('hi', { items: [{ ...A5.items[0]!, key: 'nope' }], total_paise: 45000 }, card)).toThrow(/nope/);
  });
});

describe('other templates (Appendix B)', () => {
  it('item line', () => {
    expect(itemLine('hi', { key: 'horn', qty: 1, unit_price_paise: 25000 }, card)).toEqual({
      display: 'हॉर्न, 250 रुपये',
      spoken: 'हॉर्न, दो सौ पचास रुपये',
    });
    expect(itemLine('ta', { key: 'horn', qty: 1, unit_price_paise: 25000 }, card).spoken).toBe('ஹாரன், இருநூற்று ஐம்பது ரூபாய்');
  });
  it('budget confirmation', () => {
    expect(budgetSet('hi', 70000)).toEqual({ display: 'आपका बजट 700 रुपये है।', spoken: 'आपका बजट सात सौ रुपये है।' });
    expect(budgetSet('ta', 70000).spoken).toBe('உங்கள் பட்ஜெட் எழுநூறு ரூபாய்.');
    expect(budgetSet('en', 70000).display).toBe('Your budget is 700 rupees.');
  });
  it('neutral review prompt', () => {
    expect(reviewPrompt('en')).toBe('Review what I heard. Tap Confirm only if the selection and amount are correct.');
    expect(reviewPrompt('hi')).toBe('मैंने जो सुना वह देखिए। चयन और रकम सही हो तभी हरा बटन दबाइए।');
    expect(reviewPrompt('ta')).toBe('நான் கேட்டதைப் பாருங்கள். தேர்வும் தொகையும் சரியாக இருந்தால் மட்டும் பச்சை பொத்தானை அழுத்துங்கள்.');
  });
  it('B3 fix 1: mechanic-facing confirmation lines are third person (en, ta, hi)', () => {
    expect(confirmedByCustomer('en', 'Deepak', 70000)).toBe('Deepak confirmed work worth ₹700');
    expect(confirmedByCustomer('ta', 'தீபக்', 70000)).toBe('தீபக் ₹700 மதிப்புள்ள வேலைகளை உறுதி செய்தார்');
    expect(confirmedByCustomer('hi', 'दीपक', 60000)).toBe('दीपक ने ₹600 के काम पक्के किए');
    for (const lang of ['en', 'ta', 'hi'] as const) expect(confirmedByCustomer(lang, 'X', 100)).not.toMatch(/You |நீங்கள்|आपने/);
  });
  it('B3 fix 8: tap selections use "Review your selection"; "Review what I heard" stays for speech', () => {
    expect(FIXED_TEMPLATES.review_selection.en).toBe('Review your selection. Tap Confirm only if the selection and amount are correct.');
    expect(FIXED_TEMPLATES.review_selection.hi).toBe('अपना चयन देखिए। चयन और रकम सही हो तभी हरा बटन दबाइए।');
    expect(FIXED_TEMPLATES.review_selection.ta).toContain('உங்கள் தேர்வைப் பாருங்கள்');
    expect(reviewPrompt('en')).toBe('Review what I heard. Tap Confirm only if the selection and amount are correct.');
  });
  it('stale and confirmed notices', () => {
    expect(staleNotice('hi')).toBe('कुछ बदल गया है। कृपया नया विवरण देखिए।');
    expect(confirmedNotice('hi', 57000)).toEqual({ display: 'आपने 570 रुपये के काम पक्के किए।', spoken: 'आपने पाँच सौ सत्तर रुपये के काम पक्के किए।' });
    expect(confirmedNotice('en', 60000).display).toBe('You confirmed work worth 600 rupees.');
  });
  it('urgent chip and machine label', () => {
    expect(urgentChip('en')).toBe('Mechanic marked this urgent');
    expect(urgentChip('hi')).toBe('मैकेनिक ने इसे अर्जेंट बताया');
    expect(machineLabel('hi')).toBe('मशीन अनुवाद');
    expect(machineLabel('ta')).toBe('இயந்திர மொழிபெயர்ப்பு');
  });
  it('paise are spoken when non-zero', () => {
    expect(budgetSet('hi', 45050).spoken).toBe('आपका बजट चार सौ पचास रुपये पचास पैसे है।');
    expect(budgetSet('hi', 45050).display).toBe('आपका बजट 450.50 रुपये है।');
  });
  it('fixed templates exist for every language', () => {
    for (const lang of ['hi', 'ta', 'en'] as const) {
      for (const [name, t] of Object.entries(FIXED_TEMPLATES)) {
        expect(t[lang].length, `${name}.${lang}`).toBeGreaterThan(0);
      }
    }
  });
});

// DEC-381/DEC-382: the urgent chip, as given by native speakers on 11 Dec 2026 (RO all languages; garage Hindi DEC-382).
describe('DEC-381: urgent chip per domain and language', () => {
  const GARAGE = {
    en: 'Mechanic marked this urgent',
    hi: 'मैकेनिक ने इसे अर्जेंट बताया',
    ta: 'மெக்கானிக் இதை அவசரம் என்று குறிப்பிட்டார்',
    te: 'ఇది అర్జెంట్ అని మెకానిక్ చెప్పారు',
  } as const;
  const RO = {
    en: 'Technician marked this urgent',
    hi: 'टेक्नीशियन ने इसे अर्जेंट बताया',
    ta: 'டெக்னீஷியன் இதை அவசரம் என்று குறிப்பிட்டார்',
    te: 'ఇది అర్జెంట్ అని టెక్నీషియన్ చెప్పారు',
  } as const;
  it('every language x both domains: RO uses the reviewed RO wording, garage is unchanged', () => {
    for (const lang of ['en', 'hi', 'ta', 'te'] as const) {
      expect(fixedTemplate('urgent_chip', lang, 'c0123456789abcde'), `garage ${lang}`).toBe(GARAGE[lang]);
      expect(fixedTemplate('urgent_chip', lang, 'ro-0123456789abcde'), `ro ${lang}`).toBe(RO[lang]);
    }
  });
  it('DEC-382: the Hindi garage chip says अर्जेंट, not ज़रूरी', () => {
    expect(fixedTemplate('urgent_chip', 'hi', 'c0123456789abcde')).not.toContain('ज़रूरी');
    expect(urgentChip('hi')).not.toContain('ज़रूरी');
  });
  it('the garage-only helper matches', () => {
    for (const lang of ['en', 'hi', 'ta'] as const) expect(urgentChip(lang)).toBe(GARAGE[lang]);
  });
});
