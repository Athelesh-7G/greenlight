// DEC-374: the six Tamil strings that name the customer language use an explicit per-case table (no substring swap).
// Hindi cases render byte-identically to the text before the change; Telugu cases get the correct Tamil case form.
import { describe, expect, it } from 'vitest';
import { forTelugu, G, type GKey, TA_LANGUAGE_FORMS, TA_LANGUAGE_SLOTS } from './strings.ts';

const HINDI_BEFORE: Readonly<Record<string, string>> = {
  fromHindi: 'இந்தியிலிருந்து இயந்திர மொழிபெயர்ப்பு',
  riskAddedHindi: 'நீங்கள் சொன்னதை விட இந்தி மிக நீளமாக உள்ளது.',
  riskLeakTamil: 'இந்தியில் தமிழ் எழுத்துகள் உள்ளன.',
  convCaption: '{nameTa} இந்தியில் கேட்கிறார் → நீங்கள் தமிழில் படிக்கிறீர்கள். நீங்கள் தமிழில் பதில் சொல்கிறீர்கள் → {nameTa} இந்தியில் படிக்கிறார்.',
  questionDir: '{nameTa} இந்தியில் கேட்டது → உங்களுக்குத் தமிழில்',
  answerDir: 'நீங்கள் தமிழில் சொன்னது → {nameTa}-க்கு இந்தியில்',
};
const TELUGU: Readonly<Record<string, string>> = {
  fromHindi: 'தெலுங்கிலிருந்து இயந்திர மொழிபெயர்ப்பு',
  riskAddedHindi: 'நீங்கள் சொன்னதை விட தெலுங்கு மிக நீளமாக உள்ளது.',
  riskLeakTamil: 'தெலுங்கில் தமிழ் எழுத்துகள் உள்ளன.',
  convCaption: '{nameTa} தெலுங்கில் கேட்கிறார் → நீங்கள் தமிழில் படிக்கிறீர்கள். நீங்கள் தமிழில் பதில் சொல்கிறீர்கள் → {nameTa} தெலுங்கில் படிக்கிறார்.',
  questionDir: '{nameTa} தெலுங்கில் கேட்டது → உங்களுக்குத் தமிழில்',
  answerDir: 'நீங்கள் தமிழில் சொன்னது → {nameTa}-க்கு தெலுங்கில்',
};
const KEYS = Object.keys(HINDI_BEFORE) as GKey[];

describe('DEC-374 Tamil language-name case forms (lane T, Telugu customer)', () => {
  it('the table has the five case forms for Hindi and Telugu', () => {
    expect(TA_LANGUAGE_FORMS.hi).toEqual({ nom: 'இந்தி', acc: 'இந்தியை', loc: 'இந்தியில்', abl: 'இந்தியிலிருந்து', dat: 'இந்திக்கு' });
    expect(TA_LANGUAGE_FORMS.te).toEqual({ nom: 'தெலுங்கு', acc: 'தெலுங்கை', loc: 'தெலுங்கில்', abl: 'தெலுங்கிலிருந்து', dat: 'தெலுங்குக்கு' });
  });
  it('exactly the six strings name the language in Tamil, and each is in the slot table', () => {
    const naming = (Object.keys(G) as GKey[]).filter((k) => G[k].ta?.includes('இந்தி'));
    expect(naming.sort()).toEqual([...KEYS].sort());
    expect(Object.keys(TA_LANGUAGE_SLOTS).sort()).toEqual([...KEYS].sort());
  });
  it.each(KEYS)('%s: a Hindi case renders byte-identically to before', (k) => {
    expect(G[k].ta).toBe(HINDI_BEFORE[k]);
    expect(forTelugu(k, G[k], false).ta).toBe(HINDI_BEFORE[k]);
  });
  it.each(KEYS)('%s: a Telugu case renders the correct Tamil case form', (k) => {
    const out = forTelugu(k, G[k], true).ta!;
    expect(out).toBe(TELUGU[k]);
    expect(out).not.toContain('இந்தி');
    expect(out).not.toContain('தெலுங்குயி');
  });
  it('the English side still names Telugu; other strings are unchanged on a Telugu case', () => {
    expect(forTelugu('fromHindi', G.fromHindi, true).en).toBe('Machine-translated from Telugu');
    for (const k of Object.keys(G) as GKey[]) if (!KEYS.includes(k)) expect(forTelugu(k, G[k], true).ta).toBe(G[k].ta);
  });
});
