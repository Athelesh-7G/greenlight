// B1 voice rework, server side: the command registry (DEC-304), urgency by voice through a recorded command turn
// (DEC-300, GL-10), stt on remove/dismiss (DEC-301), GL-6 unchanged (DEC-302) and the tap-only policy v2 (DEC-303).
import type request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { CommandRegistry, COMMAND_MAX_ENTRIES, COMMAND_TTL_MS } from './command-registry.ts';
import { cmd, customerFor, fakeAudio, ledgerLines, login, makeKit, newCase, seededCase, PASSCODE, type Kit } from './test-kit.ts';
import type { MechanicView } from './view-types.ts';

type Agent = ReturnType<typeof request.agent>;
const DICTATED = 'Brake pad தேஞ்சிருக்கு. Horn வேலை செய்யல. Chain loose-ஆ இருக்கு.';

async function spoken(agent: Agent, url: string, text: string): Promise<string> {
  const r = await agent.post(url).set('Content-Type', 'audio/mp4').set('X-Command-Id', cmd()).set('X-Duration-Ms', '1500').send(fakeAudio(text));
  if (r.status !== 200 || typeof r.body.commandId !== 'string') throw new Error(`command-audio ${r.status} ${JSON.stringify(r.body)}`);
  return r.body.commandId as string;
}
const events = (kit: Kit, caseId: string) => kit.services.store.get(caseId)!.lines.map((l) => l.event as unknown as { type: string; source: string; payload: Record<string, unknown> });

describe('DEC-304: CommandRegistry', () => {
  it('binds a commandId to its session and role, and forgets it after 5 minutes', () => {
    let now = 0;
    const reg = new CommandRegistry(() => now);
    const id = reg.issue('m:c1', 'mechanic', 'அடுத்து');
    expect(reg.lookup(id, 'm:c1', 'mechanic')?.transcript).toBe('அடுத்து');
    expect(reg.lookup(id, 'm:c2', 'mechanic')).toBeNull();
    expect(reg.lookup(id, 'm:c1', 'customer')).toBeNull();
    expect(reg.lookup('nope', 'm:c1', 'mechanic')).toBeNull();
    expect(reg.lookup(undefined, 'm:c1', 'mechanic')).toBeNull();
    now = COMMAND_TTL_MS;
    expect(reg.lookup(id, 'm:c1', 'mechanic')).not.toBeNull();
    now = COMMAND_TTL_MS + 1;
    expect(reg.lookup(id, 'm:c1', 'mechanic')).toBeNull();
  });

  it(`keeps at most ${COMMAND_MAX_ENTRIES} entries and evicts the oldest`, () => {
    let n = 0;
    const reg = new CommandRegistry(() => 0, () => `id${++n}`);
    for (let i = 0; i < COMMAND_MAX_ENTRIES + 5; i += 1) reg.issue('m:c', 'mechanic', `t${i}`);
    expect(reg.size).toBe(COMMAND_MAX_ENTRIES);
    expect(reg.lookup('id1', 'm:c', 'mechanic')).toBeNull();
    expect(reg.lookup('id5', 'm:c', 'mechanic')).toBeNull();
    expect(reg.lookup('id6', 'm:c', 'mechanic')?.transcript).toBe('t5');
  });
});

describe('DEC-304: voice actions cite a registered commandId', () => {
  let kit: Kit;
  afterEach(async () => kit?.close());

  it('409 VOICE_COMMAND_UNKNOWN for a missing, unknown, other-case or other-role commandId; nothing is written', async () => {
    kit = await makeKit({ GL_VOICE: '1' });
    await login(kit);
    const { caseId } = await seededCase(kit);
    const other = (await newCase(kit, 'Other bike')).case_id;
    const { customer } = await customerFor(kit, caseId);
    const otherCase = await spoken(kit.garage, `/api/cases/${other}/command-audio`, 'சேர்');
    const customerId = await spoken(customer, '/api/me/command-audio', 'मेरा बजट सात सौ');
    const mechanicId = await spoken(kit.garage, `/api/cases/${caseId}/command-audio`, 'சேர்');
    const before = ledgerLines(kit, caseId);
    const add = (commandId?: string) => kit.garage.post(`/api/cases/${caseId}/items`).send({ command_id: cmd(), key: 'engine_oil', qty: 1, urgency: 'unspecified', source: 'stt', ...(commandId ? { commandId } : {}) });
    for (const bad of [undefined, 'not-a-command', otherCase, customerId]) {
      const r = await add(bad);
      expect(r.status).toBe(409);
      expect(r.body.code).toBe('VOICE_COMMAND_UNKNOWN');
      expect(r.body.message).toMatch(/Say it again, or tap/);
    }
    // a mechanic command cannot drive a customer action (role), and the transcript is never taken from a body
    const asCustomer = await customer.post('/api/me/budget').send({ command_id: cmd(), amount_paise: 70000, source: 'stt', commandId: mechanicId });
    expect(asCustomer.body.code).toBe('VOICE_COMMAND_UNKNOWN');
    const withText = await kit.garage.post(`/api/cases/${caseId}/items`).send({ command_id: cmd(), key: 'engine_oil', qty: 1, urgency: 'urgent', source: 'stt', commandId: mechanicId, transcript: 'அவசரம்' });
    expect(withText.status).toBe(400);
    expect(withText.body.code).toBe('INVALID_REQUEST');
    // a commandId without a voice source is refused rather than ignored
    const noSource = await kit.garage.post(`/api/cases/${caseId}/items`).send({ command_id: cmd(), key: 'engine_oil', qty: 1, urgency: 'unspecified', commandId: mechanicId });
    expect(noSource.body.code).toBe('VOICE_SOURCE_REQUIRED');
    expect(ledgerLines(kit, caseId)).toBe(before);
    // the right one works
    expect((await add(mechanicId)).status).toBe(200);
  });

  it('another customer session cannot cite a customer commandId', async () => {
    kit = await makeKit({ GL_VOICE: '1' });
    await login(kit);
    const { caseId } = await seededCase(kit);
    const first = await customerFor(kit, caseId);
    const commandId = await spoken(first.customer, '/api/me/command-audio', 'मेरा बजट सात सौ');
    const second = await customerFor(kit, caseId); // a new link: a different customer cookie on the same case
    const r = await second.customer.post('/api/me/budget').send({ command_id: cmd(), amount_paise: 70000, source: 'stt', commandId });
    expect(r.body.code).toBe('VOICE_COMMAND_UNKNOWN');
  });

  it('flag off: commandId is not accepted anywhere (strict bodies, unchanged routes)', async () => {
    kit = await makeKit();
    await login(kit);
    const id = (await newCase(kit)).case_id;
    const r = await kit.garage.post(`/api/cases/${id}/items`).send({ command_id: cmd(), key: 'horn', qty: 1, urgency: 'unspecified', commandId: 'x' });
    expect(r.status).toBe(400);
    expect(r.body.code).toBe('INVALID_REQUEST');
    expect((await kit.garage.post(`/api/cases/${id}/send`).send({ command_id: cmd(), source: 'stt' })).body.code).toBe('INVALID_REQUEST');
  });
});

describe('DEC-300 / GL-10: urgency by voice is recorded from the command words', () => {
  let kit: Kit;
  afterEach(async () => kit?.close());

  it('hands-on case: dictation without an urgency word, then "பிரேக் பேட் அவசரம் ரெண்டு எடுத்துக்கோ" accepts urgent x2', async () => {
    kit = await makeKit({ GL_VOICE: '1' });
    await login(kit);
    const id = (await newCase(kit)).case_id;
    const m = (await kit.garage.post(`/api/cases/${id}/turns`).send({ command_id: cmd(), text: DICTATED })).body.view as MechanicView;
    const brake = m.findings.find((f) => f.key === 'brake_pad_set')!;
    expect(brake.urgency).toBe('unspecified');
    const transcript = 'பிரேக் பேட் அவசரம் ரெண்டு எடுத்துக்கோ';
    const commandId = await spoken(kit.garage, `/api/cases/${id}/command-audio`, transcript);
    const r = await kit.garage.post(`/api/cases/${id}/findings/accept`).send({ command_id: cmd(), finding_id: brake.finding_id, urgency: 'urgent', qty: 2, source: 'stt', commandId });
    expect(r.status).toBe(200);
    const [turn, proposed] = events(kit, id).slice(-2);
    expect(turn).toMatchObject({ type: 'MECHANIC_TURN', source: 'stt', payload: { turn_id: `vc-${commandId}`, corrected_transcript: transcript, original_transcript: transcript } });
    expect(proposed).toMatchObject({ type: 'ITEM_PROPOSED', source: 'stt' });
    expect(proposed!.payload['item']).toMatchObject({ key: 'brake_pad_set', qty: 2, urgency: 'urgent', urgency_source: 'mechanic_command', urgency_source_phrase: 'அவசரம்', urgency_turn_id: `vc-${commandId}`, source_phrase: brake.text, corrected_transcript: DICTATED });
    // the command turn is evidence, not dictation: no findings from it, not in the transcript list
    const view = r.body.view as MechanicView;
    expect(view.findings.some((f) => f.turn_id === `vc-${commandId}`)).toBe(false);
    expect(view.turns.map((t) => t.turn_id)).not.toContain(`vc-${commandId}`);
    expect(view.items.find((i) => i.key === 'brake_pad_set')).toMatchObject({ urgency: 'urgent', urgency_source: 'mechanic_command' });
  });

  it('the same command reused for a second action records the command turn once', async () => {
    kit = await makeKit({ GL_VOICE: '1' });
    await login(kit);
    const id = (await newCase(kit)).case_id;
    const commandId = await spoken(kit.garage, `/api/cases/${id}/command-audio`, 'horn, chain set அப்புறம் போடு');
    for (const key of ['horn', 'chain_set']) {
      const r = await kit.garage.post(`/api/cases/${id}/items`).send({ command_id: cmd(), key, qty: 1, urgency: 'can_wait', source: 'stt', commandId });
      expect(r.status).toBe(200);
    }
    expect(events(kit, id).filter((e) => e.type === 'MECHANIC_TURN')).toHaveLength(1);
    expect(events(kit, id).filter((e) => e.type === 'ITEM_PROPOSED').map((e) => (e.payload['item'] as { urgency_source: string }).urgency_source)).toEqual(['mechanic_command', 'mechanic_command']);
  });

  it('PATCH urgency by voice; an urgency the command did not say is refused with nothing written', async () => {
    kit = await makeKit({ GL_VOICE: '1' });
    await login(kit);
    const { caseId, ids } = await seededCase(kit);
    const v = kit.services.store.get(caseId)!.state.items[ids.chain]!;
    const before = ledgerLines(kit, caseId);
    const silent = await spoken(kit.garage, `/api/cases/${caseId}/command-audio`, 'chain set');
    let r = await kit.garage.patch(`/api/cases/${caseId}/items/${ids.chain}`).send({ command_id: cmd(), urgency: 'urgent', expected_version: v.version, source: 'stt', commandId: silent });
    expect(r.status).toBe(409);
    expect(r.body.code).toBe('VOICE_URGENCY_NOT_SAID');
    const negated = await spoken(kit.garage, `/api/cases/${caseId}/command-audio`, 'chain அவசரம் இல்லை');
    r = await kit.garage.patch(`/api/cases/${caseId}/items/${ids.chain}`).send({ command_id: cmd(), urgency: 'urgent', source: 'stt', commandId: negated });
    expect(r.body.code).toBe('VOICE_URGENCY_NOT_SAID');
    const opposite = await spoken(kit.garage, `/api/cases/${caseId}/command-audio`, 'chain அப்புறம் பார்க்கலாம்');
    r = await kit.garage.patch(`/api/cases/${caseId}/items/${ids.chain}`).send({ command_id: cmd(), urgency: 'urgent', source: 'stt', commandId: opposite });
    expect(r.body.code).toBe('VOICE_URGENCY_NOT_SAID');
    expect(ledgerLines(kit, caseId)).toBe(before);
    const said = await spoken(kit.garage, `/api/cases/${caseId}/command-audio`, 'Chain urgent.');
    r = await kit.garage.patch(`/api/cases/${caseId}/items/${ids.chain}`).send({ command_id: cmd(), urgency: 'urgent', expected_version: v.version, source: 'stt', commandId: said });
    expect(r.status).toBe(200);
    const last = events(kit, caseId).at(-1)!;
    expect(last).toMatchObject({ type: 'ITEM_EDITED', source: 'stt', payload: { changes: { urgency: 'urgent', urgency_source: 'mechanic_command', urgency_source_phrase: 'urgent', urgency_turn_id: `vc-${said}` } } });
  });

  it('apply-reason accepts a voice source only with a registered commandId', async () => {
    kit = await makeKit({ GL_VOICE: '1' });
    await login(kit);
    const { caseId, ids } = await seededCase(kit);
    const url = `/api/cases/${caseId}/items/${ids.brake}/reason/apply`;
    expect((await kit.garage.post(url).send({ command_id: cmd(), preview_id: 'p1', source: 'stt' })).body.code).toBe('VOICE_COMMAND_UNKNOWN');
    const commandId = await spoken(kit.garage, `/api/cases/${caseId}/command-audio`, 'இந்த translation போடு');
    const r = await kit.garage.post(url).send({ command_id: cmd(), preview_id: 'p1', source: 'stt', commandId });
    expect(r.body.code).not.toBe('VOICE_COMMAND_UNKNOWN');
    expect(r.body.code).not.toBe('INVALID_REQUEST');
  });
});

describe('DEC-303: tap-only policy v2 (server refuses source stt)', () => {
  let kit: Kit;
  afterEach(async () => kit?.close());

  const routes: ReadonlyArray<readonly [string, 'garage' | 'customer', 'post' | 'delete', (c: string) => string, Record<string, unknown>]> = [
    ['login', 'garage', 'post', () => '/api/garage/login', { passcode: PASSCODE }],
    ['garage logout', 'garage', 'post', () => '/api/garage/logout', {}],
    ['send items to customer', 'garage', 'post', (c) => `/api/cases/${c}/send`, { command_id: 'x1' }],
    ['send answer to customer', 'garage', 'post', (c) => `/api/cases/${c}/answers`, { command_id: 'x2' }],
    ['issue customer link', 'garage', 'post', (c) => `/api/cases/${c}/link`, { command_id: 'x3' }],
    ['revoke customer link', 'garage', 'delete', (c) => `/api/cases/${c}/link`, { command_id: 'x4' }],
    ['delete case', 'garage', 'delete', (c) => `/api/cases/${c}`, { command_id: 'x5' }],
    ['customer logout', 'customer', 'post', () => '/api/me/logout', {}],
    ['customer confirm', 'customer', 'post', () => '/api/me/confirm', { command_id: 'x6', selection_id: 's', expected_total_paise: 1 }],
    ['submit selection', 'customer', 'post', () => '/api/me/selection', { command_id: 'x7', item_ids: [], deferred_item_ids: [] }],
    ['send question', 'customer', 'post', () => '/api/me/questions', { command_id: 'x8', text: 'कितना समय?' }],
  ];

  it.each(routes)('%s: 400 VOICE_TAP_ONLY for source stt, nothing written', async (_name, who, method, path, extra) => {
    kit = await makeKit({ GL_VOICE: '1' });
    await login(kit);
    const { caseId } = await seededCase(kit);
    const { customer } = await customerFor(kit, caseId);
    const agent = who === 'garage' ? kit.garage : customer;
    const commandId = who === 'garage' ? await spoken(kit.garage, `/api/cases/${caseId}/command-audio`, 'அனுப்பு') : await spoken(customer, '/api/me/command-audio', 'भेजो');
    const before = ledgerLines(kit, caseId);
    const r = await agent[method](path(caseId)).send({ ...extra, source: 'stt', commandId });
    expect(r.status).toBe(400);
    expect(r.body.code).toBe('VOICE_TAP_ONLY');
    expect(ledgerLines(kit, caseId)).toBe(before);
    expect(kit.services.store.get(caseId)).toBeDefined();
  });

  it('customer Decline has no route (D4: not built)', async () => {
    kit = await makeKit({ GL_VOICE: '1' });
    await login(kit);
    const { caseId, ids } = await seededCase(kit);
    const { customer } = await customerFor(kit, caseId);
    const before = ledgerLines(kit, caseId);
    const r = await customer.post('/api/me/decline').send({ command_id: cmd(), item_ids: [ids.horn] });
    expect(r.status).toBeGreaterThanOrEqual(400);
    expect(ledgerLines(kit, caseId)).toBe(before);
    expect(kit.services.store.get(caseId)!.state.items[ids.horn]!.state).not.toBe('DECLINED');
  });
});
