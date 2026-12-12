// DEC-307: GL_VOICE_DEBUG. Off by default; with GL_VOICE=1 and GL_VOICE_DEBUG=1 the command-text routes register typed
// text in the same command registry as a spoken command (no speech-to-text, no spend, no ledger write), and a voice
// action can cite it exactly as it cites a spoken command.
import { afterEach, describe, expect, it } from 'vitest';
import { cmd, customerFor, ledgerLines, login, makeKit, newCase, type Kit } from './test-kit.ts';
import type { MechanicView } from './view-types.ts';

const DICTATED = 'Brake pad தேஞ்சிருக்கு. Horn வேலை செய்யல. Chain loose-ஆ இருக்கு.';

describe('DEC-307: GL_VOICE_DEBUG command-text routes', () => {
  let kit: Kit;
  afterEach(async () => kit?.close());

  it('do not exist unless both GL_VOICE=1 and GL_VOICE_DEBUG=1; /api/config shows voiceDebug only then', async () => {
    for (const env of [{}, { GL_VOICE: '1' }, { GL_VOICE_DEBUG: '1' }]) {
      kit = await makeKit(env);
      await login(kit);
      const id = (await newCase(kit)).case_id;
      const r = await kit.garage.post(`/api/cases/${id}/command-text`).send({ text: 'அடுத்து' });
      expect(r.status, JSON.stringify(env)).toBe(404);
      expect((await kit.garage.get('/api/config')).body.voiceDebug).toBeUndefined();
      await kit.close();
    }
    kit = await makeKit({ GL_VOICE: '1', GL_VOICE_DEBUG: '1' });
    expect((await kit.garage.get('/api/config')).body).toMatchObject({ voice: true, voiceDebug: true });
  });

  it('registers typed text like a transcript: a voice accept can cite it; nothing is written by the route itself', async () => {
    kit = await makeKit({ GL_VOICE: '1', GL_VOICE_DEBUG: '1' });
    await login(kit);
    const id = (await newCase(kit)).case_id;
    const m = (await kit.garage.post(`/api/cases/${id}/turns`).send({ command_id: cmd(), text: DICTATED })).body.view as MechanicView;
    const brake = m.findings.find((f) => f.key === 'brake_pad_set')!;
    const before = ledgerLines(kit, id);
    const t = await kit.garage.post(`/api/cases/${id}/command-text`).send({ text: 'Brake pad accept பண்ணிக்கோ.' });
    expect(t.status).toBe(200);
    expect(t.body).toEqual({ transcript: 'Brake pad accept பண்ணிக்கோ.', commandId: expect.any(String) });
    expect(ledgerLines(kit, id)).toBe(before);
    const r = await kit.garage.post(`/api/cases/${id}/findings/accept`).send({ command_id: cmd(), finding_id: brake.finding_id, source: 'stt', commandId: t.body.commandId });
    expect(r.status).toBe(200);
    // the customer route registers for the customer session only
    const { customer } = await customerFor(kit, id);
    const c = await customer.post('/api/me/command-text').send({ text: 'मेरा बजट सात सौ' });
    expect(c.status).toBe(200);
    const wrongRole = await kit.garage.post(`/api/cases/${id}/items`).send({ command_id: cmd(), key: 'engine_oil', qty: 1, urgency: 'unspecified', source: 'stt', commandId: c.body.commandId });
    expect(wrongRole.status).toBe(409);
  });

  it('rejects empty, too long or extra-field bodies', async () => {
    kit = await makeKit({ GL_VOICE: '1', GL_VOICE_DEBUG: '1' });
    await login(kit);
    const id = (await newCase(kit)).case_id;
    for (const body of [{ text: '' }, { text: 'x'.repeat(201) }, { text: 'ok', extra: 1 }, {}]) {
      expect((await kit.garage.post(`/api/cases/${id}/command-text`).send(body)).status).toBe(400);
    }
  });
});
