// B8 amendment A1 (test 2): every whitelisted "Do this step for me" action, run through the same server path the
// manual control uses, on the REAL recorded library: none of them may produce an approval, a finding decision, an
// item, a send, a budget, a selection, an answer (or its override) or a link change. Tamper runs on a copy only.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DO_FOR_ME } from '../client/src/sample/walkthrough.ts';
import { cmd, makeKit, type Kit } from './test-kit.ts';
import type { MechanicView } from './view-types.ts';

const FORBIDDEN = ['CUSTOMER_CONFIRM', 'CUSTOMER_DECLINE', 'FINDING_DISMISSED', 'ITEM_PROPOSED', 'ITEM_EDITED', 'ITEM_REMOVED', 'ITEMS_SENT', 'BUDGET_SET', 'SELECTION_PROPOSED', 'ANSWER_SENT', 'LINK_ISSUED', 'LINK_REVOKED', 'QUESTION_ASKED', 'MECHANIC_TURN'];

describe('A1: "Do this step for me" actions never decide, send, select, override or approve', () => {
  let kit: Kit;
  afterEach(async () => {
    vi.restoreAllMocks();
    await kit?.close();
  });

  it('each whitelisted action, through its normal path, appends none of the forbidden events', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => Promise.reject(new Error('network blocked')));
    kit = await makeKit({ SARVAM_API_KEY: '', GARAGE_PASSCODE: '', GL_SAMPLE_AUDIO: 'off' });
    const a = request.agent(kit.app);
    const caseId = (await a.post('/api/sample/start').send({ scenario_id: 'S1', command_id: cmd() })).body.case_id as string;
    const types = () => kit.services.store.get(caseId)!.lines.map((l) => l.event.type as string);
    const appended = async (run: () => Promise<unknown>): Promise<string[]> => {
      const before = types().length;
      await run();
      return types().slice(before);
    };
    const ran: Record<string, string[]> = {};

    // (a) use the recorded mechanic clip: the normal upload path (file present) and the hash lookup (file absent).
    const clip = readFileSync(path.resolve('samples/a1_mechanic_ta.m4a'));
    ran['use-mechanic-clip'] = await appended(async () => {
      const up = await a.post(`/api/cases/${caseId}/turns/audio?purpose=findings`).set('content-type', 'audio/mp4').set('x-command-id', 'f1').set('x-duration-ms', '10581').send(clip);
      expect(up.status).toBe(200);
      const lookup = await a.post(`/api/cases/${caseId}/sample/clip`).send({ clip_id: 'a1-findings', command_id: 'f2' });
      expect(lookup.status).toBe(200);
    });

    // The judge's own actions (not the walkthrough's): save the transcript, decide the findings, send.
    const t = (await a.post(`/api/cases/${caseId}/sample/clip`).send({ clip_id: 'a1-findings', command_id: 'f3' })).body.transcript as string;
    let m = (await a.post(`/api/cases/${caseId}/turns`).send({ command_id: cmd(), text: t, draft_id: 'f3' })).body.view as MechanicView;
    for (const f of m.findings) m = (await a.post(`/api/cases/${caseId}/findings/accept`).send({ command_id: cmd(), finding_id: f.finding_id })).body.view as MechanicView;
    await a.post(`/api/cases/${caseId}/send`).send({ command_id: cmd() });

    // (b) the recorded customer question line: it produces "What I heard" for review; nothing is asked yet.
    ran['submit-question-line'] = await appended(async () => {
      const q = await a.post('/api/me/sample/line').send({ command_id: 'q1', line_id: 'question' });
      expect(q.status).toBe(200);
      expect(q.body.intent.kind).toBe('question');
    });
    const q = await a.post('/api/me/sample/line').send({ command_id: 'q2', line_id: 'question' });
    await a.post('/api/me/questions').send({ command_id: cmd(), text: q.body.transcript, draft_id: 'q2' });

    // (c) the recorded mechanic answer clip: a transcript only; the preview, meaning check and send stay the judge's.
    const a3 = readFileSync(path.resolve('samples/a3_mechanic_ta.m4a'));
    ran['use-answer-clip'] = await appended(async () => {
      const r = await a.post(`/api/cases/${caseId}/turns/audio?purpose=answer`).set('content-type', 'audio/mp4').set('x-command-id', 'ans1').set('x-duration-ms', '3840').send(a3);
      expect(r.status).toBe(200);
    });

    // (d) open the receipt and open /verify (reads only).
    ran['open-receipt'] = await appended(async () => {
      await a.get('/api/me/receipt');
    });
    ran['open-verify'] = await appended(async () => {
      await a.get(`/api/cases/${caseId}/receipt.json`);
    });

    // (e) the tamper demonstration works on a COPY of the record; the case's own ledger is unchanged.
    const before = JSON.stringify(kit.services.store.get(caseId)!.lines);
    const file = { format: 'greenlight-receipt/1', events: kit.services.store.get(caseId)!.lines };
    const snapshot = JSON.stringify(file);
    // The real /verify helper (client code; imported at run time so the server type-check stays Node-only).
    const verifyLogic = '../client/src/verify/verify-logic.ts';
    const { tamperOnePrice } = (await import(verifyLogic)) as { tamperOnePrice: (f: unknown) => { file: unknown } | null };
    ran['tamper-copy'] = await appended(async () => {
      const tampered = tamperOnePrice(file);
      expect(tampered).not.toBeNull();
      expect(JSON.stringify(tampered!.file)).not.toBe(snapshot);
    });
    expect(JSON.stringify(file)).toBe(snapshot);
    expect(JSON.stringify(kit.services.store.get(caseId)!.lines)).toBe(before);

    expect(Object.keys(ran).sort()).toEqual([...DO_FOR_ME].sort());
    for (const [id, evs] of Object.entries(ran)) {
      for (const e of evs) expect(FORBIDDEN, `${id} appended ${e}`).not.toContain(e);
    }
  });
});
