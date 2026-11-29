// B6: the optional provenance field is evidence only. It round-trips into the event payload, is validated strictly,
// and never changes the folded state that decides anything (GL-2: a recorded or live origin cannot approve).
import { describe, expect, it } from 'vitest';
import type { Command } from './commands.ts';
import { EventSchema } from './events.ts';
import type { Provenance } from './provenance.ts';
import { confirmTap, Harness, seededHarness, selectBrakeChain } from './test-helpers.ts';

const REC: Provenance = { stage: 'translation', source: 'recorded', provider: 'sarvam', model: 'mayura:v1', mode: 'code-mixed', captured_at: '2026-11-29T06:00:00.000Z', scenario_id: 'S1', step_id: 'reason:brake_pad_set', match: 'scenario-step', voice: null };

function reasonCommand(h: Harness, provenance?: Provenance[]): Command {
  return {
    command_id: h.nextCommandId(),
    type: 'record_reason_translation',
    actor: 'system',
    source: 'translation',
    item_id: h.itemId('brake_pad_set'),
    source_text: 'front brake pad ரொம்ப தேஞ்சிருக்கு',
    sent_text: 'front brake pad ரொம்ப தேஞ்சிருக்கு',
    translated_text: 'front brake pad बहुत घिस गया है',
    target_language: 'hi',
    status: 'ok',
    detail: null,
    model: 'mayura:v1',
    mode: 'code-mixed',
    latency_ms: 0,
    ...(provenance ? { provenance } : {}),
  };
}

const stripIds = (s: unknown) => JSON.parse(JSON.stringify(s, (k, v) => (k === 'provenance' ? undefined : v)));

describe('B6 provenance (additive, evidence only)', () => {
  it('copies provenance into REASON_TRANSLATED and the event validates', () => {
    const h = seededHarness();
    const [e] = h.run(reasonCommand(h, [REC]));
    expect(e?.type).toBe('REASON_TRANSLATED');
    expect(EventSchema.parse(e)).toMatchObject({ payload: { provenance: [REC] } });
  });

  it('the folded state is the same with or without provenance (GL-2: it cannot move anything toward approval)', () => {
    const a = seededHarness();
    const b = seededHarness();
    a.run(reasonCommand(a, [REC]));
    b.run(reasonCommand(b));
    expect(stripIds(a.state)).toEqual(stripIds(b.state));
    const sa = selectBrakeChain(a);
    const sb = selectBrakeChain(b);
    expect(confirmTap(a, sa, 57000).ok).toBe(true);
    expect(confirmTap(b, sb, 57000).ok).toBe(true);
    expect(stripIds(a.state.items)).toEqual(stripIds(b.state.items));
  });

  it('rejects unknown provenance fields and values (strict)', () => {
    const h = seededHarness();
    const bad = { ...REC, approved: true } as unknown as Provenance;
    expect(h.try(reasonCommand(h, [bad])).ok).toBe(false);
    const badMatch = { ...REC, match: 'fuzzy' } as unknown as Provenance;
    expect(h.try(reasonCommand(h, [badMatch])).ok).toBe(false);
  });

  it('B6b: the optional takes count (best-of-N disclosure) validates and stays evidence only', () => {
    const h = seededHarness();
    const [e] = h.run(reasonCommand(h, [{ ...REC, takes: 6 }]));
    expect(EventSchema.parse(e)).toMatchObject({ payload: { provenance: [{ takes: 6 }] } });
    expect(h.try(reasonCommand(h, [{ ...REC, takes: 0 }])).ok).toBe(false);
  });

  it('turn, question and answer events carry provenance too', () => {
    const h = seededHarness();
    const stt: Provenance = { ...REC, stage: 'stt', model: 'saaras:v4', mode: 'codemix', step_id: 'mechanic-findings', voice: 'maintainer' };
    const [t] = h.run({ command_id: h.nextCommandId(), type: 'record_turn', actor: 'mechanic', source: 'stt', turn_id: 't1', corrected_transcript: 'horn work ஆகல', original_transcript: 'horn work ஆகல', provenance: [stt] });
    expect(t?.type === 'MECHANIC_TURN' && t.payload.provenance).toEqual([stt]);
    const [q] = h.run({ command_id: h.nextCommandId(), type: 'ask_question', actor: 'customer', source: 'stt', language: 'hi', text: 'ब्रेक?', translated_text: 'பிரேக்?', target_language: 'ta', translation_status: 'ok', provenance: [{ ...stt, voice: 'synthetic_customer' }, REC] });
    expect(q?.type === 'QUESTION_ASKED' && q.payload.provenance?.length).toBe(2);
    const [a] = h.run({ command_id: h.nextCommandId(), type: 'send_answer', actor: 'mechanic', source: 'typed', language: 'ta', corrected_text: 'சரி', translated_text: 'ठीक', target_language: 'hi', translation_label: 'machine_translated', provenance: [REC] });
    expect(a?.type === 'ANSWER_SENT' && a.payload.provenance).toEqual([REC]);
  });
});
