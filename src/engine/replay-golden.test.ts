// DEC-300/301 (B1): the voice-provenance change is additive. Every committed ledger and a golden engine flow that uses
// every pre-existing command and source must give byte-identical events, identical chain heads and an identical folded
// state. The GOLDEN values were printed by this same file run against the engine at tag upgrade-wave1 (GL_PRINT_GOLDEN=1),
// before the change, and are compared here with the current engine.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { canonicalJson } from '../ledger/canonical.ts';
import { buildLines, serializeLines, verifyChain, type LedgerLine } from '../ledger/chain.ts';
import { loadCase } from '../ledger/replay.ts';
import type { EngineEvent } from './events.ts';
import { CASE_ID, Harness, SEED_TRANSCRIPT, seededHarness, selectBrakeChain } from './test-helpers.ts';

const GOLDEN: Record<string, { head: string; length: number; state: string }> = {
  'samples/receipt-seed.json': { head: 'bdde429ca8b44c904ff72d19630aa8b96fa1186649f540c81692d6db14ada3ce', length: 12, state: '492dead7bb4bfbc491979cfa8c7a8b29e18a044b8e2e3fb9de6e84e706a0b69e' },
  'golden-flow (every pre-existing command and source)': { head: '7a0acf9200b5528789bab4e8da479999a74c9207b40c88b351f21a3a1dfd7934', length: 33, state: 'bf0388415cdd1f727c0fd9669aecd406bab4c36ceabd2d0c29abdf6759fb1625' },
};

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

function check(name: string, lines: readonly LedgerLine[]): { head: string; length: number; state: string } {
  const loaded = loadCase(serializeLines(lines));
  if (loaded.integrity !== 'OK') throw new Error(`${name}: ${loaded.reason}`);
  const chain = verifyChain(loaded.lines);
  if (!chain.ok) throw new Error(`${name}: chain ${chain.reason}`);
  return { head: chain.head, length: chain.length, state: sha(canonicalJson(loaded.state)) };
}

/** Every pre-existing command type, with every pre-existing source value each one accepts in normal use. */
function goldenFlow(): EngineEvent[] {
  const h = seededHarness();
  const id = () => h.nextCommandId();
  h.run({ command_id: id(), type: 'record_turn', actor: 'mechanic', source: 'stt', turn_id: 't1', original_transcript: SEED_TRANSCRIPT, corrected_transcript: SEED_TRANSCRIPT, stt: { model: 'saaras:v3', mode: 'codemix', latency_ms: 900, detected_language: 'ta-IN' }, provider: 'stt' });
  h.run({ command_id: id(), type: 'record_turn', actor: 'mechanic', source: 'typed', turn_id: 't2', corrected_transcript: 'Horn வேலை செய்யல.' });
  h.run({ command_id: id(), type: 'dismiss_finding', actor: 'mechanic', source: 'tap', turn_id: 't2', finding_id: 't2:f1', text: 'Horn வேலை செய்யல.' });
  h.run({ command_id: id(), type: 'propose_item', actor: 'mechanic', source: 'tap', key: 'engine_oil', qty: 1, item_origin: 'mechanic_manual', urgency: 'urgent' });
  h.run({ command_id: id(), type: 'propose_item', actor: 'mechanic', source: 'typed', key: 'chain_adjust', qty: 2, unit_price_paise: 15_000, item_origin: 'mechanic_manual', urgency: 'can_wait' });
  h.run({ command_id: id(), type: 'propose_item', actor: 'mechanic', source: 'stt', key: 'brake_cable', qty: 1, item_origin: 'transcript', source_phrase: 'front brake pad ரொம்ப தேஞ்சிருக்கு', corrected_transcript: SEED_TRANSCRIPT, urgency: 'urgent', urgency_source_phrase: 'இதை urgent மாற்றணும்', turn_id: 't1', finding_id: 't1:f9' });
  const oil = h.itemId('engine_oil');
  const adj = h.itemId('chain_adjust');
  const cable = h.itemId('brake_cable');
  h.run({ command_id: id(), type: 'edit_item', actor: 'mechanic', source: 'stt', item_id: oil, changes: { qty: 3 } });
  h.run({ command_id: id(), type: 'edit_item', actor: 'mechanic', source: 'typed', item_id: oil, changes: { urgency: 'can_wait', unit_price_paise: 40_000 } });
  h.run({ command_id: id(), type: 'edit_item', actor: 'mechanic', source: 'tap', item_id: cable, changes: { urgency: 'unspecified' } });
  h.run({ command_id: id(), type: 'edit_item', actor: 'mechanic', source: 'rules', item_id: cable, changes: { urgency: 'urgent', urgency_source_phrase: 'இதை urgent மாற்றணும்' } });
  h.run({ command_id: id(), type: 'remove_item', actor: 'mechanic', source: 'tap', item_id: adj });
  h.run({ command_id: id(), type: 'remove_item', actor: 'mechanic', source: 'typed', item_id: cable });
  h.run({ command_id: id(), type: 'record_reason_translation', actor: 'system', source: 'translation', item_id: h.itemId('brake_pad_set'), source_text: 'front brake pad ரொம்ப தேஞ்சிருக்கு', sent_text: 'front brake pad ரொம்ப தேஞ்சிருக்கு', translated_text: 'आगे का ब्रेक पैड बहुत घिस गया है', target_language: 'hi', status: 'ok', detail: null, model: 'mayura:v1', mode: 'formal', latency_ms: 300, provider: 'translate' });
  h.run({ command_id: id(), type: 'issue_link', actor: 'mechanic', source: 'tap', link_id: 'link0001aa' });
  h.run({ command_id: id(), type: 'set_budget', actor: 'customer', source: 'stt', budget_paise: 200_000, provider: 'stt' });
  h.run({ command_id: id(), type: 'set_budget', actor: 'customer', source: 'typed', budget_paise: 150_000 });
  h.run({ command_id: id(), type: 'ask_question', actor: 'customer', source: 'stt', language: 'hi', text: 'चेन अभी बदलनी ज़रूरी है?', provider: 'stt', translated_text: 'chain இப்போ மாத்தணுமா?', target_language: 'ta', translation_status: 'ok' });
  h.run({ command_id: id(), type: 'ask_question', actor: 'customer', source: 'typed', language: 'hi', text: 'हॉर्न कब?' });
  h.run({ command_id: id(), type: 'send_answer', actor: 'mechanic', source: 'stt', language: 'ta', corrected_text: 'chain loose, மாத்தினா நல்லது', translated_text: 'चेन ढीली है, बदलना अच्छा है', target_language: 'hi', translation_label: 'machine_translated', meaning_check: { status: 'passed', issues: [] } });
  h.run({ command_id: id(), type: 'send_answer', actor: 'mechanic', source: 'typed', language: 'ta', corrected_text: 'அப்புறம் பார்க்கலாம்', translated_text: 'बाद में देखेंगे', target_language: 'hi', translation_label: 'machine_translated' });
  h.run({ command_id: id(), type: 'spoken_hint', actor: 'customer', source: 'stt', provider: 'stt', language: 'hi', transcript: 'हाँ ठीक है', hint: 'yes' });
  h.run({ command_id: id(), type: 'provider_fault', actor: 'system', source: 'system', provider: 'tts', stage: 'tts', status: 503, message: 'PROVIDER_ERROR' });
  h.run({ command_id: id(), type: 'send_items', actor: 'mechanic', source: 'tap', item_ids: [oil] });
  const sel = selectBrakeChain(h);
  const total = h.state.selections[sel]!.total_paise;
  h.run({ command_id: id(), type: 'customer_confirm', actor: 'customer', source: 'tap', expected_selection_id: sel, expected_total_paise: total });
  h.run({ command_id: id(), type: 'edit_item', actor: 'mechanic', source: 'tap', item_id: h.itemId('chain_set'), changes: { qty: 2 } });
  h.run({ command_id: id(), type: 'customer_decline', actor: 'customer', source: 'tap', item_ids: [oil] });
  h.run({ command_id: id(), type: 'revoke_link', actor: 'mechanic', source: 'tap' });
  if (h.state.case_id !== CASE_ID) throw new Error('flow lost its case');
  return h.events;
}

function ledgers(): Array<[string, LedgerLine[]]> {
  const seed = JSON.parse(readFileSync(new URL('../../samples/receipt-seed.json', import.meta.url), 'utf8')) as { events: LedgerLine[] };
  return [
    ['samples/receipt-seed.json', seed.events],
    ['golden-flow (every pre-existing command and source)', buildLines(null, goldenFlow())],
  ];
}

describe('DEC-300/301: voice provenance is additive (GL-10, GL-14 replay)', () => {
  it('every committed ledger and the golden flow replay to the pre-change chain heads and states', () => {
    const got = Object.fromEntries(ledgers().map(([name, lines]) => [name, check(name, lines)]));
    if (process.env['GL_PRINT_GOLDEN']) {
      console.log(`GOLDEN=${JSON.stringify(got, null, 2)}`);
      return;
    }
    expect(got).toEqual(GOLDEN);
  });
});
