// Consent rules and idempotency over HTTP (GL-1, GL-2, GL-4, GL-14, B2 A2).
import { afterEach, describe, expect, it } from 'vitest';
import { cmd, customerFor, ledgerLines, login, makeKit, newCase, seededCase, type Kit } from './test-kit.ts';

let kit: Kit;
afterEach(async () => kit?.close());

async function reviewing(k: Kit) {
  const s = await seededCase(k);
  const c = await customerFor(k, s.caseId);
  const sel = await c.customer.post('/api/me/selection').send({ command_id: cmd(), item_ids: [s.ids.brake, s.ids.chain], deferred_item_ids: [s.ids.horn] });
  return { ...s, ...c, selectionId: sel.body.view.selection.selection_id as string };
}

describe('confirm over HTTP (GL-1, GL-4)', () => {
  it('rejects a stale selection_id, a wrong expected_total and an edited item', async () => {
    kit = await makeKit();
    await login(kit);
    const r = await reviewing(kit);
    expect((await r.customer.post('/api/me/confirm').send({ command_id: cmd(), selection_id: 'not-the-one', expected_total_paise: 57000 })).body.code).toBe('STALE_VIEW');
    expect((await r.customer.post('/api/me/confirm').send({ command_id: cmd(), selection_id: r.selectionId, expected_total_paise: 57001 })).body.code).toBe('STALE_VIEW');
    await kit.garage.patch(`/api/cases/${r.caseId}/items/${r.ids.chain}`).send({ command_id: cmd(), qty: 2 });
    const res = await r.customer.post('/api/me/confirm').send({ command_id: cmd(), selection_id: r.selectionId, expected_total_paise: 57000 });
    expect(res.status).toBe(409);
    expect(Object.values(kit.services.store.get(r.caseId)!.state.items).some((i) => i.state === 'APPROVED')).toBe(false);
  });

  it('two simultaneous confirms yield exactly one CUSTOMER_CONFIRM', async () => {
    kit = await makeKit();
    await login(kit);
    const r = await reviewing(kit);
    const [a, b] = await Promise.all([
      r.customer.post('/api/me/confirm').send({ command_id: cmd(), selection_id: r.selectionId, expected_total_paise: 57000 }),
      r.customer.post('/api/me/confirm').send({ command_id: cmd(), selection_id: r.selectionId, expected_total_paise: 57000 }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect(kit.services.store.get(r.caseId)!.lines.filter((l) => l.event.type === 'CUSTOMER_CONFIRM')).toHaveLength(1);
  });

  it('no route can set an item state or an approval directly (strict bodies)', async () => {
    kit = await makeKit();
    await login(kit);
    const r = await reviewing(kit);
    const before = ledgerLines(kit, r.caseId);
    const attempts = [
      kit.garage.patch(`/api/cases/${r.caseId}/items/${r.ids.brake}`).send({ command_id: cmd(), state: 'APPROVED' }),
      kit.garage.post(`/api/cases/${r.caseId}/items`).send({ command_id: cmd(), key: 'horn', qty: 1, urgency: 'unspecified', state: 'APPROVED' }),
      kit.garage.post(`/api/cases/${r.caseId}/send`).send({ command_id: cmd(), item_ids: [r.ids.brake], approve: true }),
      r.customer.post('/api/me/selection').send({ command_id: cmd(), item_ids: [r.ids.brake], deferred_item_ids: [], status: 'CONFIRMED' }),
      r.customer.post('/api/me/confirm').send({ command_id: cmd(), selection_id: r.selectionId, expected_total_paise: 57000, source: 'stt' }),
      r.customer.post('/api/me/budget').send({ command_id: cmd(), amount_paise: 70000, approved: true }),
      kit.garage.post(`/api/cases/${r.caseId}/confirm`).send({ command_id: cmd(), selection_id: r.selectionId, expected_total_paise: 57000 }),
      kit.garage.post(`/api/cases/${r.caseId}/command`).send({ command_id: cmd(), type: 'customer_confirm' }),
    ];
    for (const a of await Promise.all(attempts)) expect([400, 404]).toContain(a.status);
    expect(ledgerLines(kit, r.caseId)).toBe(before);
    expect(Object.values(kit.services.store.get(r.caseId)!.state.items).every((i) => i.state === 'SENT')).toBe(true);
  });

  it('rejects floating-point or negative prices and budgets', async () => {
    kit = await makeKit();
    await login(kit);
    const r = await reviewing(kit);
    expect((await kit.garage.patch(`/api/cases/${r.caseId}/items/${r.ids.horn}`).send({ command_id: cmd(), unit_price_paise: 250.5 })).status).toBe(400);
    expect((await kit.garage.patch(`/api/cases/${r.caseId}/items/${r.ids.horn}`).send({ command_id: cmd(), unit_price_paise: -1 })).status).toBe(400);
    expect((await r.customer.post('/api/me/budget').send({ command_id: cmd(), amount_paise: 700.5 })).status).toBe(400);
  });
});

describe('idempotency on every state-changing endpoint (A2, GL-14)', () => {
  it('missing command_id -> 400 MISSING_COMMAND_ID; a repeated command_id adds no ledger line', async () => {
    kit = await makeKit();
    await login(kit);
    const v = await newCase(kit);
    const caseId = v.case_id;
    const g = kit.garage;

    // create case
    const createBody = { vehicle_label: 'Bike 2', customer_language: 'hi' };
    expect((await g.post('/api/cases').send(createBody)).body.code).toBe('MISSING_COMMAND_ID');
    const createId = cmd();
    const c1 = await g.post('/api/cases').send({ ...createBody, command_id: createId });
    const c2 = await g.post('/api/cases').send({ ...createBody, command_id: createId });
    expect(c2.body.case_id).toBe(c1.body.case_id);
    expect(c2.body.duplicate).toBe(true);
    expect((await g.get('/api/cases')).body.cases).toHaveLength(2);

    type Step = { name: string; send: (body: Record<string, unknown>) => Promise<{ status: number; body: Record<string, unknown> }> ; body: Record<string, unknown>; ledger: boolean };
    const itemId = async () => (await g.get(`/api/cases/${caseId}`)).body.view.items[0].item_id as string;
    await g.post(`/api/cases/${caseId}/items`).send({ command_id: cmd(), key: 'horn', qty: 1, urgency: 'unspecified' });
    const item = await itemId();
    const steps: Step[] = [
      { name: 'add item', send: (b) => g.post(`/api/cases/${caseId}/items`).send(b), body: { key: 'chain_set', qty: 1, urgency: 'unspecified' }, ledger: true },
      { name: 'edit item', send: (b) => g.patch(`/api/cases/${caseId}/items/${item}`).send(b), body: { qty: 2 }, ledger: true },
      { name: 'send', send: (b) => g.post(`/api/cases/${caseId}/send`).send(b), body: {}, ledger: true },
      { name: 'create link', send: (b) => g.post(`/api/cases/${caseId}/link`).send(b), body: {}, ledger: true },
      { name: 'revoke link', send: (b) => g.delete(`/api/cases/${caseId}/link`).send(b), body: {}, ledger: true },
    ];
    for (const s of steps) {
      const missing = await s.send(s.body);
      expect(missing.status, `${s.name} without command_id`).toBe(400);
      expect(missing.body.code, s.name).toBe('MISSING_COMMAND_ID');
      const id = cmd();
      const first = await s.send({ ...s.body, command_id: id });
      expect(first.status, `${s.name}: ${JSON.stringify(first.body)}`).toBe(200);
      const lines = ledgerLines(kit, caseId);
      const again = await s.send({ ...s.body, command_id: id });
      expect(again.status, s.name).toBe(200);
      expect(again.body.duplicate, s.name).toBe(true);
      expect(ledgerLines(kit, caseId), s.name).toBe(lines);
    }
    // A repeated link command never re-shows a URL (only the hash is stored).
    // Customer endpoints: budget, selection, confirm.
    const link = await g.post(`/api/cases/${caseId}/link`).send({ command_id: cmd() });
    const token = (link.body.link_url as string).split('/c/')[1]!;
    const { default: request } = await import('supertest');
    const customer = request.agent(kit.app);
    await customer.get(`/c/${token}`);
    const me = (await customer.get('/api/me')).body.view;
    const sent = me.items.filter((i: { selectable: boolean }) => i.selectable).map((i: { item_id: string }) => i.item_id);
    const custSteps: Step[] = [
      { name: 'budget', send: (b) => customer.post('/api/me/budget').send(b), body: { amount_paise: 70000 }, ledger: true },
      { name: 'selection', send: (b) => customer.post('/api/me/selection').send(b), body: { item_ids: [sent[0]], deferred_item_ids: [] }, ledger: true },
    ];
    for (const s of custSteps) {
      expect((await s.send(s.body)).body.code, s.name).toBe('MISSING_COMMAND_ID');
      const id = cmd();
      await s.send({ ...s.body, command_id: id });
      const lines = ledgerLines(kit, caseId);
      const again = await s.send({ ...s.body, command_id: id });
      expect(again.body.duplicate, s.name).toBe(true);
      expect(ledgerLines(kit, caseId), s.name).toBe(lines);
    }
    const sel = (await customer.get('/api/me')).body.view.selection;
    const confirmBody = { selection_id: sel.selection_id, expected_total_paise: sel.total_paise };
    expect((await customer.post('/api/me/confirm').send(confirmBody)).body.code).toBe('MISSING_COMMAND_ID');
    const confirmId = cmd();
    expect((await customer.post('/api/me/confirm').send({ ...confirmBody, command_id: confirmId })).status).toBe(200);
    const lines = ledgerLines(kit, caseId);
    const dup = await customer.post('/api/me/confirm').send({ ...confirmBody, command_id: confirmId });
    expect([dup.status, dup.body.duplicate]).toEqual([200, true]);
    expect(ledgerLines(kit, caseId)).toBe(lines);

    // remove item and delete case
    expect((await g.delete(`/api/cases/${caseId}/items/${item}`).send({})).body.code).toBe('MISSING_COMMAND_ID');
    const removeId = cmd();
    await g.delete(`/api/cases/${caseId}/items/${item}`).send({ command_id: removeId });
    const afterRemove = ledgerLines(kit, caseId);
    expect((await g.delete(`/api/cases/${caseId}/items/${item}`).send({ command_id: removeId })).body.duplicate).toBe(true);
    expect(ledgerLines(kit, caseId)).toBe(afterRemove);
    expect((await g.delete(`/api/cases/${caseId}`).send({})).body.code).toBe('MISSING_COMMAND_ID');
    const delId = cmd();
    expect((await g.delete(`/api/cases/${caseId}`).send({ command_id: delId })).status).toBe(200);
    const delAgain = await g.delete(`/api/cases/${caseId}`).send({ command_id: delId });
    expect([delAgain.status, delAgain.body.duplicate]).toEqual([200, true]);
    expect((await g.delete(`/api/cases/${caseId}`).send({ command_id: cmd() })).status).toBe(404);
  });
});
