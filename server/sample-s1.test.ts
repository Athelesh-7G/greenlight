// B6 Task 10: the full S1 flow in Sample mode through the server on the REAL committed library
// (samples/recorded/manifest.json), with no recorded audio (as in a fresh clone) and the network blocked.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { verifyChain } from '../src/ledger/chain.ts';
import { buildExport } from '../src/render/receipt.ts';
import { cmd, makeKit, type Kit } from './test-kit.ts';
import type { CustomerView, MechanicView } from './view-types.ts';

const mv = (b: unknown) => (b as { view: MechanicView }).view;
const cv = (b: unknown) => (b as { view: CustomerView }).view;

describe('B6 S1 in Sample mode on the real recorded library (keyless, no audio files, no network)', () => {
  let kit: Kit;
  afterEach(async () => {
    vi.restoreAllMocks();
    await kit?.close();
  });

  it('record clip -> findings -> send -> question -> answer (gate) -> budget -> selection -> confirm 570 -> price 480 -> re-confirm -> 600 -> receipt -> valid chain', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => Promise.reject(new Error('network blocked')));
    kit = await makeKit({ SARVAM_API_KEY: '', GARAGE_PASSCODE: '', GL_SAMPLE_AUDIO: 'off' });
    expect(kit.services.config.mode).toBe('sample');
    const scenarios = (await kit.garage.get('/api/sample/scenarios')).body.scenarios as Array<{ id: string; findings: { audio_available: boolean }; answer: { audio_available: boolean } }>;
    // DEC-375/378: R1 is offered once recorded (it is), after the garage scenes.
    expect(scenarios.map((s) => s.id)).toEqual(['S1', 'S2', 'S3', 'S4', 'GATE', 'R1']);
    expect(scenarios[0]!.findings.audio_available).toBe(true); // the maintainer's clip is committed
    expect(scenarios[0]!.answer.audio_available).toBe(true); // B6b: S1's answer is the maintainer's own clip (committed)
    const a = request.agent(kit.app);
    const caseId = (await a.post('/api/sample/start').send({ scenario_id: 'S1', command_id: cmd() })).body.case_id as string;

    // Selvam records: the committed clip through the normal upload path, found by its audio hash.
    const clip = readFileSync(path.resolve('samples/a1_mechanic_ta.m4a'));
    const up = await a.post(`/api/cases/${caseId}/turns/audio`).set('content-type', 'audio/mp4').set('x-command-id', 'f1').set('x-duration-ms', '10581').send(clip);
    expect(up.status).toBe(200);
    let m = mv((await a.post(`/api/cases/${caseId}/turns`).send({ command_id: cmd(), text: up.body.transcript, draft_id: 'f1' })).body);
    expect(m.findings.map((f) => [f.key, f.urgency])).toEqual([
      ['brake_pad_set', 'urgent'],
      ['chain_set', 'unspecified'],
      ['horn', 'can_wait'],
    ]);
    for (const f of m.findings) m = mv((await a.post(`/api/cases/${caseId}/findings/accept`).send({ command_id: cmd(), finding_id: f.finding_id })).body);
    m = mv((await a.post(`/api/cases/${caseId}/send`).send({ command_id: cmd() })).body);
    expect(m.items.map((i) => i.reason.provenance?.label)).toEqual(Array(3).fill('Recorded from Sarvam · Mayura v1'));
    expect(m.items.every((i) => i.reason.provenance?.match_label === null)).toBe(true);

    // Deepak asks with the recorded line (synthetic customer voice, looked up by hash).
    const q = await a.post('/api/me/sample/line').send({ command_id: 'q1', line_id: 'question' });
    expect(q.body.intent.kind).toBe('question');
    let c = cv((await a.post('/api/me/questions').send({ command_id: cmd(), text: q.body.transcript, draft_id: 'q1' })).body);
    expect(c.questions[0]!.provenance[0]!.voice_label).toBe('Synthetic customer voice');

    // Selvam answers with his own recorded clip (normal upload path); the meaning gate runs live on the recorded translation.
    const a3 = readFileSync(path.resolve('samples/a3_mechanic_ta.m4a'));
    const ans = await a.post(`/api/cases/${caseId}/turns/audio?purpose=answer`).set('content-type', 'audio/mp4').set('x-command-id', 'ans1').set('x-duration-ms', '3840').send(a3);
    expect(ans.body.provenance[0]).toMatchObject({ voice: 'maintainer', source: 'recorded' });
    m = mv((await a.get(`/api/cases/${caseId}`)).body);
    const pv = await a.post(`/api/cases/${caseId}/answers/preview`).send({ text: ans.body.transcript, question_id: m.questions[0]!.question_id });
    expect(pv.status).toBe(200);
    // B6b best-of-N disclosure: the kept translation says how many recorded takes it was selected from.
    expect(pv.body.provenance).toMatchObject({ source: 'recorded', takes: 6 });
    const send = { command_id: cmd(), text: ans.body.transcript, question_id: m.questions[0]!.question_id, draft_id: 'ans1', preview_id: pv.body.preview_id };
    if (!pv.body.check.ok) expect((await a.post(`/api/cases/${caseId}/answers`).send(send)).body.code).toBe('MEANING_CHECK');
    await a.post(`/api/cases/${caseId}/answers`).send({ ...send, command_id: cmd(), ...(pv.body.check.ok ? {} : { override: true }) });
    c = cv((await a.get('/api/me')).body);
    expect(c.questions[0]!.answers[0]!).toMatchObject({ has_audio: false, provenance: { label: 'Recorded from Sarvam · Mayura v1' } });

    // Budget and selection by the recorded lines; Greenlight computes options, totals and the read-back.
    const b = await a.post('/api/me/sample/line').send({ command_id: 'b1', line_id: 'budget' });
    expect(b.body.intent).toMatchObject({ kind: 'budget', amount_paise: 70000 });
    c = cv((await a.post('/api/me/budget').send({ command_id: cmd(), amount_paise: 70000 })).body);
    expect(c.options.kind === 'options' && c.options.options.map((o) => o.total_paise).sort((x, y) => x - y)).toEqual([12000, 25000, 37000, 45000, 57000, 70000]);
    const s = await a.post('/api/me/sample/line').send({ command_id: 's1', line_id: 'selection' });
    expect(s.body.intent.kind).toBe('selection');
    c = cv((await a.post('/api/me/selection').send({ command_id: cmd(), item_ids: s.body.intent.item_ids, deferred_item_ids: s.body.intent.deferred_item_ids, basis: 'speech' })).body);
    expect(c.selection).toMatchObject({ total_paise: 57000, has_audio: false });
    c = cv((await a.post('/api/me/confirm').send({ command_id: cmd(), selection_id: c.selection!.selection_id, expected_total_paise: 57000 })).body);
    expect(c.summary.total_paise).toBe(57000);

    // Selvam changes the brake price: re-authorisation, then the confirm tap again.
    m = mv((await a.get(`/api/cases/${caseId}`)).body);
    const brake = m.items.find((i) => i.key === 'brake_pad_set')!;
    await a.patch(`/api/cases/${caseId}/items/${brake.item_id}`).send({ command_id: cmd(), unit_price_paise: 48000 });
    c = cv((await a.get('/api/me')).body);
    expect(c.items.find((i) => i.key === 'brake_pad_set')!.state).toBe('REAUTH_REQUIRED');
    c = cv((await a.post('/api/me/selection').send({ command_id: cmd(), item_ids: [brake.item_id], deferred_item_ids: [] })).body);
    c = cv((await a.post('/api/me/confirm').send({ command_id: cmd(), selection_id: c.selection!.selection_id, expected_total_paise: 48000 })).body);
    expect(c.summary.total_paise).toBe(60000);

    const receipt = (await a.get('/api/me/receipt')).body.receipt;
    expect(receipt.total_paise).toBe(60000);
    const lines = kit.services.store.get(caseId)!.lines;
    expect(verifyChain(lines).ok).toBe(true);
    expect(buildExport(lines, kit.services.rateCard, new Date().toISOString()).receipt.total_paise).toBe(60000);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
