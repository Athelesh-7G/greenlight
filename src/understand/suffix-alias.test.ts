// DEC-370: Tanglish item words carrying a Tamil case suffix ("break-ஐ", "chain-ஐ", "horn-உம்") and the
// mis-heard "break"/"breaks" for brake, which counts only with a Tamil suffix or before "pad"/"set".
import { describe, expect, it } from 'vitest';
import { testRateCard } from '../engine/test-helpers.ts';
import { extractFindings } from './findings.ts';

const card = testRateCard();
const keys = (t: string) => extractFindings(t, card).findings.map((f) => `${f.key}:${f.urgency}`);

describe('suffixed English item words (FR-M4, GL-17, DEC-370)', () => {
  it.each([
    ['brake-ஐ உடனே மாற்றணும்.', ['brake_pad_set:urgent']],
    ['break-ஐ உடனே மாற்றணும். horn பிறகு பார்க்கலாம்.', ['brake_pad_set:urgent', 'horn:can_wait']],
    ['break-அ உடனே மாத்தணும்.', ['brake_pad_set:urgent']],
    ['breaks-ஐ மாற்றணும்.', ['brake_pad_set:unspecified']],
    ['breakஐ மாற்றணும்.', ['brake_pad_set:unspecified']],
    ['break set மாற்றணும்.', ['brake_pad_set:unspecified']],
    ['break pad-ஐ மாற்றணும்.', ['brake_pad_set:unspecified']],
    ['chain-ஐ மாற்றணும்.', ['chain_set:unspecified']],
    ['chain set-ஆ மாற்றணும்.', ['chain_set:unspecified']],
    ['horn-உம் பார்க்கணும்.', ['horn:unspecified']],
    ['battery-ல பிரச்சனை.', ['battery:unspecified']],
    ['clutch-கு adjust வேணும்.', ['clutch_cable:unspecified']],
    ['spark plug-ஓட gap சரியில்ல.', ['spark_plug:unspecified']],
  ])('%s -> %j', (t, want) => {
    expect(keys(t)).toEqual(want);
  });

  it.each([['take a break'], ['take a break, then come.'], ['I need a break now.'], ['breaking news'], ['breaks are fine'], ['coffee break']])(
    'plain English "%s" proposes no item',
    (t) => {
      expect(keys(t)).toEqual([]);
    },
  );

  it('the source phrase stays an exact substring of the transcript (GL-17)', () => {
    const t = 'break-ஐ உடனே மாற்றணும். horn பிறகு பார்க்கலாம்.';
    const f = extractFindings(t, card).findings[0];
    expect(f?.source_phrase).toBe('break-ஐ உடனே மாற்றணும்');
    expect(t.includes(f?.source_phrase ?? '\u0000')).toBe(true);
  });
});
