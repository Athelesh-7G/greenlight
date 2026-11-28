import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { apply, EngineInvariantError, replay } from './apply.ts';
import { budgetOptions } from './budget.ts';
import type { Command } from './commands.ts';
import { decide } from './decide.ts';
import type { CustomerConfirmEvent, EngineEvent } from './events.ts';
import { phraseInTranscript } from './phrase.ts';
import { summary } from './summary.ts';
import { CASE_ID, confirmTap, Harness, seededHarness, selectBrakeChain, SEED_TRANSCRIPT } from './test-helpers.ts';
import { FIXED_TEMPLATES, readback, urgentChip } from '../render/templates.ts';
import { testRateCard } from './test-helpers.ts';

function confirmedHarness(): { h: Harness; sel: string } {
  const h = seededHarness();
  const sel = selectBrakeChain(h);
  const r = confirmTap(h, sel, 57000);
  if (!r.ok) throw new Error('confirm failed');
  return { h, sel };
}

describe('GL-1 approval only via CUSTOMER_CONFIRM on an ACTIVE, matching selection', () => {
  it('GL-1: every APPROVED item is bound to a confirm event whose snapshot holds its exact version, price and qty', () => {
    const { h, sel } = confirmedHarness();
    const confirm = h.events.find((e): e is CustomerConfirmEvent => e.type === 'CUSTOMER_CONFIRM')!;
    for (const item of Object.values(h.state.items)) {
      if (item.state !== 'APPROVED') continue;
      expect(item.approval.confirm_event_id).toBe(confirm.event_id);
      expect(item.approval.selection_id).toBe(sel);
      const snap = confirm.payload.items.find((s) => s.item_id === item.item_id)!;
      expect([snap.version, snap.unit_price_paise, snap.qty]).toEqual([item.version, item.unit_price_paise, item.qty]);
    }
  });
  it('GL-1: the literal APPROVED state is assigned in exactly one place in the engine source (the confirm fold)', () => {
    const dir = path.dirname(new URL(import.meta.url).pathname);
    const hits: string[] = [];
    for (const f of readdirSync(dir)) {
      if (!f.endsWith('.ts') || f.endsWith('.test.ts') || f === 'test-helpers.ts') continue;
      const src = readFileSync(path.join(dir, f), 'utf8');
      const n = src.match(/(?<!readonly )state:\s*'APPROVED'/g)?.length ?? 0; // assignments, not type declarations
      if (n > 0) hits.push(`${f}:${n}`);
    }
    expect(hits).toEqual(['apply.ts:1']);
  });
  it('GL-1: a confirm on a selection that is not ACTIVE is rejected at decide and at apply', () => {
    const { h, sel } = confirmedHarness();
    expect(confirmTap(h, sel, 57000).ok).toBe(false);
    const forged: CustomerConfirmEvent = {
      ...(h.events.find((e) => e.type === 'CUSTOMER_CONFIRM') as CustomerConfirmEvent),
      event_id: 'forged-confirm',
      command_id: 'forged-confirm',
    };
    expect(() => apply(h.state, forged)).toThrow(EngineInvariantError);
  });
});

describe('GL-2 speech, LLM, translation or TTS can never approve', () => {
  it('GL-2: a CUSTOMER_CONFIRM sourced from STT does not type-check and is rejected at runtime', () => {
    const h = seededHarness();
    const sel = selectBrakeChain(h);
    const ok = decide(h.state, { command_id: 'c1', type: 'customer_confirm', actor: 'customer', source: 'tap', expected_selection_id: sel, expected_total_paise: 57000 }, h.deps);
    if (!ok.ok) throw new Error('setup');
    const tap = ok.events[0] as CustomerConfirmEvent;
    for (const source of ['stt', 'llm', 'translation', 'tts', 'rules'] as const) {
      // @ts-expect-error GL-2: source must be the literal 'tap'
      const typed: CustomerConfirmEvent = { ...tap, source };
      expect(() => apply(h.state, typed as EngineEvent)).toThrow(EngineInvariantError);
    }
    // A confirm event attributed to the mechanic or the system is refused too.
    // @ts-expect-error GL-2: actor must be 'customer'
    const byMechanic: CustomerConfirmEvent = { ...tap, actor: 'mechanic' };
    expect(() => apply(h.state, byMechanic as EngineEvent)).toThrow(EngineInvariantError);
  });
  it('GL-2: a confirm command from speech is refused by decide (INVALID_COMMAND)', () => {
    const h = seededHarness();
    const sel = selectBrakeChain(h);
    const forged = { command_id: 'c2', type: 'customer_confirm', actor: 'customer', source: 'stt', expected_selection_id: sel, expected_total_paise: 57000 } as unknown as Command;
    expect(decide(h.state, forged, h.deps)).toMatchObject({ ok: false, code: 'INVALID_COMMAND' });
  });
  it('GL-2: no other event can carry an approval or a state field (strict payloads)', () => {
    const h = seededHarness();
    const proposed = h.events.find((e) => e.type === 'ITEM_PROPOSED')!;
    const smuggled = { ...proposed, event_id: 'smuggle', payload: { item: { ...(proposed.payload as { item: object }).item, item_id: 'x', state: 'APPROVED' } } };
    expect(() => apply(h.state, smuggled as unknown as EngineEvent)).toThrow(EngineInvariantError);
    const edit = { event_id: 'e-x', command_id: 'e-x', case_id: CASE_ID, at: '2026-11-28T10:00:00.000Z', actor: 'mechanic', source: 'llm', provider: null, type: 'ITEM_EDITED', payload: { item_id: h.itemId('horn'), from_version: 1, to_version: 2, changes: { state: 'APPROVED' } } };
    expect(() => apply(h.state, edit as unknown as EngineEvent)).toThrow(EngineInvariantError);
  });
  it('GL-2: an LLM-proposed price is refused (PRICE_FROM_MODEL)', () => {
    const h = seededHarness();
    const r = h.try({ command_id: h.nextCommandId(), type: 'propose_item', actor: 'mechanic', source: 'llm', key: 'horn', qty: 1, unit_price_paise: 100, item_origin: 'transcript', source_phrase: 'horn work ஆகல', corrected_transcript: SEED_TRANSCRIPT, urgency: 'unspecified' });
    expect(r).toMatchObject({ ok: false, code: 'PRICE_FROM_MODEL' });
  });
});

describe('GL-3 editing an approved item voids only that approval', () => {
  it('GL-3: price, qty, key and reason edits each void the edited item and leave the others APPROVED', () => {
    const changes = [{ unit_price_paise: 48000 }, { qty: 2 }, { key: 'clutch_cable' }, { source_phrase: 'front brake pad' }] as const;
    for (const c of changes) {
      const { h } = confirmedHarness();
      const brake = h.itemId('brake_pad_set');
      h.run({ command_id: h.nextCommandId(), type: 'edit_item', actor: 'mechanic', source: 'typed', item_id: brake, changes: c, corrected_transcript: SEED_TRANSCRIPT });
      expect(h.state.items[brake]).toMatchObject({ state: 'REAUTH_REQUIRED', version: 2, approval: null });
      expect(h.state.items[h.itemId('chain_set')]?.state).toBe('APPROVED');
      expect(h.state.voided_approvals).toHaveLength(1);
    }
  });
});

describe('GL-4 an ACTIVE selection goes STALE the moment a member item changes', () => {
  it('GL-4: editing a selected or deferred item stales the selection, and a later confirm is rejected', () => {
    for (const key of ['brake_pad_set', 'horn']) {
      const h = seededHarness();
      const sel = selectBrakeChain(h);
      h.run({ command_id: h.nextCommandId(), type: 'edit_item', actor: 'mechanic', source: 'typed', item_id: h.itemId(key), changes: { qty: 2 } });
      expect(h.state.selections[sel]?.status).toBe('STALE');
      expect(h.state.active_selection_id).toBeNull();
      expect(confirmTap(h, sel, 57000).ok).toBe(false);
    }
  });
  it('GL-4: editing an item outside the selection does not stale it', () => {
    const h = seededHarness();
    h.run({ command_id: h.nextCommandId(), type: 'propose_item', actor: 'mechanic', source: 'tap', key: 'spark_plug', qty: 1, item_origin: 'mechanic_manual', urgency: 'unspecified' });
    const sel = selectBrakeChain(h);
    h.run({ command_id: h.nextCommandId(), type: 'edit_item', actor: 'mechanic', source: 'typed', item_id: h.itemId('spark_plug'), changes: { qty: 4 } });
    expect(h.state.selections[sel]?.status).toBe('ACTIVE');
  });
});

describe('GL-5 the authorised-work summary equals exactly the APPROVED items at current versions', () => {
  it('GL-5: summary lists approved lines, excludes REAUTH_REQUIRED from the total', () => {
    const { h } = confirmedHarness();
    expect(summary(h.state).approved.map((l) => [l.key, l.version, l.line_total_paise])).toEqual([
      ['brake_pad_set', 1, 45000],
      ['chain_set', 1, 12000],
    ]);
    h.run({ command_id: h.nextCommandId(), type: 'edit_item', actor: 'mechanic', source: 'typed', item_id: h.itemId('chain_set'), changes: { qty: 2 } });
    const s = summary(h.state);
    expect(s.total_paise).toBe(45000);
    expect(s.pending_reauth.map((l) => [l.key, l.qty, l.line_total_paise])).toEqual([['chain_set', 2, 24000]]);
  });
});

describe('GL-6 prices are integer paise from the rate card or an explicit mechanic override', () => {
  it('GL-6: rate-card price recorded with its source; a typed override is recorded as mechanic_override', () => {
    const h = seededHarness();
    for (const id of h.state.item_order) expect(h.state.items[id]?.price_source).toBe('rate_card');
    h.run({ command_id: h.nextCommandId(), type: 'edit_item', actor: 'mechanic', source: 'typed', item_id: h.itemId('horn'), changes: { unit_price_paise: 30000 } });
    expect(h.state.items[h.itemId('horn')]).toMatchObject({ unit_price_paise: 30000, price_source: 'mechanic_override' });
  });
  it('GL-6: a non-integer price is refused even inside a forged event', () => {
    const h = seededHarness();
    const proposed = h.events.find((e) => e.type === 'ITEM_PROPOSED')!;
    const forged = { ...proposed, event_id: 'f1', payload: { item: { ...(proposed.payload as { item: object }).item, item_id: 'f1', unit_price_paise: 450.5 } } };
    expect(() => apply(h.state, forged as unknown as EngineEvent)).toThrow(EngineInvariantError);
  });
});

describe('GL-7 every state change records actor, source, timestamp, version and provider', () => {
  it('GL-7: events carry the envelope fields; item events carry versions', () => {
    const { h } = confirmedHarness();
    for (const e of h.events) {
      expect(e.event_id).toBeTruthy();
      expect(e.case_id).toBe(CASE_ID);
      expect(e.at).toMatch(/^2026-11-28T/);
      expect(['mechanic', 'customer', 'system']).toContain(e.actor);
      expect(e.source).toBeTruthy();
      expect(e).toHaveProperty('provider');
    }
    const timestamps = h.events.map((e) => e.at);
    expect([...timestamps].sort()).toEqual(timestamps);
    const confirm = h.events.find((e) => e.type === 'CUSTOMER_CONFIRM') as CustomerConfirmEvent;
    expect(confirm.payload.items.every((i) => i.version === 1)).toBe(true);
  });
});

describe('GL-8 provider faults and empty results never move an item toward APPROVED', () => {
  it('GL-8: a provider fault and an empty "unclear" hint leave every item and selection unchanged', () => {
    const h = seededHarness();
    const sel = selectBrakeChain(h);
    const before = JSON.stringify({ items: h.state.items, selections: h.state.selections });
    h.run({ command_id: h.nextCommandId(), type: 'provider_fault', actor: 'system', source: 'system', provider: 'sarvam/bulbul:v4-flash', stage: 'tts', status: 503, message: 'model_overloaded' });
    h.run({ command_id: h.nextCommandId(), type: 'spoken_hint', actor: 'customer', source: 'stt', provider: 'sarvam/saaras:v4', language: 'hi', transcript: '', hint: 'unclear' });
    expect(JSON.stringify({ items: h.state.items, selections: h.state.selections })).toBe(before);
    expect(h.state.evidence.faults).toHaveLength(1);
    expect(h.state.selections[sel]?.status).toBe('ACTIVE');
  });
});

describe('GL-9 customer money and quantity text comes from templates and ledger values only', () => {
  it('GL-9: the read-back is rendered from the ACTIVE snapshot values (paise -> words), not from free text', () => {
    const h = seededHarness();
    const sel = selectBrakeChain(h);
    const snap = h.state.selections[sel]!;
    const r = readback('hi', snap, testRateCard());
    expect(r.spoken).toContain('पाँच सौ सत्तर रुपये');
    expect(r.display).toContain('570 रुपये');
    // A tampered total that disagrees with the lines cannot be rendered.
    expect(() => readback('hi', { ...snap, total_paise: 50000 }, testRateCard())).toThrow();
  });
});

describe('GL-10 urgency is set only from what the mechanic said or tapped', () => {
  it('GL-10: machine-proposed urgency needs a phrase from the transcript; a mechanic tap is recorded as such', () => {
    const h = seededHarness();
    const brake = h.state.items[h.itemId('brake_pad_set')]!;
    expect([brake.urgency, brake.urgency_source, brake.urgency_source_phrase]).toEqual(['urgent', 'transcript', 'இதை urgent மாற்றணும்']);
    expect(h.state.items[h.itemId('chain_set')]?.urgency).toBe('unspecified');
    expect(
      h.try({ command_id: h.nextCommandId(), type: 'propose_item', actor: 'mechanic', source: 'rules', key: 'battery', qty: 1, item_origin: 'transcript', source_phrase: 'chain loose-ஆக இருக்கு', corrected_transcript: SEED_TRANSCRIPT, urgency: 'urgent' }),
    ).toMatchObject({ ok: false, code: 'URGENCY_PHRASE_REQUIRED' });
    h.run({ command_id: h.nextCommandId(), type: 'propose_item', actor: 'mechanic', source: 'tap', key: 'battery', qty: 1, item_origin: 'mechanic_manual', urgency: 'urgent' });
    expect(h.state.items[h.itemId('battery')]).toMatchObject({ urgency: 'urgent', urgency_source: 'mechanic_tap' });
  });
});

describe('GL-11 system-authored customer text has no diagnosis or safety judgement', () => {
  it('GL-11: no fixed template in any language contains safety or diagnosis wording', () => {
    const forbidden = /safe|unsafe|danger|critical|diagnos|verified|guarantee|सुरक्षित|खतरा|खतरनाक|जांच की गई|பாதுகாப்ப|ஆபத்து/i;
    for (const t of Object.values(FIXED_TEMPLATES)) {
      for (const text of Object.values(t)) expect(text).not.toMatch(forbidden);
    }
    expect(urgentChip('en')).toBe('Mechanic marked this urgent');
  });
});

describe('GL-12 unsupported or undetected language: ask, never guess', () => {
  it('GL-12: a hint or question with no detected language or an unsupported one is rejected', () => {
    const h = seededHarness();
    const base = { type: 'spoken_hint', actor: 'customer', source: 'stt', provider: 'sarvam/saaras:v4', transcript: 'x', hint: 'unclear' } as const;
    expect(h.try({ ...base, command_id: h.nextCommandId(), language: null })).toMatchObject({ ok: false, code: 'LANGUAGE_UNDETECTED' });
    expect(h.try({ ...base, command_id: h.nextCommandId(), language: 'od' })).toMatchObject({ ok: false, code: 'LANGUAGE_UNSUPPORTED' });
    expect(h.try({ command_id: h.nextCommandId(), type: 'ask_question', actor: 'customer', source: 'stt', language: null, text: '?' })).toMatchObject({ ok: false, code: 'LANGUAGE_UNDETECTED' });
  });
});

describe('GL-13 source audio is never persisted', () => {
  it('GL-13: events cannot carry audio (strict schemas reject unknown fields such as audio_base64)', () => {
    const h = seededHarness();
    const hint = { event_id: 'a1', command_id: 'a1', case_id: CASE_ID, at: '2026-11-28T11:00:00.000Z', actor: 'customer', source: 'stt', provider: 'sarvam/saaras:v4', type: 'SPOKEN_HINT', payload: { language: 'hi', transcript: 'हाँ', hint: 'yes', audio_base64: 'UklGR' } };
    expect(() => apply(h.state, hint as unknown as EngineEvent)).toThrow(EngineInvariantError);
    const forgedCmd = { command_id: 'a2', type: 'spoken_hint', actor: 'customer', source: 'stt', provider: 'p', language: 'hi', transcript: 'हाँ', hint: 'yes', audio: 'x' } as unknown as Command;
    expect(decide(h.state, forgedCmd, h.deps)).toMatchObject({ ok: false, code: 'INVALID_COMMAND' });
  });
});

describe('GL-14 re-delivering an event with the same event_id changes nothing', () => {
  it('GL-14: applying every event twice gives the same state as applying it once', () => {
    const { h } = confirmedHarness();
    let twice = replay([]);
    for (const e of h.events) twice = apply(apply(twice, e), e);
    expect(twice).toEqual(h.state);
  });
});

describe('GL-15 budget options are exactly the subsets within budget', () => {
  it('GL-15: seed 450/120/250 with budget 700 gives singles and pairs, and excludes the 820 triple', () => {
    const h = seededHarness();
    const r = budgetOptions(Object.values(h.state.items), 70000);
    if (r.kind !== 'options') throw new Error('options');
    expect(r.options.map((o) => [o.keys.join('+'), o.total_paise])).toEqual([
      ['brake_pad_set+horn', 70000],
      ['brake_pad_set+chain_set', 57000],
      ['brake_pad_set', 45000],
      ['chain_set+horn', 37000],
      ['horn', 25000],
      ['chain_set', 12000],
    ]);
  });
});

describe('GL-16 a command acts only on its own case', () => {
  it('GL-16: a command naming another case is rejected and changes nothing', () => {
    const h = seededHarness();
    const sel = selectBrakeChain(h);
    const r = h.try({ command_id: h.nextCommandId(), case_id: 'case-other', type: 'customer_confirm', actor: 'customer', source: 'tap', expected_selection_id: sel, expected_total_paise: 57000 });
    expect(r).toMatchObject({ ok: false, code: 'WRONG_CASE' });
    const foreign = { ...h.events[1]!, event_id: 'foreign', case_id: 'case-other' };
    expect(() => apply(h.state, foreign as EngineEvent)).toThrow(EngineInvariantError);
  });
});

describe('GL-17 every extracted item has a source_phrase present in the corrected transcript', () => {
  it('GL-17: matching uses NFC, whitespace collapse and Latin-only case folding', () => {
    expect(phraseInTranscript('FRONT  Brake\tPAD', SEED_TRANSCRIPT)).toBe(true);
    const decomposed = 'Café';
    expect(phraseInTranscript('café', `the ${decomposed} near`)).toBe(true);
    expect(phraseInTranscript('chain set மாற்றினா', SEED_TRANSCRIPT)).toBe(true);
    expect(phraseInTranscript('chain set மாற்றின', SEED_TRANSCRIPT)).toBe(true);
    expect(phraseInTranscript('clutch cable', SEED_TRANSCRIPT)).toBe(false);
    expect(phraseInTranscript('   ', SEED_TRANSCRIPT)).toBe(false);
  });
  it('GL-17: a transcript item without a phrase is rejected; the original transcript is kept for audit', () => {
    const h = seededHarness();
    expect(h.try({ command_id: h.nextCommandId(), type: 'propose_item', actor: 'mechanic', source: 'rules', key: 'horn', qty: 1, item_origin: 'transcript', corrected_transcript: SEED_TRANSCRIPT, urgency: 'unspecified' })).toMatchObject({ ok: false, code: 'SOURCE_PHRASE_REQUIRED' });
    h.run({ command_id: h.nextCommandId(), type: 'propose_item', actor: 'mechanic', source: 'rules', key: 'spark_plug', qty: 1, item_origin: 'transcript', source_phrase: 'horn work', corrected_transcript: SEED_TRANSCRIPT, original_transcript: 'horn vork aagala', urgency: 'unspecified' });
    expect(h.state.items[h.itemId('spark_plug')]).toMatchObject({ original_transcript: 'horn vork aagala', corrected_transcript: SEED_TRANSCRIPT });
  });
});

describe('GL-18 a translated answer reaches the customer only after the mechanic sends the corrected transcript', () => {
  it('GL-18: ANSWER_SENT requires the mechanic, the corrected Tamil text and the machine-translated label', () => {
    const h = seededHarness();
    const answer = { command_id: h.nextCommandId(), type: 'send_answer', actor: 'mechanic', source: 'stt', language: 'ta', corrected_text: 'பிரேக்கை இப்பவே மாத்திடுங்க.', translated_text: 'अभी brake change कर दीजिए।', target_language: 'hi', translation_label: 'machine_translated', provider: 'sarvam/mayura:v1' } as const;
    expect(h.try({ ...answer, actor: 'customer' } as unknown as Command)).toMatchObject({ ok: false, code: 'INVALID_COMMAND' });
    expect(h.try({ ...answer, translation_label: undefined } as unknown as Command)).toMatchObject({ ok: false, code: 'INVALID_COMMAND' });
    expect(h.try({ ...answer, command_id: h.nextCommandId(), corrected_text: '  ' })).toMatchObject({ ok: false, code: 'INVALID_COMMAND' });
    h.run(answer);
    expect(h.state.evidence.qa).toEqual([
      expect.objectContaining({ kind: 'answer', language: 'ta', text: 'பிரேக்கை இப்பவே மாத்திடுங்க.', translated_text: 'अभी brake change कर दीजिए।', translation_label: 'machine_translated' }),
    ]);
  });
});
