// Lane A (DEC-203): the voice-command routes. Transcript only; the ledger is never written (not even a fault line);
// the existing auth applies; the routes exist only with GL_VOICE=1.
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { cmd, customerFor, fakeAudio, ledgerLines, login, makeKit, seededCase, type Kit } from './test-kit.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const upload = (agent: ReturnType<typeof request.agent>, url: string, text: string) =>
  agent.post(url).set('Content-Type', 'audio/mp4').set('X-Command-Id', cmd()).set('X-Duration-Ms', '1500').send(fakeAudio(text));

describe('voice command routes (DEC-203)', () => {
  let kit: Kit;
  afterEach(async () => kit?.close());

  it('flag off: the routes do not exist', async () => {
    kit = await makeKit();
    await login(kit);
    const { caseId } = await seededCase(kit);
    const r = await upload(kit.garage, `/api/cases/${caseId}/command-audio`, 'அடுத்து');
    expect(r.status).toBe(404);
  });

  it('GL_VOICE=1: mechanic and customer get {transcript, commandId} only (DEC-304); no ledger line; auth applies', async () => {
    kit = await makeKit({ GL_VOICE: '1' });
    await login(kit);
    const { caseId } = await seededCase(kit);
    const { customer } = await customerFor(kit, caseId);
    const before = ledgerLines(kit, caseId);

    const m = await upload(kit.garage, `/api/cases/${caseId}/command-audio`, 'பிரேக் பேட் சேர்');
    expect(m.status).toBe(200);
    expect(m.body).toEqual({ transcript: 'பிரேக் பேட் சேர்', commandId: expect.stringMatching(UUID) });

    const c = await upload(customer, '/api/me/command-audio', 'फिर से सुनाओ');
    expect(c.status).toBe(200);
    expect(c.body).toEqual({ transcript: 'फिर से सुनाओ', commandId: expect.stringMatching(UUID) });

    const lex = await kit.garage.get(`/api/cases/${caseId}/command-lexicon`);
    expect(lex.status).toBe(200);
    expect(lex.body.items.find((i: { key: string }) => i.key === 'brake_pad_set').names).toContain('brake pad');
    const me = await customer.get('/api/me/command-lexicon');
    expect(me.body.items.map((i: { key: string }) => i.key).sort()).toEqual(['brake_pad_set', 'chain_set', 'horn']);
    expect(ledgerLines(kit, caseId)).toBe(before);

    // auth: no garage session, no customer cookie
    const anon = request.agent(kit.app);
    expect((await upload(anon, `/api/cases/${caseId}/command-audio`, 'x')).status).toBe(401);
    expect((await upload(anon, '/api/me/command-audio', 'x')).status).toBe(401);
    expect((await anon.get(`/api/cases/${caseId}/command-lexicon`)).status).toBe(401);
    // a customer browser cannot use the garage route
    expect((await upload(customer, `/api/cases/${caseId}/command-audio`, 'x')).status).toBe(403);
    // a long clip is not a command
    const long = await kit.garage.post(`/api/cases/${caseId}/command-audio`).set('Content-Type', 'audio/mp4').set('X-Command-Id', cmd()).set('X-Duration-Ms', '20000').send(fakeAudio('x'));
    expect(long.body.code).toBe('TOO_LONG');
    expect(ledgerLines(kit, caseId)).toBe(before);
  });

  it('GL_VOICE=1: a provider failure writes nothing to the ledger', async () => {
    let failNow = false;
    const { stubStt } = await import('./test-kit.ts');
    kit = await makeKit({ GL_VOICE: '1' }, { stt: stubStt({ fail: () => (failNow ? new Error('boom') : null) }) });
    await login(kit);
    const { caseId } = await seededCase(kit);
    const before = ledgerLines(kit, caseId);
    failNow = true;
    const r = await upload(kit.garage, `/api/cases/${caseId}/command-audio`, 'அடுத்து');
    expect(r.status).toBeGreaterThanOrEqual(400);
    expect(ledgerLines(kit, caseId)).toBe(before);
  });

  it('GL_VOICE=1: an unauthenticated POST to each command-audio route is refused exactly like the other routes (shared guards)', async () => {
    kit = await makeKit({ GL_VOICE: '1' });
    await login(kit);
    const { caseId } = await seededCase(kit);
    const anon = request.agent(kit.app);
    // garage side: same status and body as an existing garage upload route
    const garageVoice = await upload(anon, `/api/cases/${caseId}/command-audio`, 'x');
    const garageTurn = await anon.post(`/api/cases/${caseId}/turns/audio`).set('Content-Type', 'audio/mp4').set('X-Command-Id', cmd()).set('X-Duration-Ms', '1500').send(fakeAudio('x'));
    expect(garageVoice.status).toBe(401);
    expect({ status: garageVoice.status, body: garageVoice.body }).toEqual({ status: garageTurn.status, body: garageTurn.body });
    // customer side: same status and body as an existing customer upload route
    const meVoice = await upload(anon, '/api/me/command-audio', 'x');
    const meQuestion = await anon.post('/api/me/turns/audio').set('Content-Type', 'audio/mp4').set('X-Command-Id', cmd()).set('X-Duration-Ms', '1500').send(fakeAudio('x'));
    expect(meVoice.status).toBe(401);
    expect({ status: meVoice.status, body: meVoice.body }).toEqual({ status: meQuestion.status, body: meQuestion.body });
  });

  it('GL_VOICE=1: a mechanic command clip makes ONE speech call; a dictation turn still makes two (stub)', async () => {
    const { stubStt } = await import('./test-kit.ts');
    const stt = stubStt();
    kit = await makeKit({ GL_VOICE: '1' }, { stt });
    await login(kit);
    const { caseId } = await seededCase(kit);
    const before = stt.calls.length;
    const r = await upload(kit.garage, `/api/cases/${caseId}/command-audio`, 'அடுத்து');
    expect(r.status).toBe(200);
    expect(stt.calls.length - before).toBe(1);
    const mid = stt.calls.length;
    const turn = await kit.garage.post(`/api/cases/${caseId}/turns/audio`).set('Content-Type', 'audio/mp4').set('X-Command-Id', cmd()).set('X-Duration-Ms', '4000').send(fakeAudio('chain loose'));
    expect(turn.status).toBe(200);
    expect(stt.calls.length - mid).toBe(2);
  });
});
