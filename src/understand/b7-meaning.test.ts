// B7 Task 0: "बिना delay", "बिना देरी के", "आज ही" and "சீக்கிரம்" (soon) in the meaning check. Needs native-speaker
// review (DEC-126). சீக்கிரம் is a SOON signal: it keeps urgency in the comparison, never makes a finding Urgent,
// and never counts in a clause that also says "later". Inversion checks are unchanged.
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadRateCardFile } from '../ledger/rate-card-file.ts';
import { checkTranslation } from './answer-meaning.ts';
import { extractFindings } from './findings.ts';

const card = loadRateCardFile(path.resolve('config/rate-card.json'));
const kinds = (source: string, hindi: string, back: string | null = null) => checkTranslation({ source, hindi, back, card }).issues.map((i) => i.kind);

describe('B7 meaning check: without-delay and soon forms (needs native-speaker review)', () => {
  it('the recorded S1 answer take ("बिना delay", read back as "சீக்கிரம்") no longer raises false warnings', () => {
    expect(kinds('break-ஐ உடனே மாற்றணும். horn பிறகு பார்க்கலாம்.', 'Brake को बिना delay repair करवाना है। हम बाद में horn observe कर सकते हैं।', 'Brake-அ சீக்கிரம் repair பண்ணனும். நம்ம horn-அ அப்பறமா observe பண்ணலாம்.')).toEqual([]);
  });
  it('"बिना देरी के" and "आज ही" satisfy the urgency comparison; a Hindi with none of them still fails', () => {
    expect(kinds('பிரேக்கை உடனே மாத்தணும்.', 'ब्रेक बिना देरी के बदलिए।')).toEqual([]);
    expect(kinds('பிரேக்கை உடனே மாத்தணும்.', 'ब्रेक आज ही बदलिए।')).toEqual([]);
    expect(kinds('பிரேக்கை உடனே மாத்தணும்.', 'ब्रेक बदलिए।')).toEqual(['urgency_lost']);
  });
  it('a Tamil "சீக்கிரம்" asks the Hindi to keep some urgency or soon form (जल्दी, जल्द, अभी…)', () => {
    expect(kinds('பிரேக்கை சீக்கிரம் மாத்தணும்.', 'ब्रेक बदल दीजिए।')).toEqual(['urgency_lost']);
    expect(kinds('பிரேக்கை சீக்கிரம் மாத்தணும்.', 'ब्रेक जल्दी बदल दीजिए।')).toEqual([]);
    expect(kinds('பிரேக்கை சீக்கிரம் மாத்தணும்.', 'ब्रेक जल्द बदल दीजिए।')).toEqual([]);
    expect(kinds('பிரேக்கை சீக்கிரம் மாத்தணும்.', 'ब्रेक अभी बदल दीजिए।')).toEqual([]);
  });
  it('"சீக்கிரம்" never counts in a clause that also says later', () => {
    expect(kinds('ஹாரனை சீக்கிரம் வேண்டாம் அப்புறம் பார்க்கலாம்.', 'हॉर्न बाद में देख लेंगे।')).toEqual([]);
  });
  it('the parser never makes a finding Urgent from "சீக்கிரம்" alone', () => {
    expect(extractFindings('brake pad சீக்கிரம் மாத்தணும்.', card).findings[0]?.urgency).toBe('unspecified');
    expect(extractFindings('horn சீக்கிரம் இல்ல, அப்புறம் பார்க்கலாம்.', card).findings[0]?.urgency).not.toBe('urgent');
  });
  it('every inversion protection stays: "पहले ही" with a soon word is still an inversion', () => {
    expect(kinds('பிரேக்கை இப்பவே மாத்திடுங்க.', 'आप brake पहले ही जल्दी change कर सकते हैं।')).toContain('inversion');
    expect(kinds('பிரேக்கை இப்பவே மாத்திடுங்க.', 'ब्रेक जल्दी बदलिए।', 'பிரேக்கை ஏற்கனவே சீக்கிரம் மாத்திட்டோம்.')).toContain('back_inversion');
  });
  // B8 (0.5): சீக்கிரம் is SOON only.
  it('B8: a later-marker in the same clause wins over "சீக்கிரம்" in the parser (can wait, never urgent)', () => {
    expect(extractFindings('horn சீக்கிரம் வேண்டாம், அப்புறம் பார்த்துக்கலாம்.', card).findings[0]?.urgency).toBe('can_wait');
    expect(extractFindings('chain set சீக்கிரம் அப்புறம் பார்க்கலாம்.', card).findings[0]?.urgency).toBe('can_wait');
  });
  it('B8: "சீக்கிரம்" never makes a finding Urgent, and an explicit urgent word still does', () => {
    for (const t of ['brake pad சீக்கிரம்.', 'brake pad சீக்கிரமா மாத்தணும்.', 'brake pad சீக்கிரமாக பார்க்கணும்.']) expect(extractFindings(t, card).findings[0]?.urgency).not.toBe('urgent');
    expect(extractFindings('brake pad உடனே மாத்தணும்.', card).findings[0]?.urgency).toBe('urgent');
  });
  it('B8: in a back-translation, "சீக்கிரம்" next to "later" does not count as keeping the urgency', () => {
    expect(kinds('பிரேக்கை உடனே மாத்தணும்.', 'ब्रेक अभी बदलिए।', 'பிரேக்கை சீக்கிரம் அப்புறம் மாத்தலாம்.')).toContain('back_urgency_lost');
    expect(kinds('பிரேக்கை உடனே மாத்தணும்.', 'ब्रेक अभी बदलिए।', 'பிரேக்கை சீக்கிரம் மாத்தணும்.')).toEqual([]);
  });
});
