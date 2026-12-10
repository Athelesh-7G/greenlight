// Upgrade prep (DEC-203, D4): the optional `source` a voice-run request may carry. Off by default (GL_VOICE unset):
// any `source` is rejected and /api/config is unchanged. With GL_VOICE=1: only 'stt', only on the seven voice-capable
// routes, recorded as 'stt' in the ledger; a spoken price is never entered (GL-6); tap-only routes still reject it.
// DEC-304: every voice-sourced action now cites a commandId registered by the command-audio route.
import { afterEach, describe, expect, it } from 'vitest';
import type request from 'supertest';
import { cmd, customerFor, fakeAudio, login, makeKit, newCase, seededCase, type Kit } from './test-kit.ts';
import type { MechanicView } from './view-types.ts';

/** DEC-304: a command clip through the real command-audio route; returns the registered commandId. */
async function spoken(agent: ReturnType<typeof request.agent>, url: string, text: string): Promise<string> {
  const r = await agent.post(url).set('Content-Type', 'audio/mp4').set('X-Command-Id', cmd()).set('X-Duration-Ms', '1500').send(fakeAudio(text));
  if (r.status !== 200 || typeof r.body.commandId !== 'string') throw new Error(`command-audio ${r.status} ${JSON.stringify(r.body)}`);
  return r.body.commandId as string;
}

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

  it('GL_VOICE=1: /api/config says so; mechanic add, accept, map, quantity, dismiss and remove record stt with a registered commandId', async () => {
    kit = await makeKit({ GL_VOICE: '1', GL_DOMAIN_RO: '1', GL_TELUGU: '1' });
    await login(kit);
    expect((await kit.garage.get('/api/config')).body).toMatchObject({ voice: true, domainRo: true });
    // Lane T (DEC-367): GL_TELUGU alone no longer shows telugu: the review gate needs reviewed tables (or the dev flag).
    expect((await kit.garage.get('/api/config')).body.telugu).toBeUndefined();
    const id = (await newCase(kit)).case_id;
    const said = () => spoken(kit.garage, `/api/cases/${id}/command-audio`, 'சேர்');
    let r = await kit.garage.post(`/api/cases/${id}/items`).send({ command_id: cmd(), key: 'horn', qty: 1, urgency: 'unspecified', source: 'stt', commandId: await said() });
    expect(r.status).toBe(200);
    expect(lastEvent(kit, id)).toMatchObject({ type: 'ITEM_PROPOSED', source: 'stt' });
    const item = (r.body.view as MechanicView).items[0]!;
    r = await kit.garage.patch(`/api/cases/${id}/items/${item.item_id}`).send({ command_id: cmd(), qty: 2, expected_version: item.version, source: 'stt', commandId: await said() });
    expect(r.status).toBe(200);
    expect(lastEvent(kit, id).source).toBe('stt');
    // GL-6 (DEC-302): no price from speech, not even with a quantity
    const n = kit.services.store.get(id)!.lines.length;
    r = await kit.garage.patch(`/api/cases/${id}/items/${item.item_id}`).send({ command_id: cmd(), qty: 3, unit_price_paise: 1, source: 'stt', commandId: await said() });
    expect(r.status).toBe(400);
    expect(r.body.code).toBe('VOICE_QTY_ONLY');
    expect(kit.services.store.get(id)!.lines.length).toBe(n);
    // only 'stt' is accepted
    r = await kit.garage.post(`/api/cases/${id}/items`).send({ command_id: cmd(), key: 'horn', qty: 1, urgency: 'unspecified', source: 'llm' });
    expect(r.status).toBe(400);
    // findings: accept and map
    let m = (await kit.garage.post(`/api/cases/${id}/turns`).send({ command_id: cmd(), text: 'front brake pad ரொம்ப தேஞ்சிருக்கு, இதை urgent மாற்றணும்.' })).body.view as MechanicView;
    r = await kit.garage.post(`/api/cases/${id}/findings/accept`).send({ command_id: cmd(), finding_id: m.findings[0]!.finding_id, source: 'stt', commandId: await said() });
    expect(r.status).toBe(200);
    expect(lastEvent(kit, id)).toMatchObject({ type: 'ITEM_PROPOSED', source: 'stt' });
    m = (await kit.garage.post(`/api/cases/${id}/turns`).send({ command_id: cmd(), text: 'ஏதோ ஒரு பார்ட் சத்தம் போடுது, மாற்றணும்.' })).body.view as MechanicView;
    const pending = m.findings.find((f) => f.status === 'pending');
    expect(pending, 'an unknown-part finding to map').toBeDefined();
    r = await kit.garage.post(`/api/cases/${id}/findings/map`).send({ command_id: cmd(), finding_id: pending!.finding_id, key: 'chain_set', source: 'stt', commandId: await said() });
    expect(r.status).toBe(200);
    expect(lastEvent(kit, id).source).toBe('stt');
    // DEC-301: dismiss by voice records stt
    m = (await kit.garage.post(`/api/cases/${id}/turns`).send({ command_id: cmd(), text: 'horn work ஆகல.' })).body.view as MechanicView;
    const horn = m.findings.find((f) => f.status === 'pending' && f.key === 'horn')!;
    r = await kit.garage.post(`/api/cases/${id}/findings/dismiss`).send({ command_id: cmd(), finding_id: horn.finding_id, source: 'stt', commandId: await said() });
    expect(r.status).toBe(200);
    expect(lastEvent(kit, id)).toMatchObject({ type: 'FINDING_DISMISSED', source: 'stt' });
    // a spoken "use this" needs a speech draft
    r = await kit.garage.post(`/api/cases/${id}/turns`).send({ command_id: cmd(), text: 'typed text', source: 'stt', commandId: await said() });
    expect(r.body.code).toBe('VOICE_NEEDS_DRAFT');
    // DEC-301: remove by voice records stt
    r = await kit.garage.delete(`/api/cases/${id}/items/${item.item_id}`).send({ command_id: cmd(), source: 'stt', commandId: await said() });
    expect(r.status).toBe(200);
    expect(lastEvent(kit, id)).toMatchObject({ type: 'ITEM_REMOVED', source: 'stt' });
    // DEC-303: send and link are taps
    expect((await kit.garage.post(`/api/cases/${id}/send`).send({ command_id: cmd(), source: 'stt' })).body.code).toBe('VOICE_TAP_ONLY');
    expect((await kit.garage.post(`/api/cases/${id}/link`).send({ command_id: cmd(), source: 'stt' })).body.code).toBe('VOICE_TAP_ONLY');
  });

  it('GL_VOICE=1: customer budget records stt with a commandId; question, selection and confirm are taps (DEC-303)', async () => {
    kit = await makeKit({ GL_VOICE: '1' });
    await login(kit);
    const { caseId, ids } = await seededCase(kit);
    const { customer } = await customerFor(kit, caseId);
    const commandId = await spoken(customer, '/api/me/command-audio', 'मेरा बजट सात सौ रुपये');
    let r = await customer.post('/api/me/budget').send({ command_id: cmd(), amount_paise: 70000, source: 'stt', commandId });
    expect(r.status).toBe(200);
    expect(lastEvent(kit, caseId)).toMatchObject({ type: 'BUDGET_SET', source: 'stt' });
    r = await customer.post('/api/me/questions').send({ command_id: cmd(), text: 'कितना समय लगेगा?', source: 'stt' });
    expect(r.status).toBe(400);
    expect(r.body.code).toBe('VOICE_TAP_ONLY');
    expect((await customer.post('/api/me/selection').send({ command_id: cmd(), item_ids: [ids.brake], deferred_item_ids: [], source: 'stt' })).body.code).toBe('VOICE_TAP_ONLY');
    expect((await customer.post('/api/me/confirm').send({ command_id: cmd(), selection_id: 'x', expected_total_paise: 1, source: 'stt' })).body.code).toBe('VOICE_TAP_ONLY');
  });
});
