// Upgrade prep (DEC-203, D4): the optional `source` a voice-run request may carry. Off by default (GL_VOICE unset):
// any `source` is rejected and /api/config is unchanged. With GL_VOICE=1: only 'stt', only on the seven voice-capable
// routes, recorded as 'stt' in the ledger; a spoken price is never entered (GL-6); tap-only routes still reject it.
import { afterEach, describe, expect, it } from 'vitest';
import { cmd, customerFor, login, makeKit, newCase, seededCase, type Kit } from './test-kit.ts';
import type { MechanicView } from './view-types.ts';

const lastEvent = (kit: Kit, caseId: string) => kit.services.store.get(caseId)!.lines.at(-1)!.event as unknown as { type: string; source: string };

describe('voice source plumbing (DEC-203)', () => {
  let kit: Kit;
  afterEach(async () => kit?.close());

  it('flags off: /api/config is unchanged and every route rejects `source`', async () => {
    kit = await makeKit();
    await login(kit);
    expect((await kit.garage.get('/api/config')).body).toEqual({ liveAvailable: true, mode: 'live', sampleEnabled: false, liveDemoUrl: null });
    const v = await newCase(kit);
    const r = await kit.garage.post(`/api/cases/${v.case_id}/items`).send({ command_id: cmd(), key: 'horn', qty: 1, urgency: 'unspecified', source: 'stt' });
    expect(r.status).toBe(400);
    expect(kit.services.store.get(v.case_id)!.state.item_order).toHaveLength(0);
  });

  it('GL_VOICE=1: /api/config says so; mechanic add, accept, map and quantity edit record stt', async () => {
    kit = await makeKit({ GL_VOICE: '1', GL_DOMAIN_RO: '1', GL_TELUGU: '1' });
    await login(kit);
    expect((await kit.garage.get('/api/config')).body).toMatchObject({ voice: true, domainRo: true, telugu: true });
    const id = (await newCase(kit)).case_id;
    let r = await kit.garage.post(`/api/cases/${id}/items`).send({ command_id: cmd(), key: 'horn', qty: 1, urgency: 'unspecified', source: 'stt' });
    expect(r.status).toBe(200);
    expect(lastEvent(kit, id)).toMatchObject({ type: 'ITEM_PROPOSED', source: 'stt' });
    const item = (r.body.view as MechanicView).items[0]!;
    r = await kit.garage.patch(`/api/cases/${id}/items/${item.item_id}`).send({ command_id: cmd(), qty: 2, expected_version: item.version, source: 'stt' });
    expect(r.status).toBe(200);
    expect(lastEvent(kit, id).source).toBe('stt');
    // GL-6: no price from speech, not even with a quantity
    const n = kit.services.store.get(id)!.lines.length;
    r = await kit.garage.patch(`/api/cases/${id}/items/${item.item_id}`).send({ command_id: cmd(), qty: 3, unit_price_paise: 1, source: 'stt' });
    expect(r.status).toBe(400);
    expect(r.body.code).toBe('VOICE_QTY_ONLY');
    expect(kit.services.store.get(id)!.lines.length).toBe(n);
    // only 'stt' is accepted
    r = await kit.garage.post(`/api/cases/${id}/items`).send({ command_id: cmd(), key: 'horn', qty: 1, urgency: 'unspecified', source: 'llm' });
    expect(r.status).toBe(400);
    // findings: accept and map
    let m = (await kit.garage.post(`/api/cases/${id}/turns`).send({ command_id: cmd(), text: 'front brake pad ரொம்ப தேஞ்சிருக்கு, இதை urgent மாற்றணும்.' })).body.view as MechanicView;
    r = await kit.garage.post(`/api/cases/${id}/findings/accept`).send({ command_id: cmd(), finding_id: m.findings[0]!.finding_id, source: 'stt' });
    expect(r.status).toBe(200);
    expect(lastEvent(kit, id)).toMatchObject({ type: 'ITEM_PROPOSED', source: 'stt' });
    m = (await kit.garage.post(`/api/cases/${id}/turns`).send({ command_id: cmd(), text: 'ஏதோ ஒரு பார்ட் சத்தம் போடுது, மாற்றணும்.' })).body.view as MechanicView;
    const pending = m.findings.find((f) => f.status === 'pending');
    expect(pending, "an unknown-part finding to map").toBeDefined();
    if (pending) {
      r = await kit.garage.post(`/api/cases/${id}/findings/map`).send({ command_id: cmd(), finding_id: pending.finding_id, key: 'chain_set', source: 'stt' });
      expect(r.status).toBe(200);
      expect(lastEvent(kit, id).source).toBe('stt');
      // dismiss is tap-only: a source is rejected
      expect((await kit.garage.post(`/api/cases/${id}/findings/dismiss`).send({ command_id: cmd(), finding_id: pending.finding_id, source: 'stt' })).status).toBe(400);
    }
    // a spoken "use this" needs a speech draft
    r = await kit.garage.post(`/api/cases/${id}/turns`).send({ command_id: cmd(), text: 'typed text', source: 'stt' });
    expect(r.body.code).toBe('VOICE_NEEDS_DRAFT');
    // tap-only: send, remove, link
    expect((await kit.garage.post(`/api/cases/${id}/send`).send({ command_id: cmd(), source: 'stt' })).status).toBe(400);
    expect((await kit.garage.delete(`/api/cases/${id}/items/${item.item_id}`).send({ command_id: cmd(), source: 'stt' })).status).toBe(400);
    expect((await kit.garage.post(`/api/cases/${id}/link`).send({ command_id: cmd(), source: 'stt' })).status).toBe(400);
  });

  it('GL_VOICE=1: customer budget records stt; selection, confirm and a draftless question reject it', async () => {
    kit = await makeKit({ GL_VOICE: '1' });
    await login(kit);
    const { caseId, ids } = await seededCase(kit);
    const { customer } = await customerFor(kit, caseId);
    let r = await customer.post('/api/me/budget').send({ command_id: cmd(), amount_paise: 70000, source: 'stt' });
    expect(r.status).toBe(200);
    expect(lastEvent(kit, caseId)).toMatchObject({ type: 'BUDGET_SET', source: 'stt' });
    r = await customer.post('/api/me/questions').send({ command_id: cmd(), text: 'कितना समय लगेगा?', source: 'stt' });
    expect(r.body.code).toBe('VOICE_NEEDS_DRAFT');
    expect((await customer.post('/api/me/selection').send({ command_id: cmd(), item_ids: [ids.brake], deferred_item_ids: [], source: 'stt' })).status).toBe(400);
    expect((await customer.post('/api/me/confirm').send({ command_id: cmd(), selection_id: 'x', expected_total_paise: 1, source: 'stt' })).status).toBe(400);
  });
});
