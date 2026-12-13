// DEC-397: in an English-speaking mechanic's case every workspace string is English only (no Tamil or Hindi side, no new
// non-English text), never names Tamil or Tanglish as the mechanic's language, and names the customer's language as
// Hindi or Telugu. The RO domain swap still applies.
import { describe, expect, it } from 'vitest';
import { englishWorkspacePair } from './english-mechanic-strings.ts';
import { G, type GKey } from './strings.ts';

const KEYS = Object.keys(G) as GKey[];
/** The committed clip really is Tamil; an English case never shows it (server: 409 CLIP_LANGUAGE). */
const TRUE_AS_IS: GKey[] = ['liveClipNote'];

describe('DEC-397: English-mechanic workspace strings', () => {
  it.each(['hi', 'te'] as const)('customer %s: English only, no Tamil, no Indic script', (c) => {
    for (const k of KEYS) {
      const p = englishWorkspacePair(k, c);
      expect(Object.keys(p)).toEqual(['en']);
      if (TRUE_AS_IS.includes(k)) continue;
      expect(p.en, k).not.toMatch(/\bTamil\b|Tanglish|[஀-௿ऀ-ॿఀ-౿]/u);
      if (c === 'te') expect(p.en, k).not.toMatch(/\bHindi\b/);
    }
  });

  it('the read-back and the conversation name English as the mechanic language', () => {
    expect(englishWorkspacePair('tamilCheckBack', 'hi').en).toBe('English check · Back into English, so you can check the meaning');
    expect(englishWorkspacePair('convCaption', 'te').en).toBe('{name} asks in Telugu → you read it in English. You answer in English → {name} reads it in Telugu.');
    expect(englishWorkspacePair('errLanguage', 'hi').en).toBe('I could not understand this language. Please speak English.');
  });

  it('the RO domain swap applies', () => {
    expect(englishWorkspacePair('findHint', 'hi', 'ro').en).not.toBe(englishWorkspacePair('findHint', 'hi', 'garage').en);
  });
});
