// DEC-386: in a Hindi-speaking mechanic's case no workspace string names Tamil as the mechanic's language, and the
// customer's language is named as English or Telugu. Tamil-case strings are untouched (the transform is not applied).
import { describe, expect, it } from 'vitest';
import { forHindiMechanic, HI_MECH_OVERRIDES, TA_ENGLISH_FORMS } from './hindi-mechanic-strings.ts';
import { G, TA_LANGUAGE_FORMS, type GKey } from './strings.ts';

const KEYS = Object.keys(G) as GKey[];
const namesTamil = (k: GKey) => /\bTamil\b|Tanglish/.test(G[k].en) || /தமிழ|Tanglish/.test(G[k].ta ?? '');
/** The committed clip really is Tamil; a Hindi case never shows it (server: 409 CLIP_LANGUAGE). */
const TRUE_AS_IS: GKey[] = ['liveClipNote'];

describe('DEC-386: Hindi-mechanic workspace strings', () => {
  it('every string that names Tamil has an explicit Tamil override', () => {
    const missing = KEYS.filter(namesTamil).filter((k) => !HI_MECH_OVERRIDES[k]);
    expect(missing).toEqual([]);
  });

  it.each(['en', 'te'] as const)('customer %s: no string says Tamil (English or Tamil script) or names Hindi as the customer language', (c) => {
    for (const k of KEYS) {
      if (TRUE_AS_IS.includes(k)) continue;
      const p = forHindiMechanic(k, G[k], c);
      expect(p.en, k).not.toMatch(/\bTamil\b|Tanglish/);
      expect(p.ta ?? '', k).not.toMatch(/தமிழ/);
      expect(p.ta ?? '', k).not.toMatch(/\{c:/);
    }
  });

  it('the language lines name the right languages', () => {
    expect(forHindiMechanic('convCaption', G.convCaption, 'en').en).toBe('{name} asks in English → you read it in Hindi. You answer in Hindi → {name} reads it in English.');
    expect(forHindiMechanic('convCaption', G.convCaption, 'te').ta).toBe('{nameTa} தெலுங்கில் கேட்கிறார் → நீங்கள் இந்தியில் படிக்கிறீர்கள். நீங்கள் இந்தியில் பதில் சொல்கிறீர்கள் → {nameTa} தெலுங்கில் படிக்கிறார்.');
    expect(forHindiMechanic('fromHindi', G.fromHindi, 'te')).toMatchObject({ en: 'Machine-translated from Telugu', ta: `${TA_LANGUAGE_FORMS.te.abl} இயந்திர மொழிபெயர்ப்பு` });
    expect(forHindiMechanic('fromHindi', G.fromHindi, 'en')).toMatchObject({ en: 'Machine-translated from English', ta: `${TA_ENGLISH_FORMS.abl} இயந்திர மொழிபெயர்ப்பு` });
    expect(forHindiMechanic('recordTa', G.recordTa, 'en')).toEqual({ en: 'Speak in Hindi', ta: 'இந்தியில் பேசுங்கள்' });
    expect(forHindiMechanic('typeLabel', G.typeLabel, 'te').en).toBe('Type in Hindi (or Hinglish)');
    expect(forHindiMechanic('errLanguage', G.errLanguage, 'en').en).toBe('I could not understand this language. Please speak Hindi.');
    expect(forHindiMechanic('tamilCheck', G.tamilCheck, 'en').en).toBe('Hindi check');
  });

  it('a string that names no language is unchanged', () => {
    for (const k of ['garage', 'tabFindings', 'sendAnswer', 'override', 'machineSees'] as GKey[]) expect(forHindiMechanic(k, G[k], 'en')).toEqual(G[k]);
  });
});
