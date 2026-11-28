// Shared fixtures for engine, ledger and render tests (not used by production code).
import rateCardJson from '../../config/rate-card.json' with { type: 'json' };
import { apply } from './apply.ts';
import type { Command } from './commands.ts';
import { decide, type DecideResult, type EngineDeps } from './decide.ts';
import type { EngineEvent } from './events.ts';
import { parseRateCard, type RateCard } from './rate-card.ts';
import { initialState, type CaseState } from './state.ts';

export function testRateCard(): RateCard {
  return parseRateCard(rateCardJson);
}

/** Deterministic clock (1 s per call) and counter ids, injected as the engine requires. */
export function testDeps(rateCard: RateCard = testRateCard()): EngineDeps & { reset(): void } {
  let t = Date.UTC(2026, 10, 28, 10, 0, 0);
  let n = 0;
  return {
    rateCard,
    now: () => {
      const iso = new Date(t).toISOString();
      t += 1000;
      return iso;
    },
    newId: () => {
      n += 1;
      return `id${String(n).padStart(4, '0')}`;
    },
    reset() {
      t = Date.UTC(2026, 10, 28, 10, 0, 0);
      n = 0;
    },
  };
}

/** The real Saaras codemix transcript of samples/a1_mechanic_ta.m4a (results/smoke-b0.json). */
export const SEED_TRANSCRIPT =
  'அண்ணா, front brake pad ரொம்ப தேஞ்சிருக்கு. இதை urgent மாற்றணும். chain loose-ஆக இருக்கு. chain set மாற்றினா ரொம்ப நல்லது. horn work ஆகல. அதை அப்புறம் பார்த்துக்கலாம்.';

export const CASE_ID = 'case-seed';

/** A tiny driver: decide, then fold the produced events. Throws on rejection unless allowed. */
export class Harness {
  state: CaseState = initialState();
  events: EngineEvent[] = [];
  readonly deps: ReturnType<typeof testDeps>;
  private n = 0;

  constructor(deps: ReturnType<typeof testDeps> = testDeps()) {
    this.deps = deps;
  }

  nextCommandId(): string {
    this.n += 1;
    return `cmd${String(this.n).padStart(4, '0')}`;
  }

  try(command: Command): DecideResult {
    const r = decide(this.state, command, this.deps);
    if (r.ok) {
      for (const e of r.events) {
        this.state = apply(this.state, e);
        this.events.push(e);
      }
    }
    return r;
  }

  run(command: Command): readonly EngineEvent[] {
    const r = this.try(command);
    if (!r.ok) throw new Error(`rejected ${command.type}: ${r.code} ${r.message}`);
    return r.events;
  }

  itemId(key: string): string {
    const id = this.state.item_order.find((i) => this.state.items[i]?.key === key);
    if (!id) throw new Error(`no item ${key}`);
    return id;
  }
}

/** Seed (Appendix A): open, propose brake/chain/horn from the real transcript, send all. */
export function seededHarness(): Harness {
  const h = new Harness();
  h.run({ command_id: h.nextCommandId(), type: 'open_case', actor: 'mechanic', source: 'tap', case_id: CASE_ID, garage_name: 'Selvam Two Wheeler Works' });
  h.run({
    command_id: h.nextCommandId(),
    type: 'propose_item',
    actor: 'mechanic',
    source: 'rules',
    key: 'brake_pad_set',
    qty: 1,
    item_origin: 'transcript',
    source_phrase: 'front brake pad ரொம்ப தேஞ்சிருக்கு',
    corrected_transcript: SEED_TRANSCRIPT,
    urgency: 'urgent',
    urgency_source_phrase: 'இதை urgent மாற்றணும்',
  });
  h.run({
    command_id: h.nextCommandId(),
    type: 'propose_item',
    actor: 'mechanic',
    source: 'rules',
    key: 'chain_set',
    qty: 1,
    item_origin: 'transcript',
    source_phrase: 'chain set மாற்றினா ரொம்ப நல்லது',
    corrected_transcript: SEED_TRANSCRIPT,
    urgency: 'unspecified',
  });
  h.run({
    command_id: h.nextCommandId(),
    type: 'propose_item',
    actor: 'mechanic',
    source: 'rules',
    key: 'horn',
    qty: 1,
    item_origin: 'transcript',
    source_phrase: 'horn work ஆகல',
    corrected_transcript: SEED_TRANSCRIPT,
    urgency: 'can_wait',
    urgency_source_phrase: 'அதை அப்புறம் பார்த்துக்கலாம்',
  });
  h.run({ command_id: h.nextCommandId(), type: 'send_items', actor: 'mechanic', source: 'tap' });
  return h;
}

/** Customer taps Review on brake+chain with horn deferred; returns the selection id. */
export function selectBrakeChain(h: Harness): string {
  const [e] = h.run({
    command_id: h.nextCommandId(),
    type: 'propose_selection',
    actor: 'customer',
    source: 'tap',
    item_ids: [h.itemId('brake_pad_set'), h.itemId('chain_set')],
    deferred_item_ids: [h.itemId('horn')],
  });
  if (!e || e.type !== 'SELECTION_PROPOSED' || e.payload.origin !== 'customer_tap') throw new Error('no selection');
  return e.payload.selection_id;
}

export function confirmTap(h: Harness, selectionId: string, total: number, commandId = h.nextCommandId()): DecideResult {
  return h.try({
    command_id: commandId,
    type: 'customer_confirm',
    actor: 'customer',
    source: 'tap',
    expected_selection_id: selectionId,
    expected_total_paise: total,
  });
}

export function freshState(): CaseState {
  return initialState();
}
