// DEC-397: an English-speaking mechanic's case over HTTP with stub providers (no network): the pair matrix at case
// creation, speech-to-text in en-IN, English findings on the garage and RO cards, reasons and answers en -> hi / te with
// the English read-back and the English-source meaning gate, questions into English, confirm, receipt and /verify.
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import type { TeluguTranslator } from '../src/speech/translate-telugu.ts';
import { keytermsFor } from '../src/understand/keyterms.ts';
import { createApp } from './app.ts';
import { loadConfig } from './config.ts';
import { createServices } from './services.ts';
import { cmd, customerFor, fakeAudio, login, makeKit, stubStt, stubTranslate, type Kit } from './test-kit.ts';
import type { CustomerView, MechanicView } from './view-types.ts';

let kit: Kit | undefined;
afterEach(async () => {
  await kit?.close();
  kit = undefined;
});

const TURN = 'Front brake pad is worn, change it urgently, the chain is loose, the horn can wait.';
const RO_TURN = 'The sediment filter is choked, change it urgently, the membrane is weak, the tap can wait.';
const ANSWER_EN = 'Change the brake pad right now, the horn can wait.';
const ANSWER_HI = 'ब्रेक पैड अभी बदलें, हॉर्न बाद में देख सकते हैं।';
const Q_HI = 'क्या हॉर्न रुक सकता है?';
const Q_EN = 'Can the horn wait?';
const TE_ANSWER = 'బ్రేక్ ప్యాడ్ వెంటనే మార్చాలి, హారన్ తర్వాత చూడవచ్చు.';
const TE_Q = 'హారన్ ఆగవచ్చా?';
const VERIFY: string = '../client/src/verify/verify-logic.ts';

const create = (k: Kit, body: Record<string, unknown>) => k.garage.post('/api/cases').send({ command_id: cmd(), vehicle_label: 'English bike', customer_name: 'Ravi', ...body });
const view = async (k: Kit, id: string) => (await k.garage.get(`/api/cases/${id}`)).body.view as MechanicView;
const events = (k: Kit, id: string) => k.services.store.get(id)!.lines.map((l) => l.event as unknown as { type: string; source: string; payload: Record<string, unknown> });

async function speakAndRecord(k: Kit, id: string, text: string): Promise<MechanicView> {
  const up = await k.garage.post(`/api/cases/${id}/turns/audio`).set('Content-Type', 'audio/mp4').set('X-Command-Id', cmd()).set('X-Duration-Ms', '4000').send(fakeAudio(text));
  expect(up.status).toBe(200);
  const r = await k.garage.post(`/api/cases/${id}/turns`).send({ command_id: cmd(), text: up.body.transcript, draft_id: up.body.draft_id });
  expect(r.status).toBe(200);
  return r.body.view as MechanicView;
}

async function acceptAllAndSend(k: Kit, id: string): Promise<void> {
  for (const f of (await view(k, id)).findings.filter((x) => x.status === 'pending')) expect((await k.garage.post(`/api/cases/${id}/findings/accept`).send({ command_id: cmd(), finding_id: f.finding_id })).status).toBe(200);
  expect((await k.garage.post(`/api/cases/${id}/send`).send({ command_id: cmd() })).status).toBe(200);
}

describe('DEC-397: the mechanic / customer language matrix at case creation', () => {
  const ALLOWED: Array<[string, string]> = [['ta', 'hi'], ['ta', 'en'], ['ta', 'te'], ['hi', 'en'], ['hi', 'te'], ['en', 'hi'], ['en', 'te']];
  const REFUSED: Array<[string, string, string]> = [['hi', 'hi', 'SAME_LANGUAGE'], ['en', 'en', 'SAME_LANGUAGE']];

  it('every allowed cell creates a case and stores the language (Tamil stores nothing)', async () => {
    kit = await makeKit({ GL_TELUGU: '1' });
    await login(kit);
    for (const [mech, cust] of ALLOWED) {
      const r = await create(kit, { customer_language: cust, ...(mech === 'ta' ? {} : { mechanic_language: mech }) });
      expect(r.status, `${mech} -> ${cust}`).toBe(201);
      const id = r.body.case_id as string;
      expect(kit.services.mechLangOf(id)).toBe(mech);
      expect((r.body.view as MechanicView).mechanic_language).toBe(mech === 'ta' ? undefined : mech);
      expect(kit.services.store.get(id)!.state.customer_language).toBe(cust);
    }
  });

  it('every disallowed cell is refused by the server and writes nothing', async () => {
    kit = await makeKit({ GL_TELUGU: '1' });
    await login(kit);
    for (const [mech, cust, code] of REFUSED) {
      const r = await create(kit, { customer_language: cust, mechanic_language: mech });
      expect(r.status, `${mech} -> ${cust}`).toBe(400);
      expect(r.body.code).toBe(code);
    }
    // Tamil customer is never offered (schema), whatever the mechanic language.
    for (const mech of ['ta', 'hi', 'en']) expect((await create(kit, { customer_language: 'ta', mechanic_language: mech })).status).toBe(400);
    expect(kit.services.store.caseIds()).toEqual([]);
    expect(kit.services.mechanicLanguage.has('anything')).toBe(false);
  });

  it('Telugu needs its review gate: without GL_TELUGU an English mechanic gets Hindi only', async () => {
    kit = await makeKit({});
    await login(kit);
    expect((await create(kit, { customer_language: 'te', mechanic_language: 'en' })).status).toBe(400);
    expect((await create(kit, { customer_language: 'hi', mechanic_language: 'en' })).status).toBe(201);
  });

  it('English needs Live mode: the Guided demo (Sample) refuses it', async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'gl-en-sample-'));
    const services = await createServices(loadConfig({ DATA_DIR: path.join(dir, 'data'), CLIENT_DIST: dir, GL_GLOSS: 'off' }), { log: () => {} });
    try {
      expect(services.config.mode).toBe('sample');
      const r = await request.agent(createApp(services)).post('/api/cases').send({ command_id: cmd(), vehicle_label: 'x', customer_language: 'hi', mechanic_language: 'en' });
      expect(r.body.code).toBe('MECHANIC_LANGUAGE_UNAVAILABLE');
    } finally {
      services.stop();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('English is offered on the RO service too (Hindi stays garage only)', async () => {
    kit = await makeKit({ GL_DOMAIN_RO: '1' });
    await login(kit);
    const r = await create(kit, { customer_language: 'hi', mechanic_language: 'en', domain: 'ro' });
    expect(r.status).toBe(201);
    expect(r.body.case_id).toMatch(/^ro-/);
    expect((await create(kit, { customer_language: 'en', mechanic_language: 'en', domain: 'ro' })).body.code).toBe('SAME_LANGUAGE');
    expect((await create(kit, { customer_language: 'en', mechanic_language: 'hi', domain: 'ro' })).body.code).toBe('MECHANIC_LANGUAGE_UNAVAILABLE');
  });
});

describe('DEC-397: an English-speaking mechanic, Hindi customer (stub providers)', () => {
  it('en-IN speech, English findings, reasons en -> hi, question hi -> en, English read-back, confirm, receipt, /verify; no ta anywhere', async () => {
    const translate = stubTranslate({ [ANSWER_EN]: ANSWER_HI, [ANSWER_HI]: ANSWER_EN, [Q_HI]: Q_EN });
    kit = await makeKit({}, { stt: stubStt({ detected: 'en-IN' }), translate });
    await login(kit);
    const opened = await create(kit, { customer_language: 'hi', mechanic_language: 'en' });
    expect(opened.status).toBe(201);
    const id = opened.body.case_id as string;

    // Speech-to-text: the same two configured calls with language_code en-IN; the transcribe call carries English hints.
    const m = await speakAndRecord(kit, id, TURN);
    expect(kit.stt.calls.map((c) => [c.model, c.mode, c.language_code])).toEqual([['saaras:v4', 'codemix', 'en-IN'], ['saaras:v4', 'transcribe', 'en-IN']]);
    const hints = kit.stt.calls[1]!.keyterms!;
    expect(hints).toEqual(keytermsFor(kit.services.cardFor(id), 'english'));
    expect(hints.every((h) => /^[\p{Script=Latin}\s'-]+$/u.test(h))).toBe(true);
    expect(m.findings.map((f) => [f.key, f.urgency])).toEqual([['brake_pad_set', 'urgent'], ['chain_set', 'unspecified'], ['horn', 'can_wait']]);
    // GL-17: every finding's phrase is in the transcript.
    for (const f of m.findings) expect(TURN).toContain(f.text);
    // The engine's turn language is 'ta' | 'hi' only (src/engine unchanged): an English turn carries the default; the
    // server still reads it as English.
    expect(events(kit, id).find((e) => e.type === 'MECHANIC_TURN')!.payload['language']).toBe('ta');

    await acceptAllAndSend(kit, id);
    await new Promise((r) => setTimeout(r, 50));
    expect(kit.translate.calls.filter((c) => c.source === 'en-IN' && c.target === 'hi-IN').length).toBeGreaterThanOrEqual(3);
    const items = (await view(kit, id)).items;
    expect(items.find((i) => i.key === 'brake_pad_set')).toMatchObject({ urgency: 'urgent', urgency_source: 'transcript', urgency_phrase: 'change it urgently' });
    expect(items.find((i) => i.key === 'horn')).toMatchObject({ urgency: 'can_wait', urgency_phrase: 'the horn can wait' });

    const { customer } = await customerFor(kit, id);
    expect(((await customer.get('/api/me')).body.view as CustomerView).mechanic_language).toBe('en');
    expect((await customer.post('/api/me/questions').send({ command_id: cmd(), text: Q_HI })).status).toBe(200);
    const q = (await view(kit, id)).questions[0]!;
    expect(q.translated).toBe(Q_EN);
    expect(q.gloss_en).toBeNull();
    expect(events(kit, id).find((e) => e.type === 'QUESTION_ASKED')!.payload['target_language']).toBe('en');

    // The read-back: the Hindi is translated back into ENGLISH for the mechanic before Send.
    const pv = await kit.garage.post(`/api/cases/${id}/answers/preview`).send({ text: ANSWER_EN, question_id: q.question_id });
    expect(pv.body).toMatchObject({ ok: true, translated: ANSWER_HI, back_translation: ANSWER_EN, check: { ok: true, issues: [] } });
    expect(kit.translate.calls.some((c) => c.text === ANSWER_HI && c.source === 'hi-IN' && c.target === 'en-IN')).toBe(true);
    expect((await kit.garage.post(`/api/cases/${id}/answers`).send({ command_id: cmd(), text: ANSWER_EN, question_id: q.question_id, preview_id: pv.body.preview_id })).status).toBe(200);
    expect(events(kit, id).find((e) => e.type === 'ANSWER_SENT')!.payload).toMatchObject({ language: 'en', corrected_text: ANSWER_EN, translated_text: ANSWER_HI, target_language: 'hi', meaning_check: { status: 'passed', issues: [] } });

    let cv = (await customer.get('/api/me')).body.view as CustomerView;
    cv = (await customer.post('/api/me/selection').send({ command_id: cmd(), item_ids: cv.items.map((i) => i.item_id), deferred_item_ids: [] })).body.view as CustomerView;
    expect((await customer.post('/api/me/confirm').send({ command_id: cmd(), selection_id: cv.selection!.selection_id, expected_total_paise: cv.selection!.total_paise })).status).toBe(200);
    const { verifyRecord } = (await import(VERIFY)) as { verifyRecord: (f: unknown) => Promise<{ kind: string }> };
    expect((await verifyRecord((await customer.get('/api/me/receipt.json')).body)).kind).toBe('valid');
    const codes = [...kit.stt.calls.map((c) => String(c.language_code)), ...kit.translate.calls.flatMap((c) => [c.source, c.target])];
    expect(new Set(codes)).toEqual(new Set(['en-IN', 'hi-IN']));
  });

  it('an answer whose Hindi loses the "now" needs the explicit override; the read-back names it in English', async () => {
    const bad = 'ब्रेक पैड बदला जा सकता है।';
    kit = await makeKit({}, { stt: stubStt({ detected: 'en-IN' }), translate: stubTranslate({ [ANSWER_EN]: bad, [bad]: 'The brake pad can be changed.', [Q_HI]: Q_EN }) });
    await login(kit);
    const id = (await create(kit, { customer_language: 'hi', mechanic_language: 'en' })).body.case_id as string;
    await kit.garage.post(`/api/cases/${id}/items`).send({ command_id: cmd(), key: 'horn', qty: 1, urgency: 'unspecified' });
    await kit.garage.post(`/api/cases/${id}/send`).send({ command_id: cmd() });
    const { customer } = await customerFor(kit, id);
    await customer.post('/api/me/questions').send({ command_id: cmd(), text: Q_HI });
    const q = (await view(kit, id)).questions[0]!;
    const pv = await kit.garage.post(`/api/cases/${id}/answers/preview`).send({ text: ANSWER_EN, question_id: q.question_id });
    expect(pv.body.back_translation).toBe('The brake pad can be changed.');
    expect(pv.body.check.ok).toBe(false);
    expect(pv.body.check.issues.map((i: { kind: string }) => i.kind)).toEqual(expect.arrayContaining(['urgency_lost', 'later_lost', 'back_urgency_lost', 'item_lost']));
    const refused = await kit.garage.post(`/api/cases/${id}/answers`).send({ command_id: cmd(), text: ANSWER_EN, question_id: q.question_id, preview_id: pv.body.preview_id });
    expect(refused.body.code).toBe('MEANING_CHECK');
    const ok = await kit.garage.post(`/api/cases/${id}/answers`).send({ command_id: cmd(), text: ANSWER_EN, question_id: q.question_id, preview_id: pv.body.preview_id, override: true });
    expect(ok.status).toBe(200);
    expect(events(kit, id).find((e) => e.type === 'ANSWER_SENT')!.payload['meaning_check']).toMatchObject({ status: 'override' });
  });

  it('GL-12: an English case refuses a Tamil or Devanagari transcript with "Please speak English."', async () => {
    kit = await makeKit({}, { stt: stubStt({ detected: null }) });
    await login(kit);
    const id = (await create(kit, { customer_language: 'hi', mechanic_language: 'en' })).body.case_id as string;
    for (const said of ['பிரேக் பேட் தேஞ்சிருக்கு', 'ब्रेक पैड घिस गया है']) {
      const up = await kit.garage.post(`/api/cases/${id}/turns/audio`).set('Content-Type', 'audio/mp4').set('X-Command-Id', cmd()).set('X-Duration-Ms', '3000').send(fakeAudio(said));
      expect(up.status).toBe(422);
      expect(up.body).toMatchObject({ code: 'UNSUPPORTED_LANGUAGE', message: 'I could not understand this language. Please speak English.' });
    }
  });

  it('the Tamil live clip is not offered in an English case (409 CLIP_LANGUAGE, no provider call)', async () => {
    kit = await makeKit({ GL_LIVE_CLIP: '1' });
    await login(kit);
    const id = (await create(kit, { customer_language: 'hi', mechanic_language: 'en' })).body.case_id as string;
    const r = await kit.garage.post(`/api/cases/${id}/live-clip`).send({ command_id: cmd() });
    expect(r.status).toBe(409);
    expect(r.body.message).toContain('speaks English');
    expect(kit.stt.calls).toEqual([]);
  });

  it('an RO case: English findings on the RO card with the "can wait" urgency', async () => {
    kit = await makeKit({ GL_DOMAIN_RO: '1' }, { stt: stubStt({ detected: 'en-IN' }) });
    await login(kit);
    const id = (await create(kit, { customer_language: 'hi', mechanic_language: 'en', domain: 'ro' })).body.case_id as string;
    const m = await speakAndRecord(kit, id, RO_TURN);
    expect(m.findings.map((f) => [f.key, f.urgency])).toEqual([['ro_sediment_filter', 'urgent'], ['ro_membrane', 'unspecified'], ['ro_pipe_fitting', 'can_wait']]);
  });
});

/** en -> te gives a Telugu answer; te -> en reads it back (or fails, when `noReadBack`); a Telugu question goes to English. */
function fakeTelugu(opts: { noReadBack?: boolean } = {}): TeluguTranslator & { calls: Array<{ source: string; target: string }> } {
  const calls: Array<{ source: string; target: string }> = [];
  return {
    calls,
    label: 'stub/sarvam-translate:v1',
    async translate(text, source, target) {
      calls.push({ source, target });
      if (source === 'en-IN') return text === ANSWER_EN ? TE_ANSWER : 'బ్రేక్ ప్యాడ్ అరిగిపోయింది.';
      if (text === TE_Q) return Q_EN;
      if (opts.noReadBack) throw new Error('read-back unavailable');
      return text === TE_ANSWER ? ANSWER_EN : 'The brake pad is worn.';
    },
  };
}

describe('DEC-397: an English-speaking mechanic, Telugu customer (stub providers)', () => {
  it('answers en -> te through the Telugu translator, judged through the English read-back; question te -> en', async () => {
    const te = fakeTelugu();
    kit = await makeKit({ GL_TELUGU: '1' }, { stt: stubStt({ detected: 'en-IN' }), telugu: te });
    await login(kit);
    const id = (await create(kit, { customer_language: 'te', mechanic_language: 'en' })).body.case_id as string;
    await speakAndRecord(kit, id, TURN);
    await acceptAllAndSend(kit, id);
    expect(te.calls[0]).toEqual({ source: 'en-IN', target: 'te-IN' });
    expect(kit.translate.calls.filter((c) => c.source === 'te-IN' || c.target === 'te-IN')).toEqual([]);
    const { customer } = await customerFor(kit, id);
    expect((await customer.post('/api/me/questions').send({ command_id: cmd(), text: TE_Q })).status).toBe(200);
    const q = (await view(kit, id)).questions[0]!;
    expect(q.translated).toBe(Q_EN);
    const pv = await kit.garage.post(`/api/cases/${id}/answers/preview`).send({ text: ANSWER_EN, question_id: q.question_id });
    expect(pv.body).toMatchObject({ ok: true, translated: TE_ANSWER, back_translation: ANSWER_EN, check: { ok: true, issues: [] } });
    expect((await kit.garage.post(`/api/cases/${id}/answers`).send({ command_id: cmd(), text: ANSWER_EN, question_id: q.question_id, preview_id: pv.body.preview_id })).status).toBe(200);
    expect(((await customer.get('/api/me')).body.view as CustomerView).questions[0]!.answers[0]!.text).toBe(TE_ANSWER);
  });

  it('no English read-back of the Telugu: NOT CHECKED (read_back_missing), the answer needs the override', async () => {
    kit = await makeKit({ GL_TELUGU: '1' }, { stt: stubStt({ detected: 'en-IN' }), telugu: fakeTelugu({ noReadBack: true }) });
    await login(kit);
    const id = (await create(kit, { customer_language: 'te', mechanic_language: 'en' })).body.case_id as string;
    await kit.garage.post(`/api/cases/${id}/items`).send({ command_id: cmd(), key: 'horn', qty: 1, urgency: 'unspecified' });
    await kit.garage.post(`/api/cases/${id}/send`).send({ command_id: cmd() });
    const { customer } = await customerFor(kit, id);
    await customer.post('/api/me/questions').send({ command_id: cmd(), text: TE_Q });
    const q = (await view(kit, id)).questions[0]!;
    const pv = await kit.garage.post(`/api/cases/${id}/answers/preview`).send({ text: ANSWER_EN, question_id: q.question_id });
    expect(pv.body.back_translation).toBeNull();
    expect(pv.body.check).toMatchObject({ ok: false, issues: [{ kind: 'read_back_missing' }] });
    expect((await kit.garage.post(`/api/cases/${id}/answers`).send({ command_id: cmd(), text: ANSWER_EN, question_id: q.question_id, preview_id: pv.body.preview_id })).body.code).toBe('MEANING_CHECK');
  });
});

describe('DEC-397: voice commands in an English case (GL_VOICE=1)', () => {
  it('command audio in en-IN; English item names in the lexicon; "accept chain urgent" sets urgency from the command (GL-10)', async () => {
    kit = await makeKit({ GL_VOICE: '1' }, { stt: stubStt({ detected: 'en-IN' }) });
    await login(kit);
    const id = (await create(kit, { customer_language: 'hi', mechanic_language: 'en' })).body.case_id as string;
    const m = (await kit.garage.post(`/api/cases/${id}/turns`).send({ command_id: cmd(), text: 'The chain is loose.' })).body.view as MechanicView;
    const chain = m.findings.find((f) => f.key === 'chain_set')!;
    const lex = (await kit.garage.get(`/api/cases/${id}/command-lexicon`)).body as { items: Array<{ key: string; names: string[] }> };
    const names = lex.items.find((i) => i.key === 'chain_set')!.names;
    expect(names).toContain('chain');
    expect(names.every((n) => /^[\p{Script=Latin}\s'()-]+$/u.test(n))).toBe(true);
    const said = 'accept chain urgent';
    const ca = await kit.garage.post(`/api/cases/${id}/command-audio`).set('Content-Type', 'audio/mp4').set('X-Command-Id', cmd()).set('X-Duration-Ms', '1500').send(fakeAudio(said));
    expect(ca.status).toBe(200);
    expect(kit.stt.calls.map((c) => c.language_code)).toEqual(['en-IN']);
    const lines = events(kit, id).length;
    expect((await kit.garage.post(`/api/cases/${id}/findings/accept`).send({ command_id: cmd(), finding_id: chain.finding_id, urgency: 'urgent', source: 'stt', commandId: ca.body.commandId })).status).toBe(200);
    const [turn, proposed] = events(kit, id).slice(lines);
    expect(turn).toMatchObject({ type: 'MECHANIC_TURN', source: 'stt', payload: { corrected_transcript: said } });
    expect(proposed!.payload['item']).toMatchObject({ key: 'chain_set', urgency: 'urgent', urgency_source: 'mechanic_command', urgency_source_phrase: 'urgent' });
    // The command turn yields no finding of its own and the dictated turn still reads as English.
    expect((await view(kit, id)).findings.map((f) => f.key)).toEqual(['chain_set']);
  });

  it('VOICE_URGENCY_NOT_SAID names English examples in an English case', async () => {
    kit = await makeKit({ GL_VOICE: '1' }, { stt: stubStt({ detected: 'en-IN' }) });
    await login(kit);
    const id = (await create(kit, { customer_language: 'hi', mechanic_language: 'en' })).body.case_id as string;
    const m = (await kit.garage.post(`/api/cases/${id}/turns`).send({ command_id: cmd(), text: 'The chain is loose.' })).body.view as MechanicView;
    const ca = await kit.garage.post(`/api/cases/${id}/command-audio`).set('Content-Type', 'audio/mp4').set('X-Command-Id', cmd()).set('X-Duration-Ms', '1500').send(fakeAudio('accept chain'));
    const r = await kit.garage.post(`/api/cases/${id}/findings/accept`).send({ command_id: cmd(), finding_id: m.findings[0]!.finding_id, urgency: 'urgent', source: 'stt', commandId: ca.body.commandId });
    expect(r.status).toBe(409);
    expect(r.body.message).toContain('"urgent"');
  });
});
