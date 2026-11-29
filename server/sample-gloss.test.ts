// B7: in Sample mode English glosses come from the recorded library (Recorded from Sarvam · Mayura v1); text that was
// never recorded gets "unavailable" (needs a key), never a made-up gloss; no network.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cmd, makeKit, type Kit } from './test-kit.ts';
import type { CustomerView, MechanicView } from './view-types.ts';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
describe('B7 English glosses in Sample mode (real recorded library)', () => {
  let kit: Kit;
  afterEach(async () => {
    vi.restoreAllMocks();
    await kit?.close();
  });
  it('recorded glosses for S1 reasons; a typed new text says unavailable; zero network', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => Promise.reject(new Error('network blocked')));
    kit = await makeKit({ SARVAM_API_KEY: '', GARAGE_PASSCODE: '', GL_GLOSS: 'on' });
    const a = request.agent(kit.app);
    const caseId = (await a.post('/api/sample/start').send({ scenario_id: 'S1', command_id: cmd() })).body.case_id as string;
    const up = await a.post(`/api/cases/${caseId}/turns/audio`).set('content-type', 'audio/mp4').set('x-command-id', 'f1').set('x-duration-ms', '10581').send(readFileSync(path.resolve('samples/a1_mechanic_ta.m4a')));
    let m = (await a.post(`/api/cases/${caseId}/turns`).send({ command_id: cmd(), text: up.body.transcript, draft_id: 'f1' })).body.view as MechanicView;
    for (const f of m.findings) m = (await a.post(`/api/cases/${caseId}/findings/accept`).send({ command_id: cmd(), finding_id: f.finding_id })).body.view as MechanicView;
    await a.post(`/api/cases/${caseId}/send`).send({ command_id: cmd() });
    await a.get('/api/me');
    await wait(150);
    const c = (await a.get('/api/me')).body.view as CustomerView;
    for (const it of c.items) expect(it.reason!.gloss).toMatchObject({ status: 'ok', provenance: { label: 'Recorded from Sarvam · Mayura v1' } });
    await a.post('/api/me/questions').send({ command_id: cmd(), text: 'यह एक नया सवाल है जो रिकॉर्ड नहीं हुआ।' });
    await a.get('/api/me');
    await wait(150);
    const q = ((await a.get('/api/me')).body.view as CustomerView).questions[0]!;
    expect(q.gloss).toMatchObject({ status: 'failed', text: null });
    expect(q.gloss!.message).toContain('English gloss unavailable.');
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
