import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { replay } from './apply.ts';
import type { Command } from './commands.ts';
import type { CustomerConfirmEvent } from './events.ts';
import { lineTotal } from './money.ts';
import { summary } from './summary.ts';
import { Harness, SEED_TRANSCRIPT, seededHarness } from './test-helpers.ts';

export const PROPERTY_SEED = Number(process.env['FC_SEED'] ?? 20261128);
export const PROPERTY_RUNS = Number(process.env['FC_RUNS'] ?? 400);

const KEYS = ['brake_pad_set', 'chain_set', 'horn', 'spark_plug', 'nope'] as const;
const PRICE = fc.oneof(fc.integer({ min: 0, max: 200000 }), fc.constantFrom(450.5, -100, 0.1 + 0.2));

// Abstract steps; indices are resolved against the live state when the step runs.
const w = <T>(weight: number, arbitrary: fc.Arbitrary<T>) => ({ weight, arbitrary });
const Step = fc.oneof(
  w(2, fc.record({ k: fc.constant('propose' as const), key: fc.constantFrom(...KEYS), qty: fc.constantFrom(1, 1, 2, 0), price: fc.option(PRICE, { nil: undefined }), manual: fc.boolean(), urgency: fc.constantFrom('urgent', 'can_wait', 'unspecified') })),
  w(3, fc.record({ k: fc.constant('edit' as const), idx: fc.nat(), what: fc.constantFrom('price', 'qty', 'key', 'phrase'), price: PRICE, qty: fc.integer({ min: 0, max: 4 }) })),
  w(1, fc.record({ k: fc.constant('remove' as const), idx: fc.nat() })),
  w(2, fc.record({ k: fc.constant('send' as const) })),
  w(1, fc.record({ k: fc.constant('budget' as const), amount: PRICE })),
  w(4, fc.record({ k: fc.constant('select' as const), pick: fc.array(fc.nat(), { minLength: 1, maxLength: 4 }), defer: fc.array(fc.nat(), { maxLength: 2 }) })),
  w(4, fc.record({ k: fc.constant('confirm_honest' as const) })),
  w(3, fc.record({ k: fc.constant('confirm_any' as const), sel: fc.nat(), delta: fc.constantFrom(0, 0, 1, -100) })),
  w(1, fc.record({ k: fc.constant('decline' as const), idx: fc.nat() })),
  w(2, fc.record({ k: fc.constant('hint' as const), hint: fc.constantFrom('yes', 'no', 'unclear'), pick: fc.array(fc.nat(), { maxLength: 3 }) })),
  w(1, fc.record({ k: fc.constant('fault' as const) })),
  w(2, fc.record({ k: fc.constant('dup' as const), back: fc.nat() })),
);
type Step = typeof Step extends fc.Arbitrary<infer T> ? T : never;

function pickIds(h: Harness, idxs: number[]): string[] {
  const ids = h.state.item_order;
  if (ids.length === 0) return idxs.map((i) => `ghost${i}`);
  return [...new Set(idxs.map((i) => ids[i % ids.length]!))];
}

function toCommand(h: Harness, s: Step, history: Command[]): Command | null {
  const id = h.nextCommandId();
  const anyItem = (i: number) => h.state.item_order[i % Math.max(1, h.state.item_order.length)] ?? 'ghost';
  switch (s.k) {
    case 'propose':
      return s.manual
        ? { command_id: id, type: 'propose_item', actor: 'mechanic', source: 'typed', key: s.key, qty: s.qty, ...(s.price === undefined ? {} : { unit_price_paise: s.price }), item_origin: 'mechanic_manual', urgency: s.urgency }
        : {
            command_id: id, type: 'propose_item', actor: 'mechanic', source: 'llm', key: s.key, qty: s.qty,
            ...(s.price === undefined ? {} : { unit_price_paise: s.price }),
            item_origin: 'transcript', source_phrase: 'chain set மாற்றினா', corrected_transcript: SEED_TRANSCRIPT, urgency: s.urgency,
            ...(s.urgency === 'unspecified' ? {} : { urgency_source_phrase: s.urgency === 'urgent' ? 'இதை urgent மாற்றணும்' : 'அதை அப்புறம்' }),
          };
    case 'edit': {
      const changes =
        s.what === 'price' ? { unit_price_paise: s.price } : s.what === 'qty' ? { qty: s.qty } : s.what === 'key' ? { key: 'horn' } : { source_phrase: 'horn work ஆகல' };
      return { command_id: id, type: 'edit_item', actor: 'mechanic', source: 'typed', item_id: anyItem(s.idx), changes, corrected_transcript: SEED_TRANSCRIPT };
    }
    case 'remove':
      return { command_id: id, type: 'remove_item', actor: 'mechanic', source: 'tap', item_id: anyItem(s.idx) };
    case 'send':
      return { command_id: id, type: 'send_items', actor: 'mechanic', source: 'tap' };
    case 'budget':
      return { command_id: id, type: 'set_budget', actor: 'customer', source: 'tap', budget_paise: s.amount };
    case 'select':
      return { command_id: id, type: 'propose_selection', actor: 'customer', source: 'tap', item_ids: pickIds(h, s.pick), deferred_item_ids: pickIds(h, s.defer) };
    case 'confirm_honest': {
      const sel = h.state.active_selection_id ? h.state.selections[h.state.active_selection_id] : undefined;
      if (!sel) return null;
      return { command_id: id, type: 'customer_confirm', actor: 'customer', source: 'tap', expected_selection_id: sel.selection_id, expected_total_paise: sel.total_paise };
    }
    case 'confirm_any': {
      const ids = h.state.selection_order;
      const sel = ids.length ? h.state.selections[ids[s.sel % ids.length]!] : undefined;
      return { command_id: id, type: 'customer_confirm', actor: 'customer', source: 'tap', expected_selection_id: sel?.selection_id ?? 'ghost-sel', expected_total_paise: (sel?.total_paise ?? 0) + s.delta };
    }
    case 'decline':
      return { command_id: id, type: 'customer_decline', actor: 'customer', source: 'tap', item_ids: [anyItem(s.idx)] };
    case 'hint':
      return { command_id: id, type: 'spoken_hint', actor: 'customer', source: 'stt', provider: 'sarvam/saaras:v4', language: 'hi', transcript: 'हाँ', hint: s.hint, ...(s.pick.length ? { proposed_item_ids: pickIds(h, s.pick) } : {}) };
    case 'fault':
      return { command_id: id, type: 'provider_fault', actor: 'system', source: 'system', provider: 'sarvam/mayura:v1', stage: 'translate', status: 429, message: 'rate_limit_exceeded_error' };
    case 'dup':
      return history.length ? history[history.length - 1 - (s.back % history.length)]! : null;
  }
}

function assertInvariants(h: Harness): void {
  const { state, events } = h;
  // Every APPROVED item is bound to a CUSTOMER_CONFIRM whose snapshot holds its exact version, price and qty,
  // with no later edit or removal of that item.
  for (const item of Object.values(state.items)) {
    if (item.state !== 'APPROVED') continue;
    const idx = events.findIndex((e) => e.event_id === item.approval.confirm_event_id);
    const confirm = events[idx] as CustomerConfirmEvent | undefined;
    expect(confirm?.type, 'GL-1 approval without confirm').toBe('CUSTOMER_CONFIRM');
    const snap = confirm!.payload.items.find((s) => s.item_id === item.item_id);
    expect(snap, 'GL-1 item not in snapshot').toBeDefined();
    expect([snap!.version, snap!.unit_price_paise, snap!.qty]).toEqual([item.version, item.unit_price_paise, item.qty]);
    const later = events.slice(idx + 1).some((e) => (e.type === 'ITEM_EDITED' || e.type === 'ITEM_REMOVED') && e.payload.item_id === item.item_id);
    expect(later, 'GL-3 approval survived an edit').toBe(false);
  }
  // Totals equal the sum of items at current versions.
  for (const sel of Object.values(state.selections)) {
    expect(sel.total_paise).toBe(sel.items.reduce((s, i) => s + lineTotal(i.qty, i.unit_price_paise), 0));
  }
  const sum = summary(state);
  expect(sum.total_paise).toBe(Object.values(state.items).filter((i) => i.state === 'APPROVED').reduce((s, i) => s + lineTotal(i.qty, i.unit_price_paise), 0));
  expect(sum.pending_reauth.every((l) => state.items[l.item_id]?.state === 'REAUTH_REQUIRED')).toBe(true);
  // Every confirm event points at a selection that is now CONFIRMED.
  for (const e of events) if (e.type === 'CUSTOMER_CONFIRM') expect(state.selections[e.payload.selection_id]?.status).toBe('CONFIRMED');
  // Replaying from scratch gives an identical state.
  expect(replay(events)).toEqual(state);
}

const coverage = { steps: 0, accepted: 0, confirms: 0, rejectedConfirms: 0, staleRejected: 0, reauth: 0, duplicates: 0, hintsWithDraft: 0 };

describe(`property: random command sequences (fast-check seed ${PROPERTY_SEED}, ${PROPERTY_RUNS} runs)`, () => {
  it('GL-1 GL-2 GL-3 GL-4 GL-5 GL-8 GL-14: invariants hold after every step; STALE selections are never confirmed', () => {
    fc.assert(
      fc.property(fc.array(Step, { minLength: 10, maxLength: 60, size: 'max' }), (steps) => {
        // Start from the seeded case (brake, chain, horn already SENT) so confirms are reachable.
        const h = seededHarness();
        const history: Command[] = [];
        for (const s of steps) {
          const cmd = toCommand(h, s, history);
          if (!cmd) continue;
          const itemsBefore = JSON.stringify(h.state.items);
          const target = cmd.type === 'customer_confirm' ? h.state.selections[cmd.expected_selection_id] : undefined;
          const wasActive = target?.status === 'ACTIVE' && h.state.active_selection_id === target.selection_id;
          const before = h.events.length;
          const r = h.try(cmd);
          history.push(cmd);
          coverage.steps += 1;
          if (r.ok && !r.duplicate) coverage.accepted += 1;
          if (r.ok && r.duplicate) coverage.duplicates += 1;
          if (cmd.type === 'customer_confirm' && r.ok && !r.duplicate) coverage.confirms += 1;
          if (cmd.type === 'customer_confirm' && !r.ok) coverage.rejectedConfirms += 1;
          if (cmd.type === 'customer_confirm' && !r.ok && target?.status === 'STALE') coverage.staleRejected += 1;
          if (cmd.type === 'spoken_hint' && r.ok && h.state.draft) coverage.hintsWithDraft += 1;
          if (Object.values(h.state.items).some((i) => i.state === 'REAUTH_REQUIRED')) coverage.reauth += 1;
          if (cmd.type === 'customer_confirm' && r.ok && !r.duplicate) {
            expect(wasActive, 'GL-4 a non-ACTIVE selection was confirmed').toBe(true);
          }
          if (cmd.type === 'spoken_hint' || cmd.type === 'provider_fault') {
            expect(JSON.stringify(h.state.items), 'GL-2/GL-8 hint or fault changed an item').toBe(itemsBefore);
          }
          if (r.ok && r.duplicate) expect(h.events.length, 'GL-14 duplicate added events').toBe(before);
          assertInvariants(h);
        }
        return true;
      }),
      { numRuns: PROPERTY_RUNS, seed: PROPERTY_SEED },
    );
  });

  it('the random sequences really exercise confirms, stale rejections, re-authorisation and duplicates', () => {
    console.log(`property coverage (seed ${PROPERTY_SEED}, ${PROPERTY_RUNS} runs): ${JSON.stringify(coverage)}`);
    expect(coverage.confirms).toBeGreaterThan(50);
    expect(coverage.staleRejected).toBeGreaterThan(10);
    expect(coverage.reauth).toBeGreaterThan(10);
    expect(coverage.duplicates).toBeGreaterThan(50);
  });
});
