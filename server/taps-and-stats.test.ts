// taps-and-stats: the one-tap Confirm sequence (selection, then confirm with the total the Choose screen showed) relies
// only on the existing routes and their expected_total_paise check (GL-1, GL-2); and the read-only stats route.
import { afterEach, describe, expect, it } from 'vitest';
import { cmd, customerFor, ledgerLines, login, makeKit, seededCase, type Kit } from './test-kit.ts';

let kit: Kit;
afterEach(async () => kit?.close());

describe('one-tap Confirm from Choose (Task A; server unchanged)', () => {
  it('selection then confirm with the shown total approves; a different shown total is refused and nothing is approved', async () => {
    kit = await makeKit();
    await login(kit);
    const s = await seededCase(kit);
    const c = await customerFor(kit, s.caseId);
    // The customer saw ₹480 (stale) but the rate card total is ₹570: refused, the selection stays ACTIVE for Review.
    const sel = await c.customer.post('/api/me/selection').send({ command_id: cmd(), item_ids: [s.ids.brake, s.ids.chain], deferred_item_ids: [], basis: 'taps' });
    const bad = await c.customer.post('/api/me/confirm').send({ command_id: cmd(), selection_id: sel.body.view.selection.selection_id, expected_total_paise: 48000 });
    expect(bad.body.code).toBe('STALE_VIEW');
    const me = (await c.customer.get('/api/me')).body.view;
    expect(me.selection.status).toBe('ACTIVE');
    expect(me.items.every((i: { state: string }) => i.state !== 'APPROVED')).toBe(true);
    // One tap again, with the total actually shown: approved.
    const sel2 = await c.customer.post('/api/me/selection').send({ command_id: cmd(), item_ids: [s.ids.brake, s.ids.chain], deferred_item_ids: [s.ids.horn], basis: 'speech' });
    const ok = await c.customer.post('/api/me/confirm').send({ command_id: cmd(), selection_id: sel2.body.view.selection.selection_id, expected_total_paise: 57000 });
    expect(ok.status).toBe(200);
    expect(ok.body.view.selection.status).toBe('CONFIRMED');
  });
});

describe('GET /api/cases/:id/stats (Task D)', () => {
  it('garage only, read-only (no ledger line added), figures from the ledger', async () => {
    kit = await makeKit();
    await login(kit);
    const s = await seededCase(kit);
    const c = await customerFor(kit, s.caseId);
    const before = await kit.garage.get(`/api/cases/${s.caseId}/stats`);
    expect(before.status).toBe(200);
    expect(before.headers['cache-control']).toBe('no-store');
    expect(before.body.stats.accept_to_confirm_ms).toBeNull();
    const sel = await c.customer.post('/api/me/selection').send({ command_id: cmd(), item_ids: [s.ids.brake], deferred_item_ids: [] });
    await c.customer.post('/api/me/confirm').send({ command_id: cmd(), selection_id: sel.body.view.selection.selection_id, expected_total_paise: sel.body.view.selection.total_paise });
    const n = ledgerLines(kit, s.caseId);
    const after = await kit.garage.get(`/api/cases/${s.caseId}/stats`);
    expect(after.body.stats.confirms).toBe(1);
    expect(after.body.stats.sources.tap).toBeGreaterThan(0);
    expect(ledgerLines(kit, s.caseId)).toBe(n);
    // the customer session cannot read it, and an unknown case is 404
    expect([401, 403]).toContain((await c.customer.get(`/api/cases/${s.caseId}/stats`)).status);
    expect((await kit.garage.get('/api/cases/nope/stats')).status).toBe(404);
  });
});
