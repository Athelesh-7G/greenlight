// Lane T (T5/T6, DEC-360..367): the Telugu review gate and a full Telugu case over HTTP with fake translators.
import { afterEach, describe, expect, it } from 'vitest';
import { setTeluguTablesForTest, teluguTables, type TeluguTable } from '../src/render/telugu.ts';
import type { TeluguTranslator } from '../src/speech/translate-telugu.ts';
import { cmd, customerFor, login, makeKit, PASSCODE, type Kit } from './test-kit.ts';
import { createApp } from './app.ts';
import { createServices } from './services.ts';
import { loadConfig } from './config.ts';
import request from 'supertest';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { CustomerView, MechanicView } from './view-types.ts';

let kit: Kit | undefined;
let restore: (() => void) | undefined;
afterEach(async () => {
  await kit?.close();
  kit = undefined;
  restore?.();
  restore = undefined;
});

const reviewedAll = (t: TeluguTable): TeluguTable => ({ ...t, entries: Object.fromEntries(Object.entries(t.entries).map(([k, e]) => [k, { ...e, reviewed: true }])) });
const useReviewedTables = () => {
  restore = setTeluguTablesForTest({ labels: reviewedAll(teluguTables().labels), strings: reviewedAll(teluguTables().strings) });
};
// The committed tables are reviewed since DEC-372; the closed-gate and dev-mode paths are tested on an unreviewed copy.
const draftAll = (t: TeluguTable): TeluguTable => ({ ...t, entries: Object.fromEntries(Object.entries(t.entries).map(([k, e]) => [k, { ...e, reviewed: false }])) });
const useDraftTables = () => {
  restore = setTeluguTablesForTest({ labels: draftAll(teluguTables().labels), strings: draftAll(teluguTables().strings) });
};

const TE_REASON = 'హారన్ పనిచేయడం లేదు. తర్వాత చూసుకోవచ్చు.';
const TA_BACK = 'ஹாரன் வேலை செய்யல. அப்புறம் பார்த்துக்கலாம்.';
const TE_Q = 'బ్రేక్ ఇప్పుడే మార్చాలా?';
const TA_Q = 'பிரேக் இப்பவே மாத்தணுமா?';
const TA_ANSWER = 'ஹாரனை அப்புறம் பார்த்துக்கலாம்.';
const TE_ANSWER = 'హారన్‌ను తర్వాత చూసుకోవచ్చు.';

/** ta -> te gives a fixed Telugu reason or answer; te -> ta reads it back; a Telugu question goes to Tamil. */
function fakeTelugu(): TeluguTranslator & { calls: Array<{ source: string; target: string }> } {
  const calls: Array<{ source: string; target: string }> = [];
  return {
    calls,
    label: 'stub/sarvam-translate:v1',
    async translate(text, source, target) {
      calls.push({ source, target });
      if (source === 'ta-IN') return text.includes('ஹாரனை') ? TE_ANSWER : TE_REASON;
      if (text === TE_Q) return TA_Q;
      return text === TE_ANSWER ? TA_ANSWER : TA_BACK;
    },
  };
}

const create = (k: Kit, lang: string) => k.garage.post('/api/cases').send({ command_id: cmd(), vehicle_label: 'Telugu test bike', customer_language: lang, customer_name: 'Ravi', customer_name_ta: 'ரவி' });

describe('DEC-367: the Telugu review gate', () => {
  it('flag off: no Telugu in /api/config; a te case is rejected (400) and nothing is written', async () => {
    kit = await makeKit({});
    await login(kit);
    expect((await kit.garage.get('/api/config')).body.telugu).toBeUndefined();
    const r = await create(kit, 'te');
    expect(r.status).toBe(400);
    expect(kit.services.store.caseIds()).toEqual([]);
  });

  it('flag on but the tables are unreviewed (drafts): still not offered, te rejected', async () => {
    useDraftTables();
    kit = await makeKit({ GL_TELUGU: '1' });
    await login(kit);
    const cfg = (await kit.garage.get('/api/config')).body;
    expect(cfg.telugu).toBeUndefined();
    expect(cfg.teluguDraft).toBeUndefined();
    expect((await create(kit, 'te')).status).toBe(400);
  });

  it('GL_TELUGU_UNREVIEWED=1 without GL_TELUGU does nothing', async () => {
    kit = await makeKit({ GL_TELUGU_UNREVIEWED: '1' });
    await login(kit);
    expect((await kit.garage.get('/api/config')).body.telugu).toBeUndefined();
    expect((await create(kit, 'te')).status).toBe(400);
  });

  it('DEC-372: the committed (reviewed) tables open the gate with GL_TELUGU=1 alone, no draft flag', async () => {
    kit = await makeKit({ GL_TELUGU: '1' });
    await login(kit);
    const cfg = (await kit.garage.get('/api/config')).body;
    expect(cfg).toMatchObject({ telugu: true });
    expect(cfg.teluguDraft).toBeUndefined();
  });

  it('flag on and every label and core string reviewed: offered (no draft flag); the customer view has no draft banner flag', async () => {
    useReviewedTables();
    kit = await makeKit({ GL_TELUGU: '1' }, { telugu: fakeTelugu() });
    await login(kit);
    const cfg = (await kit.garage.get('/api/config')).body;
    expect(cfg).toMatchObject({ telugu: true });
    expect(cfg.teluguDraft).toBeUndefined();
    const r = await create(kit, 'te');
    expect(r.status).toBe(201);
    const { customer } = await customerFor(kit, r.body.case_id as string);
    const v = (await customer.get('/api/me')).body.view as CustomerView;
    expect(v.language).toBe('te');
    expect(v.telugu_draft).toBeUndefined();
  });

  it('dev mode (GL_TELUGU=1 + GL_TELUGU_UNREVIEWED=1) on unreviewed tables: offered as a draft; every Telugu customer view carries the draft flag', async () => {
    useDraftTables();
    kit = await makeKit({ GL_TELUGU: '1', GL_TELUGU_UNREVIEWED: '1' }, { telugu: fakeTelugu() });
    await login(kit);
    expect((await kit.garage.get('/api/config')).body).toMatchObject({ telugu: true, teluguDraft: true });
    const r = await create(kit, 'te');
    expect(r.status).toBe(201);
    const { customer } = await customerFor(kit, r.body.case_id as string);
    expect(((await customer.get('/api/me')).body.view as CustomerView).telugu_draft).toBe(true);
    // A Hindi case on the same server is unaffected.
    const hi = await create(kit, 'hi');
    const c2 = await customerFor(kit, hi.body.case_id as string);
    expect(((await c2.customer.get('/api/me')).body.view as CustomerView).telugu_draft).toBeUndefined();
  });

  it('keyless Sample mode: Telugu is never offered, even with both flags and reviewed tables', async () => {
    useReviewedTables();
    const dir = mkdtempSync(path.join(os.tmpdir(), 'gl-te-keyless-'));
    const services = await createServices(loadConfig({ GL_TELUGU: '1', GL_TELUGU_UNREVIEWED: '1', DATA_DIR: path.join(dir, 'data'), CLIENT_DIST: dir, GL_GLOSS: 'off' }), { log: () => {} });
    try {
      expect(services.config.mode).toBe('sample');
      const agent = request.agent(createApp(services));
      const cfg = (await agent.get('/api/config')).body;
      expect(cfg.mode).toBe('sample');
      expect(cfg.telugu).toBeUndefined();
      const r = await agent.post('/api/cases').send({ command_id: cmd(), vehicle_label: 'x', customer_language: 'te' });
      expect(r.status).toBe(400);
    } finally {
      services.stop();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('DEC-360..366: a Telugu case end to end (fake translators)', () => {
  it('send items, Telugu customer view with label-table names, question te->ta, answer ta->te, budget, confirm, receipt, /verify valid', async () => {
    const te = fakeTelugu();
    kit = await makeKit({ GL_TELUGU: '1', GL_TELUGU_UNREVIEWED: '1', GARAGE_PASSCODE: PASSCODE }, { telugu: te });
    await login(kit);
    const caseId = (await create(kit, 'te')).body.case_id as string;
    // A typed Tamil turn gives the horn finding (with a reason); the brake is added from the rate card by tap.
    await kit.garage.post(`/api/cases/${caseId}/turns`).send({ command_id: cmd(), text: 'horn work ஆகல. அதை அப்புறம் பார்த்துக்கலாம்' });
    for (const f of ((await kit.garage.get(`/api/cases/${caseId}`)).body.view as MechanicView).findings) await kit.garage.post(`/api/cases/${caseId}/findings/accept`).send({ command_id: cmd(), finding_id: f.finding_id });
    await kit.garage.post(`/api/cases/${caseId}/items`).send({ command_id: cmd(), key: 'brake_pad_set', qty: 1, urgency: 'urgent' });
    const sent = await kit.garage.post(`/api/cases/${caseId}/send`).send({ command_id: cmd() });
    expect(sent.status).toBe(200);
    // The reason went ta -> te through the Telugu translator (Mayura never saw Telugu).
    expect(te.calls[0]).toEqual({ source: 'ta-IN', target: 'te-IN' });
    expect(kit.translate.calls.filter((c) => c.target === 'te-IN' || c.source === 'te-IN')).toEqual([]);
    const reasons = Object.values(kit.services.store.get(caseId)!.state.reasons);
    expect(reasons).toEqual([expect.objectContaining({ target_language: 'te', status: 'ok', translated_text: TE_REASON })]);

    const { customer } = await customerFor(kit, caseId);
    let v = (await customer.get('/api/me')).body.view as CustomerView;
    const labels = teluguTables().labels.entries;
    const horn = v.items.find((i) => i.key === 'horn')!;
    const brake = v.items.find((i) => i.key === 'brake_pad_set')!;
    // Item names come only from the label table (never from the translator's output).
    expect(horn.label).toBe(labels['horn']!.text);
    expect(brake.label).toBe(labels['brake_pad_set']!.text);
    expect(horn.label_en).toBe('Horn');
    expect(horn.reason?.text).toBe(TE_REASON);
    expect(horn.reason?.chip.text).toBe(teluguTables().strings.entries['t.reason_chip']!.text);
    expect(brake.urgency_chip?.text).toBe(teluguTables().strings.entries['t.urgent_chip']!.text);
    // DEC-371: the gate is open here (dev mode), so the Telugu read-back can be spoken.
    expect(brake.has_audio).toBe(true);

    // A Telugu question reaches Selvam in Tamil; his Tamil answer reaches the customer in Telugu.
    const q = await customer.post('/api/me/questions').send({ command_id: cmd(), text: TE_Q });
    expect(q.status).toBe(200);
    const mq = ((await kit.garage.get(`/api/cases/${caseId}`)).body.view as MechanicView).questions[0]!;
    expect(mq.translated).toBe(TA_Q);
    const pv = await kit.garage.post(`/api/cases/${caseId}/answers/preview`).send({ text: TA_ANSWER, question_id: mq.question_id });
    expect(pv.body).toMatchObject({ ok: true, translated: TE_ANSWER, back_translation: TA_ANSWER, check: { ok: true } });
    const ans = await kit.garage.post(`/api/cases/${caseId}/answers`).send({ command_id: cmd(), text: TA_ANSWER, question_id: mq.question_id, preview_id: pv.body.preview_id });
    expect(ans.status).toBe(200);
    v = (await customer.get('/api/me')).body.view as CustomerView;
    expect(v.questions[0]!.answers[0]!.text).toBe(TE_ANSWER);

    // Budget, selection and confirm: amounts from the ledger, Telugu wording from the strings table.
    v = (await customer.post('/api/me/budget').send({ command_id: cmd(), amount_paise: 100_000 })).body.view as CustomerView;
    expect(v.budget?.text).toContain('1,000');
    expect(v.budget?.text).toContain(teluguTables().strings.entries['t.rupees']!.text!);
    v = (await customer.post('/api/me/selection').send({ command_id: cmd(), item_ids: [brake.item_id, horn.item_id], deferred_item_ids: [] })).body.view as CustomerView;
    expect(v.selection?.readback.text).toContain(labels['horn']!.text!);
    expect(v.selection?.readback.en).toContain('Horn');
    const total = v.selection!.total_paise;
    const conf = await customer.post('/api/me/confirm').send({ command_id: cmd(), selection_id: v.selection!.selection_id, expected_total_paise: total });
    expect(conf.status).toBe(200);
    expect((conf.body.view as CustomerView).summary.total_paise).toBe(total);

    // Receipt: Telugu names from the label table; the record verifies in /verify's own logic.
    const file = (await customer.get('/api/me/receipt.json')).body as { receipt: { customer_language: string; authorised: Array<{ key: string; names: { te?: string; en: string } }> } };
    expect(file.receipt.customer_language).toBe('te');
    expect(file.receipt.authorised.find((l) => l.key === 'horn')!.names.te).toBe(labels['horn']!.text);
    const VERIFY: string = '../client/src/verify/verify-logic.ts';
    type Report = { kind: string; receipt?: { authorised: Array<{ key: string; names: { te?: string } }> } | null; printed?: { ok: boolean } };
    const { verifyRecord } = (await import(VERIFY)) as { verifyRecord: (f: unknown) => Promise<Report> };
    const report = await verifyRecord(file);
    expect(report.kind).toBe('valid');
    expect(report.printed?.ok).toBe(true);
    expect(report.receipt?.authorised.find((l) => l.key === 'horn')!.names.te).toBe(labels['horn']!.text);
  });
});
