// taps-and-stats Task D: "This job in numbers" is read from the ledger only (no estimate, no schema change).
import { describe, expect, it } from 'vitest';
import { confirmTap, seededHarness, selectBrakeChain } from '../engine/test-helpers.ts';
import { buildLines } from '../ledger/chain.ts';
import { caseStats, mmss } from './case-stats.ts';

function seeded() {
  const h = seededHarness();
  h.run({ command_id: h.nextCommandId(), type: 'set_budget', actor: 'customer', source: 'tap', budget_paise: 70000 });
  const sel = selectBrakeChain(h);
  if (!confirmTap(h, sel, 57000).ok) throw new Error('confirm failed');
  return h;
}

describe('case stats from the ledger (Task D)', () => {
  it('before any confirm: no accept-to-confirm time, no voids', () => {
    const h = seededHarness();
    const s = caseStats(buildLines(null, h.events));
    expect(s.accept_to_confirm_ms).toBeNull();
    expect(s.confirms).toBe(0);
    expect(s.approvals_voided).toBe(0);
    expect(s.garage_name).toBe('Selvam Two Wheeler Works');
  });

  it('accept-to-confirm is the first transcript item to the first confirm, by the events\' own times', () => {
    const h = seeded();
    const first = h.events.find((e) => e.type === 'ITEM_PROPOSED')!;
    const confirm = h.events.find((e) => e.type === 'CUSTOMER_CONFIRM')!;
    const s = caseStats(buildLines(null, h.events));
    expect(s.accept_to_confirm_ms).toBe(Date.parse(confirm.at) - Date.parse(first.at));
    expect(s.confirms).toBe(1);
  });

  it('counts the people\'s events by the recorded source; system events are not counted', () => {
    const h = seeded();
    const s = caseStats(buildLines(null, h.events));
    const human = h.events.filter((e) => e.actor !== 'system');
    const by = (src: string) => human.filter((e) => e.source === src).length;
    expect(s.sources).toEqual({ stt: by('stt'), tap: by('tap'), typed: by('typed'), rules: by('rules') });
    expect(s.sources.tap).toBeGreaterThan(0);
  });

  it('a price edit after the confirm is one voided approval; the new confirm re-confirms it (GL-3)', () => {
    const h = seeded();
    h.run({ command_id: h.nextCommandId(), type: 'edit_item', actor: 'mechanic', source: 'typed', item_id: h.itemId('brake_pad_set'), changes: { unit_price_paise: 48000 } });
    let s = caseStats(buildLines(null, h.events));
    expect([s.approvals_voided, s.reconfirmed]).toEqual([1, 0]);
    const [e] = h.run({ command_id: h.nextCommandId(), type: 'propose_selection', actor: 'customer', source: 'tap', item_ids: [h.itemId('brake_pad_set')] });
    if (!e || e.type !== 'SELECTION_PROPOSED' || e.payload.origin !== 'customer_tap') throw new Error('no selection');
    expect(confirmTap(h, e.payload.selection_id, 48000).ok).toBe(true);
    s = caseStats(buildLines(null, h.events));
    expect([s.approvals_voided, s.reconfirmed, s.confirms]).toEqual([1, 1, 2]);
  });

  it('a duplicated event line changes nothing', () => {
    const h = seeded();
    const lines = buildLines(null, [...h.events, h.events.at(-1)!]);
    expect(caseStats(lines)).toEqual(caseStats(buildLines(null, h.events)));
  });

  it('mm:ss', () => {
    expect(mmss(0)).toBe('00:00');
    expect(mmss(65_400)).toBe('01:05');
    expect(mmss(3_720_000)).toBe('62:00');
  });
});
