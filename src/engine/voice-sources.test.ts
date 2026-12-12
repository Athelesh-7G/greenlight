// DEC-300 (E1): urgency from a spoken command (urgency_source 'mechanic_command'), GL-10 meaning unchanged.
// DEC-301 (E2): source 'stt' on remove_item and dismiss_finding.
import { describe, expect, it } from 'vitest';
import { apply, EngineInvariantError } from './apply.ts';
import type { Command } from './commands.ts';
import type { EngineEvent } from './events.ts';
import { Harness } from './test-helpers.ts';

const DICTATED = 'Brake pad தேஞ்சிருக்கு. Horn வேலை செய்யல. Chain loose-ஆ இருக்கு.';
const COMMAND = 'பிரேக் பேட் அவசரம் ரெண்டு எடுத்துக்கோ';

function caseWithTurns(caseId = 'case-voice'): Harness {
  const h = new Harness();
  h.run({ command_id: h.nextCommandId(), type: 'open_case', actor: 'mechanic', source: 'tap', case_id: caseId });
  h.run({ command_id: h.nextCommandId(), type: 'record_turn', actor: 'mechanic', source: 'stt', turn_id: 't1', corrected_transcript: DICTATED });
  h.run({ command_id: h.nextCommandId(), type: 'record_turn', actor: 'mechanic', source: 'stt', turn_id: 'vc-1', corrected_transcript: COMMAND });
  return h;
}

const accept = (h: Harness, extra: Partial<Extract<Command, { type: 'propose_item' }>>): Command => ({
  command_id: h.nextCommandId(),
  type: 'propose_item',
  actor: 'mechanic',
  source: 'stt',
  key: 'brake_pad_set',
  qty: 2,
  item_origin: 'transcript',
  source_phrase: 'Brake pad தேஞ்சிருக்கு',
  corrected_transcript: DICTATED,
  turn_id: 't1',
  urgency: 'urgent',
  urgency_source_phrase: 'அவசரம்',
  urgency_turn_id: 'vc-1',
  ...extra,
});

describe('GL-10 / DEC-300: urgency from a spoken command (mechanic_command)', () => {
  it('GL-10: phrase present in the command turn -> accepted, the reason stays the dictated words', () => {
    const h = caseWithTurns();
    const [e] = h.run(accept(h, {}));
    expect(e?.type).toBe('ITEM_PROPOSED');
    const item = h.state.items[h.itemId('brake_pad_set')]!;
    expect(item).toMatchObject({ urgency: 'urgent', urgency_source: 'mechanic_command', urgency_source_phrase: 'அவசரம்', urgency_turn_id: 'vc-1', source_phrase: 'Brake pad தேஞ்சிருக்கு', corrected_transcript: DICTATED, qty: 2 });
  });

  it('GL-10: phrase absent from the command turn -> URGENCY_PHRASE_NOT_IN_TRANSCRIPT', () => {
    const h = caseWithTurns();
    const r = h.try(accept(h, { urgency_source_phrase: 'உடனே' }));
    expect(r).toMatchObject({ ok: false, code: 'URGENCY_PHRASE_NOT_IN_TRANSCRIPT' });
  });

  it('GL-10: a phrase that is only in the dictated turn, not the command turn, is refused', () => {
    const h = caseWithTurns();
    expect(h.try(accept(h, { urgency_source_phrase: 'தேஞ்சிருக்கு' }))).toMatchObject({ ok: false, code: 'URGENCY_PHRASE_NOT_IN_TRANSCRIPT' });
  });

  it('GL-10: missing turn -> rejected', () => {
    const h = caseWithTurns();
    expect(h.try(accept(h, { urgency_turn_id: 'vc-404' }))).toMatchObject({ ok: false, code: 'URGENCY_PHRASE_NOT_IN_TRANSCRIPT' });
  });

  it('GL-10, GL-16: a turn of another case -> rejected', () => {
    const other = caseWithTurns('case-other');
    other.run({ command_id: other.nextCommandId(), type: 'record_turn', actor: 'mechanic', source: 'stt', turn_id: 'vc-other', corrected_transcript: 'அவசரம்' });
    const h = caseWithTurns();
    expect(h.try(accept(h, { urgency_turn_id: 'vc-other' }))).toMatchObject({ ok: false, code: 'URGENCY_PHRASE_NOT_IN_TRANSCRIPT' });
  });

  it('GL-10: an event that is not a mechanic turn (a customer question) -> rejected', () => {
    const h = caseWithTurns();
    const [q] = h.run({ command_id: h.nextCommandId(), type: 'ask_question', actor: 'customer', source: 'typed', language: 'hi', text: 'अवसरम् ब्रेक अवसरम्' });
    expect(q?.type).toBe('QUESTION_ASKED');
    expect(h.try(accept(h, { urgency_turn_id: q!.event_id }))).toMatchObject({ ok: false, code: 'URGENCY_PHRASE_NOT_IN_TRANSCRIPT' });
  });

  it('GL-10: only stt carries a command urgency; tap/rules with a command turn are refused', () => {
    for (const source of ['tap', 'typed', 'rules', 'llm'] as const) {
      const h = caseWithTurns();
      expect(h.try(accept(h, { source }))).toMatchObject({ ok: false, code: 'URGENCY_PHRASE_REQUIRED' });
    }
  });

  it('GL-10: a command urgency needs a phrase and a real urgency', () => {
    const h = caseWithTurns();
    expect(h.try(accept(h, { urgency_source_phrase: undefined }))).toMatchObject({ ok: false, code: 'URGENCY_PHRASE_REQUIRED' });
    expect(h.try(accept(h, { urgency: 'unspecified' }))).toMatchObject({ ok: false, code: 'URGENCY_PHRASE_REQUIRED' });
  });

  it('GL-10: edit_item sets a command urgency, and a later tap clears the command turn', () => {
    const h = caseWithTurns();
    h.run(accept(h, { urgency: 'unspecified', urgency_source_phrase: undefined, urgency_turn_id: undefined }));
    const id = h.itemId('brake_pad_set');
    const [e1] = h.run({ command_id: h.nextCommandId(), type: 'edit_item', actor: 'mechanic', source: 'stt', item_id: id, changes: { urgency: 'urgent', urgency_source_phrase: 'அவசரம்', urgency_turn_id: 'vc-1' } });
    expect(e1?.type === 'ITEM_EDITED' && e1.payload.changes).toEqual({ urgency: 'urgent', urgency_source: 'mechanic_command', urgency_source_phrase: 'அவசரம்', urgency_turn_id: 'vc-1' });
    const [e2] = h.run({ command_id: h.nextCommandId(), type: 'edit_item', actor: 'mechanic', source: 'tap', item_id: id, changes: { urgency: 'can_wait' } });
    expect(e2?.type === 'ITEM_EDITED' && e2.payload.changes).toEqual({ urgency: 'can_wait', urgency_source: 'mechanic_tap', urgency_source_phrase: null, urgency_turn_id: null });
    expect('urgency_turn_id' in h.state.items[id]!).toBe(false);
  });

  it('GL-10: apply refuses a forged command urgency whose phrase is not in the referenced turn', () => {
    const h = caseWithTurns();
    const [good] = h.run(accept(h, {}));
    const forged = structuredClone(good) as EngineEvent & { type: 'ITEM_PROPOSED' };
    const state = caseWithTurns().state;
    forged.payload.item.urgency_source_phrase = 'உடனே';
    expect(() => apply(state, forged)).toThrow(EngineInvariantError);
    const noTurn = structuredClone(good) as EngineEvent & { type: 'ITEM_PROPOSED' };
    noTurn.payload.item.urgency_turn_id = 'vc-404';
    expect(() => apply(state, noTurn)).toThrow(EngineInvariantError);
    const strayTurn = structuredClone(good) as EngineEvent & { type: 'ITEM_PROPOSED' };
    strayTurn.payload.item.urgency_source = 'mechanic_tap';
    strayTurn.payload.item.urgency_source_phrase = null;
    expect(() => apply(state, strayTurn)).toThrow(EngineInvariantError);
  });
});

describe('DEC-301: stt on remove_item and dismiss_finding', () => {
  it('remove_item with source stt records ITEM_REMOVED source stt; tap stays tap', () => {
    const h = caseWithTurns();
    h.run({ command_id: h.nextCommandId(), type: 'propose_item', actor: 'mechanic', source: 'tap', key: 'horn', qty: 1, item_origin: 'mechanic_manual', urgency: 'unspecified' });
    h.run({ command_id: h.nextCommandId(), type: 'propose_item', actor: 'mechanic', source: 'tap', key: 'chain_set', qty: 1, item_origin: 'mechanic_manual', urgency: 'unspecified' });
    const [byVoice] = h.run({ command_id: h.nextCommandId(), type: 'remove_item', actor: 'mechanic', source: 'stt', item_id: h.itemId('horn') });
    expect(byVoice).toMatchObject({ type: 'ITEM_REMOVED', source: 'stt' });
    const [byTap] = h.run({ command_id: h.nextCommandId(), type: 'remove_item', actor: 'mechanic', source: 'tap', item_id: h.itemId('chain_set') });
    expect(byTap).toMatchObject({ type: 'ITEM_REMOVED', source: 'tap' });
  });

  it('dismiss_finding with source stt records FINDING_DISMISSED source stt; tap stays tap', () => {
    const h = caseWithTurns();
    const [byVoice] = h.run({ command_id: h.nextCommandId(), type: 'dismiss_finding', actor: 'mechanic', source: 'stt', turn_id: 't1', finding_id: 't1:f2', text: 'Horn வேலை செய்யல.' });
    expect(byVoice).toMatchObject({ type: 'FINDING_DISMISSED', source: 'stt' });
    const [byTap] = h.run({ command_id: h.nextCommandId(), type: 'dismiss_finding', actor: 'mechanic', source: 'tap', turn_id: 't1', finding_id: 't1:f3', text: 'Chain loose-ஆ இருக்கு.' });
    expect(byTap).toMatchObject({ type: 'FINDING_DISMISSED', source: 'tap' });
  });

  it('GL-2: other sources stay refused (llm/rules on remove and dismiss; stt still never confirms)', () => {
    const h = caseWithTurns();
    h.run({ command_id: h.nextCommandId(), type: 'propose_item', actor: 'mechanic', source: 'tap', key: 'horn', qty: 1, item_origin: 'mechanic_manual', urgency: 'unspecified' });
    const bad = (c: unknown) => h.try(c as Command);
    expect(bad({ command_id: h.nextCommandId(), type: 'remove_item', actor: 'mechanic', source: 'llm', item_id: h.itemId('horn') })).toMatchObject({ ok: false, code: 'INVALID_COMMAND' });
    expect(bad({ command_id: h.nextCommandId(), type: 'dismiss_finding', actor: 'mechanic', source: 'rules', turn_id: 't1', finding_id: 'x', text: 'x' })).toMatchObject({ ok: false, code: 'INVALID_COMMAND' });
    expect(bad({ command_id: h.nextCommandId(), type: 'customer_confirm', actor: 'customer', source: 'stt', expected_selection_id: 's', expected_total_paise: 1 })).toMatchObject({ ok: false, code: 'INVALID_COMMAND' });
  });
});
