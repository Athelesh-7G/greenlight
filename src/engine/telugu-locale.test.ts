// DEC-202 (lane T, T1): Telugu ('te') is an additive customer locale. The only engine change is the enum/validation
// addition; old ledgers replay byte-identically (replay-golden.test.ts keeps the pre-change heads), and a synthetic
// ledger with a 'te' case builds, serialises, reloads and folds to the same state.
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { canonicalJson } from '../ledger/canonical.ts';
import { buildLines, serializeLines, verifyChain } from '../ledger/chain.ts';
import { loadCase } from '../ledger/replay.ts';
import { Harness, SEED_TRANSCRIPT } from './test-helpers.ts';
import { decide } from './decide.ts';
import { initialState } from './state.ts';

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

function teCase(): Harness {
  const h = new Harness();
  const id = () => h.nextCommandId();
  h.run({ command_id: id(), type: 'open_case', actor: 'mechanic', source: 'tap', case_id: 'case-te', garage_name: 'Selvam Two Wheeler Works', customer_language: 'te', customer_name: 'Ravi' });
  h.run({ command_id: id(), type: 'record_turn', actor: 'mechanic', source: 'typed', turn_id: 't1', corrected_transcript: SEED_TRANSCRIPT });
  h.run({ command_id: id(), type: 'propose_item', actor: 'mechanic', source: 'tap', key: 'brake_pad_set', qty: 1, item_origin: 'mechanic_manual', urgency: 'urgent' });
  h.run({ command_id: id(), type: 'propose_item', actor: 'mechanic', source: 'tap', key: 'chain_set', qty: 1, item_origin: 'mechanic_manual', urgency: 'unspecified' });
  h.run({ command_id: id(), type: 'record_reason_translation', actor: 'system', source: 'translation', item_id: h.itemId('brake_pad_set'), source_text: 'front brake pad ரொம்ப தேஞ்சிருக்கு', sent_text: 'front brake pad ரொம்ப தேஞ்சிருக்கு', translated_text: 'ముందు బ్రేక్ ప్యాడ్ బాగా అరిగిపోయింది', target_language: 'te', status: 'ok', detail: null, model: 'sarvam-translate:v1', mode: 'formal', latency_ms: 300, provider: 'translate' });
  h.run({ command_id: id(), type: 'send_items', actor: 'mechanic', source: 'tap' });
  h.run({ command_id: id(), type: 'ask_question', actor: 'customer', source: 'typed', language: 'te', text: 'చైన్ ఇప్పుడే మార్చాలా?', translated_text: 'chain இப்போ மாத்தணுமா?', target_language: 'ta', translation_status: 'ok' });
  h.run({ command_id: id(), type: 'send_answer', actor: 'mechanic', source: 'typed', language: 'ta', corrected_text: 'அப்புறம் பார்க்கலாம்', translated_text: 'తర్వాత చూద్దాం', target_language: 'te', translation_label: 'machine_translated' });
  const [sel] = h.run({ command_id: id(), type: 'propose_selection', actor: 'customer', source: 'tap', item_ids: [h.itemId('brake_pad_set'), h.itemId('chain_set')] });
  if (!sel || sel.type !== 'SELECTION_PROPOSED' || sel.payload.origin !== 'customer_tap') throw new Error('no selection');
  const total = h.state.selections[sel.payload.selection_id]!.total_paise;
  h.run({ command_id: id(), type: 'customer_confirm', actor: 'customer', source: 'tap', expected_selection_id: sel.payload.selection_id, expected_total_paise: total });
  return h;
}

describe('DEC-202: Telugu customer locale (additive)', () => {
  it("DEC-202 GL-14: a synthetic ledger with a 'te' case replays to the same chain head and state", () => {
    const h = teCase();
    expect(h.state.customer_language).toBe('te');
    expect(Object.values(h.state.items).filter((i) => i.state === 'APPROVED')).toHaveLength(2);
    const lines = buildLines(null, h.events);
    const loaded = loadCase(serializeLines(lines));
    expect(loaded.integrity).toBe('OK');
    const chain = verifyChain(loaded.lines);
    expect(chain.ok).toBe(true);
    expect(sha(canonicalJson(loaded.state))).toBe(sha(canonicalJson(h.state)));
    // Replaying twice is deterministic.
    const again = loadCase(serializeLines(buildLines(null, teCase().events)));
    expect(chain.ok && verifyChain(again.lines).ok && verifyChain(again.lines)).toMatchObject({ head: chain.ok ? chain.head : '' });
  });

  it('DEC-202 GL-12: unknown locales are still rejected', () => {
    const h = new Harness();
    const r = decide(initialState(), { command_id: 'c1', type: 'open_case', actor: 'mechanic', source: 'tap', case_id: 'x', customer_language: 'kn' as never }, h.deps);
    expect(r.ok).toBe(false);
    const t = teCase();
    const q = t.try({ command_id: 'q-kn', type: 'ask_question', actor: 'customer', source: 'typed', language: 'kn-IN', text: 'x' });
    expect(q.ok).toBe(false);
    const qte = t.try({ command_id: 'q-te', type: 'ask_question', actor: 'customer', source: 'typed', language: 'te-IN', text: 'ఎప్పుడు?' });
    expect(qte.ok).toBe(true);
  });
});
