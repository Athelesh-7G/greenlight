// DEC-383: the Telugu reason warning seen on the stage (case c81a288…, 11 Dec 2026). Fixture: that case's ledger
// events (synthetic stage data; the link event left out). The mechanic's "Deepak sees" preview and the customer view
// read the same ledger field, byte for byte; the check runs on that text; the two warnings are the Telugu meaning gate
// working: the sentences carry machine-translated item words (గొలుసు, కొమ్ము), not the reviewed labels (చైన్ సెట్, హారన్).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { EngineEvent } from '../src/engine/events.ts';
import { replay } from '../src/engine/apply.ts';
import { loadRateCardFile } from '../src/ledger/rate-card-file.ts';
import { checkTranslationTe } from '../src/understand/answer-meaning.ts';
import { customerView, mechanicView } from './views.ts';

const events = readFileSync(new URL('./fixtures/telugu-reason-c81a288.jsonl', import.meta.url), 'utf8').trim().split('\n').map((l) => JSON.parse(l) as EngineEvent);
const card = loadRateCardFile();
const state = replay(events);
const STORED = { brake_pad_set: 'బ్రేక్ ప్యాడ్‌లను మార్చాలి.', chain_set: 'గొలుసు సెట్ మార్చండి.', horn: 'కొమ్మును కూడా మార్చాలి.' } as const;
// The Tamil read-backs as shown on the mechanic screen (the server keeps read-backs in memory only).
const BACK = { chain_set: 'சங்கிலி அமைப்பை மாற்றவும்.', horn: 'கொம்பும் மாற்றப்பட வேண்டும்.' } as const;
const SENT = { chain_set: 'செயின் செட் மாத்தணும்', horn: 'horn-உம் மாத்தணும்' } as const;

describe('DEC-383: Telugu reason preview = what the customer receives; the warning is correct', () => {
  const ctx = { rateCard: card, speech: 'available' as const, integrity: 'OK' as const, lines: [] };
  const checks: Array<[string, string]> = [];
  const mv = mechanicView(state, { ...ctx, caseId: state.case_id!, integrityReason: null, reasonCheck: (id, te) => (checks.push([id, te]), null) });
  const cv = customerView(state, ctx);

  it('both views carry the stored Telugu byte for byte (NFC, no transformation of vowel signs)', () => {
    for (const m of mv.items) {
      const want = STORED[m.key as keyof typeof STORED];
      expect(m.reason.translated, m.key).toBe(want);
      expect(cv.items.find((c) => c.item_id === m.item_id)!.reason!.text, m.key).toBe(want);
      expect(want.normalize('NFC')).toBe(want);
    }
    // the forms reported from the screen are not what the app serves (look-alike vowel signs and letters)
    expect(Object.values(STORED)).not.toContain('గోలును సెట్ మార్చండి.');
    expect(Object.values(STORED)).not.toContain('క్మ్మును కూడా మార్చాలి.');
  });
  it('the mechanic check is looked up for exactly the text the customer receives', () => {
    expect(checks.map(([, te]) => te).sort()).toEqual(Object.values(STORED).slice().sort());
  });
  it('item names on the customer screen come from the reviewed label table', () => {
    expect(cv.items.map((i) => [i.key, i.label])).toEqual([['brake_pad_set', 'బ్రేక్ ప్యాడ్ సెట్ (ముందు)'], ['chain_set', 'చైన్ సెట్'], ['horn', 'హారన్']]);
  });
  it('the observed read-backs lose the item names, so the gate warns (kept: the sentence words are machine-translated)', () => {
    for (const k of ['chain_set', 'horn'] as const) {
      const r = checkTranslationTe({ source: SENT[k], telugu: STORED[k], back: BACK[k], card });
      expect(r.ok, k).toBe(false);
      expect(r.issues.map((i) => i.detail), k).toEqual([`${k === 'horn' ? 'Horn' : 'Chain set'} is missing from the Telugu (read back into Tamil).`]);
    }
  });
});
