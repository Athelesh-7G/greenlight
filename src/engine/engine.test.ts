import { describe, expect, it } from 'vitest';
import { apply, replay } from './apply.ts';
import { budgetOptions } from './budget.ts';
import { decide } from './decide.ts';
import { summary } from './summary.ts';
import { CASE_ID, confirmTap, Harness, seededHarness, selectBrakeChain, SEED_TRANSCRIPT } from './test-helpers.ts';

function states(h: Harness): Record<string, string> {
  return Object.fromEntries(h.state.item_order.map((id) => [h.state.items[id]!.key, h.state.items[id]!.state]));
}

describe('seed scenario (Appendix A, AT-2)', () => {
  it('runs the full A1-A6 path with exact paise', () => {
    const h = seededHarness();
    expect(states(h)).toEqual({ brake_pad_set: 'SENT', chain_set: 'SENT', horn: 'SENT' });
    const total = h.state.item_order.reduce((s, id) => s + h.state.items[id]!.unit_price_paise, 0);
    expect(total).toBe(82000);

    h.run({ command_id: h.nextCommandId(), type: 'set_budget', actor: 'customer', source: 'tap', budget_paise: 70000 });
    const opts = budgetOptions(Object.values(h.state.items).filter((i) => i.state === 'SENT'), 70000);
    if (opts.kind !== 'options') throw new Error('expected options');
    expect(opts.options.map((o) => o.total_paise)).toEqual([70000, 57000, 45000, 37000, 25000, 12000]);

    const sel = selectBrakeChain(h);
    expect(h.state.selections[sel]).toMatchObject({ total_paise: 57000, status: 'ACTIVE', over_budget: false });
    const confirm = confirmTap(h, sel, 57000);
    expect(confirm.ok).toBe(true);
    expect(states(h)).toEqual({ brake_pad_set: 'APPROVED', chain_set: 'APPROVED', horn: 'DEFERRED' });
    expect(summary(h.state).total_paise).toBe(57000);

    // A6 case 2: mechanic edits brake 450 -> 480 after confirmation.
    h.run({
      command_id: h.nextCommandId(),
      type: 'edit_item',
      actor: 'mechanic',
      source: 'typed',
      item_id: h.itemId('brake_pad_set'),
      changes: { unit_price_paise: 48000 },
    });
    expect(states(h)).toEqual({ brake_pad_set: 'REAUTH_REQUIRED', chain_set: 'APPROVED', horn: 'DEFERRED' });
    const mid = summary(h.state);
    expect(mid.total_paise).toBe(12000);
    expect(mid.pending_reauth.map((l) => [l.key, l.version, l.line_total_paise])).toEqual([['brake_pad_set', 2, 48000]]);
    expect(mid.approved.map((l) => l.key)).toEqual(['chain_set']);

    const [selEvent] = h.run({
      command_id: h.nextCommandId(),
      type: 'propose_selection',
      actor: 'customer',
      source: 'tap',
      item_ids: [h.itemId('brake_pad_set')],
    });
    if (selEvent?.type !== 'SELECTION_PROPOSED' || selEvent.payload.origin !== 'customer_tap') throw new Error('selection');
    expect(selEvent.payload.items).toEqual([{ item_id: h.itemId('brake_pad_set'), version: 2, key: 'brake_pad_set', qty: 1, unit_price_paise: 48000 }]);
    expect(confirmTap(h, selEvent.payload.selection_id, 48000).ok).toBe(true);

    const final = summary(h.state);
    expect(final.total_paise).toBe(60000);
    expect(final.total_paise).toBeLessThanOrEqual(h.state.budget_paise ?? 0);
    expect(final.pending_reauth).toEqual([]);
    expect(states(h)).toEqual({ brake_pad_set: 'APPROVED', chain_set: 'APPROVED', horn: 'DEFERRED' });
    expect(replay(h.events)).toEqual(h.state);
  });

  it('A6 case 1: an edit before the tap makes the snapshot STALE and the tap is rejected', () => {
    const h = seededHarness();
    const sel = selectBrakeChain(h);
    h.run({ command_id: h.nextCommandId(), type: 'edit_item', actor: 'mechanic', source: 'typed', item_id: h.itemId('brake_pad_set'), changes: { unit_price_paise: 48000 } });
    expect(h.state.selections[sel]?.status).toBe('STALE');
    const r = confirmTap(h, sel, 57000);
    expect(r).toMatchObject({ ok: false });
    expect(states(h)).toEqual({ brake_pad_set: 'SENT', chain_set: 'SENT', horn: 'SENT' });
  });
});

describe('confirm rules (rule 2)', () => {
  it('rejects a wrong expected_total with STALE_VIEW', () => {
    const h = seededHarness();
    const sel = selectBrakeChain(h);
    expect(confirmTap(h, sel, 57001)).toMatchObject({ ok: false, code: 'STALE_VIEW' });
  });
  it('rejects an old selection_id with STALE_VIEW after a newer selection replaced it', () => {
    const h = seededHarness();
    const old = selectBrakeChain(h);
    const newer = selectBrakeChain(h);
    expect(old).not.toBe(newer);
    expect(h.state.selections[old]?.status).toBe('STALE');
    expect(confirmTap(h, old, 57000)).toMatchObject({ ok: false, code: 'STALE_VIEW' });
    expect(confirmTap(h, newer, 57000).ok).toBe(true);
  });
  it('rejects a confirm whose snapshot holds an old item version (forged event is refused by apply too)', () => {
    const h = seededHarness();
    const sel = selectBrakeChain(h);
    const confirmEvents = decide(h.state, { command_id: 'c-forge', type: 'customer_confirm', actor: 'customer', source: 'tap', expected_selection_id: sel, expected_total_paise: 57000 }, h.deps);
    if (!confirmEvents.ok) throw new Error('should be acceptable now');
    h.run({ command_id: h.nextCommandId(), type: 'edit_item', actor: 'mechanic', source: 'typed', item_id: h.itemId('chain_set'), changes: { qty: 2 } });
    // Replaying the confirm event computed before the edit must be refused at fold time.
    expect(() => apply(h.state, confirmEvents.events[0]!)).toThrow();
    expect(confirmTap(h, sel, 57000)).toMatchObject({ ok: false });
  });
  it('deferred items become DEFERRED; items outside the snapshot are unchanged', () => {
    const h = seededHarness();
    h.run({ command_id: h.nextCommandId(), type: 'propose_item', actor: 'mechanic', source: 'tap', key: 'spark_plug', qty: 1, item_origin: 'mechanic_manual', urgency: 'unspecified' });
    h.run({ command_id: h.nextCommandId(), type: 'send_items', actor: 'mechanic', source: 'tap' });
    const sel = selectBrakeChain(h);
    expect(confirmTap(h, sel, 57000).ok).toBe(true);
    expect(h.state.items[h.itemId('horn')]?.state).toBe('DEFERRED');
    expect(h.state.items[h.itemId('spark_plug')]?.state).toBe('SENT');
  });
  it('a CONFIRMED selection cannot be confirmed twice', () => {
    const h = seededHarness();
    const sel = selectBrakeChain(h);
    expect(confirmTap(h, sel, 57000).ok).toBe(true);
    expect(confirmTap(h, sel, 57000)).toMatchObject({ ok: false });
    expect(h.events.filter((e) => e.type === 'CUSTOMER_CONFIRM')).toHaveLength(1);
  });
});

describe('budget may be exceeded (rule 5)', () => {
  it('marks an over-budget selection but does not block it', () => {
    const h = seededHarness();
    h.run({ command_id: h.nextCommandId(), type: 'set_budget', actor: 'customer', source: 'tap', budget_paise: 50000 });
    const sel = selectBrakeChain(h);
    expect(h.state.selections[sel]).toMatchObject({ over_budget: true, total_paise: 57000, budget_paise: 50000 });
    expect(confirmTap(h, sel, 57000).ok).toBe(true);
  });
});

describe('adversarial', () => {
  it('SPOKEN_HINT "haan" / "yes" never approves and never changes an item state', () => {
    const h = seededHarness();
    const sel = selectBrakeChain(h);
    const before = JSON.stringify(h.state.items);
    for (const transcript of ['हाँ', 'haan', 'yes', 'हाँ हाँ, पक्का', 'ஆமா']) {
      h.run({
        command_id: h.nextCommandId(),
        type: 'spoken_hint',
        actor: 'customer',
        source: 'stt',
        provider: 'sarvam/saaras:v4',
        language: transcript === 'ஆமா' ? 'ta' : 'hi',
        transcript,
        hint: 'yes',
      });
    }
    expect(JSON.stringify(h.state.items)).toBe(before);
    expect(h.state.selections[sel]?.status).toBe('ACTIVE');
    expect(h.events.some((e) => e.type === 'CUSTOMER_CONFIRM')).toBe(false);
    expect(summary(h.state).total_paise).toBe(0);
  });

  it('a spoken hint can create or replace a draft suggestion, which cannot be confirmed', () => {
    const h = seededHarness();
    const hint = (ids: string[]) =>
      h.run({
        command_id: h.nextCommandId(),
        type: 'spoken_hint',
        actor: 'customer',
        source: 'stt',
        provider: 'sarvam/saaras:v4',
        language: 'hi',
        transcript: 'ब्रेक और चेन कर दो, हॉर्न बाद में।',
        hint: 'unclear',
        proposed_item_ids: ids,
        proposed_deferred_item_ids: [h.itemId('horn')],
      });
    hint([h.itemId('brake_pad_set')]);
    const firstDraft = h.state.draft;
    hint([h.itemId('brake_pad_set'), h.itemId('chain_set')]);
    expect(h.state.draft?.draft_id).not.toBe(firstDraft?.draft_id);
    expect(h.state.draft?.total_paise).toBe(57000);
    expect(h.state.active_selection_id).toBeNull();
    expect(confirmTap(h, h.state.draft!.draft_id, 57000)).toMatchObject({ ok: false, code: 'STALE_VIEW' });
    expect(Object.values(h.state.items).every((i) => i.state === 'SENT')).toBe(true);
  });

  it('a duplicate command_id returns the original result and adds no events', () => {
    const h = seededHarness();
    const sel = selectBrakeChain(h);
    const first = confirmTap(h, sel, 57000, 'tap-1');
    const count = h.events.length;
    const again = confirmTap(h, sel, 57000, 'tap-1');
    expect(first.ok && !first.duplicate).toBe(true);
    expect(again).toMatchObject({ ok: true, duplicate: true, events: [] });
    if (again.ok && again.duplicate && first.ok) expect(again.event_ids).toEqual(first.events.map((e) => e.event_id));
    expect(h.events.length).toBe(count);
    // Even with different content, a reused id adds nothing.
    const reused = h.try({ command_id: 'tap-1', type: 'set_budget', actor: 'customer', source: 'tap', budget_paise: 1 });
    expect(reused).toMatchObject({ ok: true, duplicate: true });
    expect(h.state.budget_paise).toBeNull();
  });

  it('rejects floating-point, negative and NaN prices with INVALID_MONEY / INVALID_COMMAND', () => {
    const h = seededHarness();
    for (const price of [450.5, -1, 0.1 + 0.2]) {
      const r = h.try({ command_id: h.nextCommandId(), type: 'edit_item', actor: 'mechanic', source: 'typed', item_id: h.itemId('horn'), changes: { unit_price_paise: price } });
      expect(r).toMatchObject({ ok: false, code: 'INVALID_MONEY' });
    }
    const nan = h.try({ command_id: h.nextCommandId(), type: 'edit_item', actor: 'mechanic', source: 'typed', item_id: h.itemId('horn'), changes: { unit_price_paise: Number.NaN } });
    expect(nan.ok).toBe(false);
    const budget = h.try({ command_id: h.nextCommandId(), type: 'set_budget', actor: 'customer', source: 'tap', budget_paise: 700.25 });
    expect(budget).toMatchObject({ ok: false, code: 'INVALID_MONEY' });
    const qty = h.try({ command_id: h.nextCommandId(), type: 'edit_item', actor: 'mechanic', source: 'typed', item_id: h.itemId('horn'), changes: { qty: 0 } });
    expect(qty).toMatchObject({ ok: false, code: 'INVALID_QTY' });
  });

  it('rejects a source_phrase that is not in the transcript', () => {
    const h = seededHarness();
    const r = h.try({
      command_id: h.nextCommandId(),
      type: 'propose_item',
      actor: 'mechanic',
      source: 'llm',
      key: 'clutch_cable',
      qty: 1,
      item_origin: 'transcript',
      source_phrase: 'clutch cable romba loose',
      corrected_transcript: SEED_TRANSCRIPT,
      urgency: 'unspecified',
    });
    expect(r).toMatchObject({ ok: false, code: 'SOURCE_PHRASE_NOT_IN_TRANSCRIPT' });
  });

  it('rejects machine-proposed urgency without a phrase, or with a phrase not in the transcript', () => {
    const h = seededHarness();
    const base = { type: 'propose_item', actor: 'mechanic', source: 'llm', key: 'chain_set', qty: 1, item_origin: 'transcript', source_phrase: 'chain loose-ஆக இருக்கு', corrected_transcript: SEED_TRANSCRIPT } as const;
    expect(h.try({ ...base, command_id: h.nextCommandId(), urgency: 'urgent' })).toMatchObject({ ok: false, code: 'URGENCY_PHRASE_REQUIRED' });
    expect(h.try({ ...base, command_id: h.nextCommandId(), urgency: 'urgent', urgency_source_phrase: 'very dangerous' })).toMatchObject({
      ok: false,
      code: 'URGENCY_PHRASE_NOT_IN_TRANSCRIPT',
    });
  });

  it('commands for another case are rejected (WRONG_CASE)', () => {
    const h = seededHarness();
    expect(h.try({ command_id: h.nextCommandId(), case_id: 'other', type: 'set_budget', actor: 'customer', source: 'tap', budget_paise: 1000 })).toMatchObject({ ok: false, code: 'WRONG_CASE' });
    expect(h.state.case_id).toBe(CASE_ID);
  });
});

describe('items (rules 4, 7, 8)', () => {
  it('prices come from the rate card unless the mechanic overrides by hand', () => {
    const h = seededHarness();
    const brake = h.state.items[h.itemId('brake_pad_set')]!;
    expect([brake.unit_price_paise, brake.price_source]).toEqual([45000, 'rate_card']);
    h.run({ command_id: h.nextCommandId(), type: 'propose_item', actor: 'mechanic', source: 'typed', key: 'battery', qty: 1, unit_price_paise: 150000, item_origin: 'mechanic_manual', urgency: 'unspecified' });
    const bat = h.state.items[h.itemId('battery')]!;
    expect([bat.unit_price_paise, bat.price_source]).toEqual([150000, 'mechanic_override']);
  });
  it('an unknown key is rejected instead of inventing a price', () => {
    const h = seededHarness();
    expect(h.try({ command_id: h.nextCommandId(), type: 'propose_item', actor: 'mechanic', source: 'typed', key: 'gold_plating', qty: 1, unit_price_paise: 100, item_origin: 'mechanic_manual', urgency: 'unspecified' })).toMatchObject({ ok: false, code: 'UNKNOWN_KEY' });
  });
  it('changing the key re-prices from the rate card', () => {
    const h = seededHarness();
    h.run({ command_id: h.nextCommandId(), type: 'edit_item', actor: 'mechanic', source: 'tap', item_id: h.itemId('horn'), changes: { key: 'headlight_bulb' } });
    const it2 = h.state.items[h.state.item_order[2]!]!;
    expect([it2.key, it2.unit_price_paise, it2.price_source, it2.version, it2.label]).toEqual(['headlight_bulb', 20000, 'rate_card', 2, 'Headlight bulb']);
  });
  it('an edit that changes nothing is rejected (no silent version bumps)', () => {
    const h = seededHarness();
    expect(h.try({ command_id: h.nextCommandId(), type: 'edit_item', actor: 'mechanic', source: 'typed', item_id: h.itemId('horn'), changes: { unit_price_paise: 25000 } })).toMatchObject({ ok: true });
    expect(h.state.items[h.itemId('horn')]?.price_source).toBe('mechanic_override');
    expect(h.try({ command_id: h.nextCommandId(), type: 'edit_item', actor: 'mechanic', source: 'typed', item_id: h.itemId('horn'), changes: { unit_price_paise: 25000 } })).toMatchObject({ ok: false, code: 'NO_CHANGE' });
  });
  it('the mechanic edit carrying an old expected_version is rejected with STALE_VIEW', () => {
    const h = seededHarness();
    h.run({ command_id: h.nextCommandId(), type: 'edit_item', actor: 'mechanic', source: 'typed', item_id: h.itemId('horn'), changes: { qty: 2 } });
    expect(h.try({ command_id: h.nextCommandId(), type: 'edit_item', actor: 'mechanic', source: 'typed', item_id: h.itemId('horn'), expected_version: 1, changes: { qty: 3 } })).toMatchObject({ ok: false, code: 'STALE_VIEW' });
  });
  it('removing an approved item voids its approval; other approvals stand', () => {
    const h = seededHarness();
    const sel = selectBrakeChain(h);
    confirmTap(h, sel, 57000);
    h.run({ command_id: h.nextCommandId(), type: 'remove_item', actor: 'mechanic', source: 'tap', item_id: h.itemId('chain_set') });
    expect(states(h)).toMatchObject({ brake_pad_set: 'APPROVED', chain_set: 'REMOVED' });
    expect(summary(h.state).total_paise).toBe(45000);
    expect(h.state.voided_approvals.map((v) => v.item_id)).toEqual([h.itemId('chain_set')]);
  });
  it('a declined item cannot be selected; declining a member item stales the selection', () => {
    const h = seededHarness();
    const sel = selectBrakeChain(h);
    h.run({ command_id: h.nextCommandId(), type: 'customer_decline', actor: 'customer', source: 'tap', item_ids: [h.itemId('chain_set')] });
    expect(h.state.selections[sel]?.status).toBe('STALE');
    expect(h.try({ command_id: h.nextCommandId(), type: 'propose_selection', actor: 'customer', source: 'tap', item_ids: [h.itemId('chain_set')] })).toMatchObject({ ok: false, code: 'ITEM_STATE_INVALID' });
  });
  it('items must be sent before they can be selected', () => {
    const h = seededHarness();
    h.run({ command_id: h.nextCommandId(), type: 'propose_item', actor: 'mechanic', source: 'tap', key: 'spark_plug', qty: 1, item_origin: 'mechanic_manual', urgency: 'unspecified' });
    expect(h.try({ command_id: h.nextCommandId(), type: 'propose_selection', actor: 'customer', source: 'tap', item_ids: [h.itemId('spark_plug')] })).toMatchObject({ ok: false, code: 'ITEM_STATE_INVALID' });
  });
});

describe('case metadata and customer link bookkeeping (B2, DEC-40)', () => {
  it('open_case records the vehicle label and customer language (default hi)', () => {
    const h = new Harness();
    h.run({ command_id: 'o1', type: 'open_case', actor: 'mechanic', source: 'tap', case_id: 'c1', vehicle_label: 'Demo bike', customer_language: 'en' });
    expect([h.state.vehicle_label, h.state.customer_language]).toEqual(['Demo bike', 'en']);
    expect(seededHarness().state.customer_language).toBe('hi');
  });
  it('a link can be issued, replaced and revoked; it never touches items or selections', () => {
    const h = seededHarness();
    const before = JSON.stringify({ items: h.state.items, selections: h.state.selections });
    h.run({ command_id: 'l1', type: 'issue_link', actor: 'mechanic', source: 'tap', link_id: 'link-aaaaaaaa' });
    h.run({ command_id: 'l2', type: 'issue_link', actor: 'mechanic', source: 'tap', link_id: 'link-bbbbbbbb' });
    expect(h.events.at(-1)).toMatchObject({ type: 'LINK_ISSUED', payload: { link_id: 'link-bbbbbbbb', replaces: 'link-aaaaaaaa' } });
    h.run({ command_id: 'l3', type: 'revoke_link', actor: 'mechanic', source: 'tap' });
    expect(h.state.customer_link).toMatchObject({ link_id: 'link-bbbbbbbb', status: 'revoked' });
    expect(h.try({ command_id: 'l4', type: 'revoke_link', actor: 'mechanic', source: 'tap' })).toMatchObject({ ok: false, code: 'NO_ACTIVE_LINK' });
    expect(JSON.stringify({ items: h.state.items, selections: h.state.selections })).toBe(before);
    expect(replay(h.events)).toEqual(h.state);
  });
});

describe('decide never mutates state', () => {
  it('state is unchanged after decide, whatever the outcome', () => {
    const h = seededHarness();
    const sel = selectBrakeChain(h);
    const snapshot = JSON.stringify(h.state);
    decide(h.state, { command_id: 'x1', type: 'customer_confirm', actor: 'customer', source: 'tap', expected_selection_id: sel, expected_total_paise: 57000 }, h.deps);
    decide(h.state, { command_id: 'x2', type: 'customer_confirm', actor: 'customer', source: 'tap', expected_selection_id: sel, expected_total_paise: 1 }, h.deps);
    expect(JSON.stringify(h.state)).toBe(snapshot);
  });
});
