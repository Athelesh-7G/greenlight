// DEC-386: a Hindi-speaking mechanic's case over HTTP with stub providers (no network): speech-to-text, findings,
// reasons, questions, answers with the meaning gate, receipt and /verify, for an English and a Telugu customer; no
// 'ta' reaches any provider. Also: restart keeps the choice, Hindi+Hindi / RO / Sample are refused, voice commands.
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

const TURN = 'ब्रेक पैड घिस गया है, तुरंत बदलना है। चेन ढीली है। हॉर्न बाद में देख सकते हैं।';
const ANSWER_HI = 'ब्रेक पैड तुरंत बदलना है, हॉर्न बाद में देख सकते हैं।';
const ANSWER_EN = 'The brake pad must be changed immediately; the horn can be checked later.';
const Q_EN = 'Can the horn wait?';
const Q_HI = 'क्या हॉर्न रुक सकता है?';
const TE_ANSWER = 'బ్రేక్ ప్యాడ్ వెంటనే మార్చాలి, హారన్ తర్వాత చూడవచ్చు.';
const TE_Q = 'హారన్ ఆగవచ్చా?';
const TE_REASON = 'బ్రేక్ ప్యాడ్ అరిగిపోయింది.';
const VERIFY: string = '../client/src/verify/verify-logic.ts';

const create = (k: Kit, body: Record<string, unknown>) => k.garage.post('/api/cases').send({ command_id: cmd(), vehicle_label: 'Hindi bike', customer_name: 'Ravi', ...body });
const view = async (k: Kit, id: string) => (await k.garage.get(`/api/cases/${id}`)).body.view as MechanicView;
const events = (k: Kit, id: string) => k.services.store.get(id)!.lines.map((l) => l.event as unknown as { type: string; source: string; payload: Record<string, unknown> });

/** Every language code any stub provider saw (stt language_code; translation source and target). */
function codesSeen(k: Kit, te?: { calls: Array<{ source: string; target: string }> }): string[] {
  return [...k.stt.calls.map((c) => String(c.language_code)), ...k.translate.calls.flatMap((c) => [c.source, c.target]), ...(te?.calls.flatMap((c) => [c.source, c.target]) ?? [])];
}

async function speakAndRecord(k: Kit, id: string, text: string): Promise<MechanicView> {
  const up = await k.garage.post(`/api/cases/${id}/turns/audio`).set('Content-Type', 'audio/mp4').set('X-Command-Id', cmd()).set('X-Duration-Ms', '4000').send(fakeAudio(text));
  expect(up.status).toBe(200);
  expect(up.body.transcript).toBe(text);
  const r = await k.garage.post(`/api/cases/${id}/turns`).send({ command_id: cmd(), text: up.body.transcript, draft_id: up.body.draft_id });
  expect(r.status).toBe(200);
  return r.body.view as MechanicView;
}

async function acceptAllAndSend(k: Kit, id: string): Promise<void> {
  for (const f of (await view(k, id)).findings.filter((x) => x.status === 'pending')) expect((await k.garage.post(`/api/cases/${id}/findings/accept`).send({ command_id: cmd(), finding_id: f.finding_id })).status).toBe(200);
  expect((await k.garage.post(`/api/cases/${id}/send`).send({ command_id: cmd() })).status).toBe(200);
}

async function confirmAndVerify(k: Kit, id: string, customer: ReturnType<typeof request.agent>): Promise<void> {
  let v = (await customer.get('/api/me')).body.view as CustomerView;
  v = (await customer.post('/api/me/selection').send({ command_id: cmd(), item_ids: v.items.map((i) => i.item_id), deferred_item_ids: [] })).body.view as CustomerView;
  const conf = await customer.post('/api/me/confirm').send({ command_id: cmd(), selection_id: v.selection!.selection_id, expected_total_paise: v.selection!.total_paise });
  expect(conf.status).toBe(200);
  expect(Object.values(k.services.store.get(id)!.state.items).every((i) => i.state === 'APPROVED')).toBe(true);
  const file = (await customer.get('/api/me/receipt.json')).body;
  const { verifyRecord } = (await import(VERIFY)) as { verifyRecord: (f: unknown) => Promise<{ kind: string }> };
  expect((await verifyRecord(file)).kind).toBe('valid');
}

describe('DEC-386: a Hindi-speaking mechanic, English customer (stub providers)', () => {
  it('speech, findings, reasons, question, answer gate, confirm, receipt, /verify; no ta anywhere', async () => {
    const translate = stubTranslate({ [ANSWER_HI]: ANSWER_EN, [ANSWER_EN]: ANSWER_HI, [Q_EN]: Q_HI });
    kit = await makeKit({}, { stt: stubStt({ detected: 'hi-IN' }), translate });
    await login(kit);
    const opened = await create(kit, { customer_language: 'en', mechanic_language: 'hi' });
    expect(opened.status).toBe(201);
    const id = opened.body.case_id as string;
    expect((opened.body.view as MechanicView).mechanic_language).toBe('hi');

    // Speech-to-text: both mechanic calls in hi-IN; the transcribe call carries the Hindi hints.
    const m = await speakAndRecord(kit, id, TURN);
    expect(kit.stt.calls.map((c) => [c.mode, c.language_code])).toEqual([['codemix', 'hi-IN'], ['transcribe', 'hi-IN']]);
    expect(kit.stt.calls[1]!.keyterms).toEqual(keytermsFor(kit.services.cardFor(id), 'customer'));
    expect(kit.stt.calls[0]!.keyterms).toBeUndefined();
    expect(m.findings.map((f) => [f.key, f.urgency])).toEqual([['brake_pad_set', 'urgent'], ['chain_set', 'unspecified'], ['horn', 'can_wait']]);
    const turn = events(kit, id).find((e) => e.type === 'MECHANIC_TURN')!;
    expect(turn.payload['language']).toBe('hi');

    await acceptAllAndSend(kit, id);
    // Reasons go hi -> en; the background reason checks read back en -> hi.
    await new Promise((r) => setTimeout(r, 50));
    expect(kit.translate.calls.filter((c) => c.source === 'hi-IN' && c.target === 'en-IN').length).toBeGreaterThanOrEqual(3);
    const reasons = Object.values(kit.services.store.get(id)!.state.reasons);
    expect(reasons.every((r) => r.target_language === 'en' && r.status === 'ok')).toBe(true);
    const items = (await view(kit, id)).items;
    expect(items.find((i) => i.key === 'brake_pad_set')).toMatchObject({ urgency: 'urgent', urgency_source: 'transcript', urgency_phrase: 'तुरंत बदलना है' });
    expect(items.find((i) => i.key === 'horn')).toMatchObject({ urgency: 'can_wait', urgency_phrase: 'हॉर्न बाद में देख सकते हैं' });

    const { customer } = await customerFor(kit, id);
    const cv = (await customer.get('/api/me')).body.view as CustomerView;
    expect(cv.mechanic_language).toBe('hi');
    expect((await customer.post('/api/me/questions').send({ command_id: cmd(), text: Q_EN })).status).toBe(200);
    const q = (await view(kit, id)).questions[0]!;
    expect(q.translated).toBe(Q_HI);
    expect(events(kit, id).find((e) => e.type === 'QUESTION_ASKED')!.payload['target_language']).toBe('hi');

    const pv = await kit.garage.post(`/api/cases/${id}/answers/preview`).send({ text: ANSWER_HI, question_id: q.question_id });
    expect(pv.body).toMatchObject({ ok: true, translated: ANSWER_EN, back_translation: ANSWER_HI, check: { ok: true, issues: [] } });
    expect((await kit.garage.post(`/api/cases/${id}/answers`).send({ command_id: cmd(), text: ANSWER_HI, question_id: q.question_id, preview_id: pv.body.preview_id })).status).toBe(200);
    const sent = events(kit, id).find((e) => e.type === 'ANSWER_SENT')!;
    expect(sent.payload).toMatchObject({ language: 'hi', corrected_text: ANSWER_HI, translated_text: ANSWER_EN, target_language: 'en', meaning_check: { status: 'passed', issues: [] } });

    await confirmAndVerify(kit, id, customer);
    const codes = codesSeen(kit);
    expect(codes).not.toContain('ta-IN');
    expect(new Set(codes)).toEqual(new Set(['hi-IN', 'en-IN']));
  });

  it('an answer whose English loses the "now" needs the explicit override (recorded)', async () => {
    const bad = 'The brake pad can be changed.';
    kit = await makeKit({}, { stt: stubStt({ detected: 'hi-IN' }), translate: stubTranslate({ [ANSWER_HI]: bad, [bad]: 'ब्रेक पैड बदला जा सकता है।', [Q_EN]: Q_HI }) });
    await login(kit);
    const id = (await create(kit, { customer_language: 'en', mechanic_language: 'hi' })).body.case_id as string;
    await kit.garage.post(`/api/cases/${id}/items`).send({ command_id: cmd(), key: 'horn', qty: 1, urgency: 'unspecified' });
    await kit.garage.post(`/api/cases/${id}/send`).send({ command_id: cmd() });
    const { customer } = await customerFor(kit, id);
    await customer.post('/api/me/questions').send({ command_id: cmd(), text: Q_EN });
    const q = (await view(kit, id)).questions[0]!;
    const pv = await kit.garage.post(`/api/cases/${id}/answers/preview`).send({ text: ANSWER_HI, question_id: q.question_id });
    expect(pv.body.check.ok).toBe(false);
    expect(pv.body.check.issues.map((i: { kind: string }) => i.kind)).toEqual(expect.arrayContaining(['urgency_lost', 'later_lost', 'back_urgency_lost']));
    const refused = await kit.garage.post(`/api/cases/${id}/answers`).send({ command_id: cmd(), text: ANSWER_HI, question_id: q.question_id, preview_id: pv.body.preview_id });
    expect(refused.status).toBe(409);
    expect(refused.body.code).toBe('MEANING_CHECK');
    const ok = await kit.garage.post(`/api/cases/${id}/answers`).send({ command_id: cmd(), text: ANSWER_HI, question_id: q.question_id, preview_id: pv.body.preview_id, override: true });
    expect(ok.status).toBe(200);
    expect(events(kit, id).find((e) => e.type === 'ANSWER_SENT')!.payload['meaning_check']).toMatchObject({ status: 'override' });
  });

  it('GL-12: a Hindi case refuses a Tamil transcript or a ta-IN detection with "Please speak Hindi."', async () => {
    kit = await makeKit({}, { stt: stubStt({ detected: 'ta-IN' }) });
    await login(kit);
    const id = (await create(kit, { customer_language: 'en', mechanic_language: 'hi' })).body.case_id as string;
    const up = await kit.garage.post(`/api/cases/${id}/turns/audio`).set('Content-Type', 'audio/mp4').set('X-Command-Id', cmd()).set('X-Duration-Ms', '3000').send(fakeAudio('சப் லேலோ அண்ணா'));
    expect(up.status).toBe(422);
    expect(up.body).toMatchObject({ code: 'UNSUPPORTED_LANGUAGE', message: 'I could not understand this language. Please speak Hindi.' });
    await kit.close();
    kit = await makeKit({}, { stt: stubStt({ detected: null }) });
    await login(kit);
    const id2 = (await create(kit, { customer_language: 'en', mechanic_language: 'hi' })).body.case_id as string;
    const up2 = await kit.garage.post(`/api/cases/${id2}/turns/audio`).set('Content-Type', 'audio/mp4').set('X-Command-Id', cmd()).set('X-Duration-Ms', '3000').send(fakeAudio('பிரேக் பேட் தேஞ்சிருக்கு'));
    expect(up2.body.code).toBe('UNSUPPORTED_LANGUAGE');
  });
});

/** hi -> te gives a Telugu reason or answer; te -> hi reads it back (or fails, when `noReadBack`); a Telugu question goes to Hindi. */
function fakeTelugu(opts: { noReadBack?: boolean } = {}): TeluguTranslator & { calls: Array<{ source: string; target: string }> } {
  const calls: Array<{ source: string; target: string }> = [];
  return {
    calls,
    label: 'stub/sarvam-translate:v1',
    async translate(text, source, target) {
      calls.push({ source, target });
      if (source === 'hi-IN') return text === ANSWER_HI ? TE_ANSWER : TE_REASON;
      if (text === TE_Q) return Q_HI;
      if (opts.noReadBack) throw new Error('read-back unavailable');
      return text === TE_ANSWER ? ANSWER_HI : 'ब्रेक पैड घिस गया है।';
    },
  };
}

describe('DEC-386: a Hindi-speaking mechanic, Telugu customer (stub providers)', () => {
  it('reasons and answers hi -> te, question te -> hi, gate through the Hindi read-back; confirm, receipt, /verify; no ta anywhere', async () => {
    const te = fakeTelugu();
    kit = await makeKit({ GL_TELUGU: '1' }, { stt: stubStt({ detected: 'hi-IN' }), telugu: te });
    await login(kit);
    const opened = await create(kit, { customer_language: 'te', mechanic_language: 'hi' });
    expect(opened.status).toBe(201);
    const id = opened.body.case_id as string;
    await speakAndRecord(kit, id, TURN);
    await acceptAllAndSend(kit, id);
    expect(te.calls[0]).toEqual({ source: 'hi-IN', target: 'te-IN' });
    // Mayura never sees Telugu
    expect(kit.translate.calls.filter((c) => c.source === 'te-IN' || c.target === 'te-IN')).toEqual([]);
    const { customer } = await customerFor(kit, id);
    expect((await customer.post('/api/me/questions').send({ command_id: cmd(), text: TE_Q })).status).toBe(200);
    const q = (await view(kit, id)).questions[0]!;
    expect(q.translated).toBe(Q_HI);
    const pv = await kit.garage.post(`/api/cases/${id}/answers/preview`).send({ text: ANSWER_HI, question_id: q.question_id });
    expect(pv.body).toMatchObject({ ok: true, translated: TE_ANSWER, back_translation: ANSWER_HI, check: { ok: true, issues: [] } });
    expect((await kit.garage.post(`/api/cases/${id}/answers`).send({ command_id: cmd(), text: ANSWER_HI, question_id: q.question_id, preview_id: pv.body.preview_id })).status).toBe(200);
    expect(((await customer.get('/api/me')).body.view as CustomerView).questions[0]!.answers[0]!.text).toBe(TE_ANSWER);
    await confirmAndVerify(kit, id, customer);
    const codes = codesSeen(kit, te);
    expect(codes).not.toContain('ta-IN');
    expect(new Set(codes)).toEqual(new Set(['hi-IN', 'te-IN']));
  });

  it('no Hindi read-back of the Telugu: the answer is NOT CHECKED (read_back_missing) and needs the override', async () => {
    kit = await makeKit({ GL_TELUGU: '1' }, { stt: stubStt({ detected: 'hi-IN' }), telugu: fakeTelugu({ noReadBack: true }) });
    await login(kit);
    const id = (await create(kit, { customer_language: 'te', mechanic_language: 'hi' })).body.case_id as string;
    await kit.garage.post(`/api/cases/${id}/items`).send({ command_id: cmd(), key: 'horn', qty: 1, urgency: 'unspecified' });
    await kit.garage.post(`/api/cases/${id}/send`).send({ command_id: cmd() });
    const { customer } = await customerFor(kit, id);
    await customer.post('/api/me/questions').send({ command_id: cmd(), text: TE_Q });
    const q = (await view(kit, id)).questions[0]!;
    const pv = await kit.garage.post(`/api/cases/${id}/answers/preview`).send({ text: ANSWER_HI, question_id: q.question_id });
    expect(pv.body.back_translation).toBeNull();
    expect(pv.body.check).toMatchObject({ ok: false, issues: [{ kind: 'read_back_missing' }] });
    const refused = await kit.garage.post(`/api/cases/${id}/answers`).send({ command_id: cmd(), text: ANSWER_HI, question_id: q.question_id, preview_id: pv.body.preview_id });
    expect(refused.body.code).toBe('MEANING_CHECK');
  });
});

describe('DEC-386: choosing, storing and refusing the mechanic language', () => {
  it('Hindi + Hindi is refused (400 SAME_LANGUAGE) and nothing is written', async () => {
    kit = await makeKit({});
    await login(kit);
    const r = await create(kit, { customer_language: 'hi', mechanic_language: 'hi' });
    expect(r.status).toBe(400);
    expect(r.body.code).toBe('SAME_LANGUAGE');
    expect(kit.services.store.caseIds()).toEqual([]);
  });

  it('Hindi is garage only (RO refused), Live only (Sample refused), and only ta | hi | en are accepted (DEC-397)', async () => {
    kit = await makeKit({ GL_DOMAIN_RO: '1' });
    await login(kit);
    expect((await create(kit, { customer_language: 'en', mechanic_language: 'hi', domain: 'ro' })).body.code).toBe('MECHANIC_LANGUAGE_UNAVAILABLE');
    for (const bad of ['te', 'auto', 1]) expect((await create(kit, { customer_language: 'en', mechanic_language: bad })).status).toBe(400);
    expect(kit.services.store.caseIds()).toEqual([]);
    const dir = mkdtempSync(path.join(os.tmpdir(), 'gl-hi-sample-'));
    const services = await createServices(loadConfig({ DATA_DIR: path.join(dir, 'data'), CLIENT_DIST: dir, GL_GLOSS: 'off' }), { log: () => {} });
    try {
      expect(services.config.mode).toBe('sample');
      const r = await request.agent(createApp(services)).post('/api/cases').send({ command_id: cmd(), vehicle_label: 'x', customer_language: 'en', mechanic_language: 'hi' });
      expect(r.body.code).toBe('MECHANIC_LANGUAGE_UNAVAILABLE');
    } finally {
      services.stop();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('restart keeps the choice (DATA_DIR/mechanic-language.json); a Tamil case stores nothing; delete removes it', async () => {
    kit = await makeKit({});
    await login(kit);
    const hiId = (await create(kit, { customer_language: 'en', mechanic_language: 'hi' })).body.case_id as string;
    const taId = (await create(kit, { customer_language: 'hi' })).body.case_id as string;
    expect(kit.services.mechLangOf(hiId)).toBe('hi');
    expect(kit.services.mechLangOf(taId)).toBe('ta');
    expect(kit.services.mechanicLanguage.has(taId)).toBe(false);
    // a repeated open (same command id) keeps the stored language
    const again = await kit.garage.post('/api/cases').send({ command_id: 'repeat-open-1', vehicle_label: 'x', customer_language: 'en', mechanic_language: 'hi' });
    const again2 = await kit.garage.post('/api/cases').send({ command_id: 'repeat-open-1', vehicle_label: 'x', customer_language: 'en', mechanic_language: 'hi' });
    expect([again.status, again2.status]).toEqual([201, 200]);
    const config = kit.services.config;
    kit.services.stop();
    const reopened = await createServices(config, { sttProvider: stubStt(), translateProvider: stubTranslate(), ttsProvider: null, log: () => {} });
    try {
      expect(reopened.mechLangOf(hiId)).toBe('hi');
      expect(reopened.mechLangOf(taId)).toBe('ta');
      expect(reopened.mechanicViewFor(hiId)?.mechanic_language).toBe('hi');
      expect(reopened.mechanicViewFor(taId)?.mechanic_language).toBeUndefined();
      await reopened.deleteCase(hiId);
      expect(reopened.mechanicLanguage.has(hiId)).toBe(false);
    } finally {
      reopened.stop();
    }
  });

  it('a typed turn in a Hindi case records language hi from the server, whatever the client sends', async () => {
    kit = await makeKit({});
    await login(kit);
    const id = (await create(kit, { customer_language: 'en', mechanic_language: 'hi' })).body.case_id as string;
    const smuggled = await kit.garage.post(`/api/cases/${id}/turns`).send({ command_id: cmd(), text: TURN, language: 'ta' });
    expect(smuggled.status).toBe(400);
    const r = await kit.garage.post(`/api/cases/${id}/turns`).send({ command_id: cmd(), text: TURN });
    expect(r.status).toBe(200);
    expect(events(kit, id).filter((e) => e.type === 'MECHANIC_TURN').map((e) => e.payload['language'])).toEqual(['hi']);
  });

  it('the Tamil live clip is not offered in a Hindi case (409 CLIP_LANGUAGE, no provider call)', async () => {
    kit = await makeKit({ GL_LIVE_CLIP: '1' });
    await login(kit);
    const id = (await create(kit, { customer_language: 'en', mechanic_language: 'hi' })).body.case_id as string;
    const r = await kit.garage.post(`/api/cases/${id}/live-clip`).send({ command_id: cmd() });
    expect(r.status).toBe(409);
    expect(r.body.code).toBe('CLIP_LANGUAGE');
    expect(kit.stt.calls).toEqual([]);
  });
});

describe('DEC-386: a Tamil case is unchanged', () => {
  it('Tamil speech-to-text, translation and turn events are what they were (ta-IN, DEC-178 hints, no language field change)', async () => {
    kit = await makeKit({});
    await login(kit);
    const id = (await create(kit, { customer_language: 'hi' })).body.case_id as string;
    expect((await view(kit, id)).mechanic_language).toBeUndefined();
    const text = 'Brake pad தேஞ்சிருக்கு, உடனே மாத்தணும். Horn அப்புறம் பார்த்துக்கலாம்.';
    await speakAndRecord(kit, id, text);
    expect(kit.stt.calls).toEqual([
      { model: 'saaras:v4', mode: 'codemix', language_code: 'ta-IN' },
      { model: 'saaras:v4', mode: 'transcribe', language_code: 'ta-IN', keyterms: keytermsFor(kit.services.cardFor(id), 'mechanic') },
    ]);
    expect(events(kit, id).find((e) => e.type === 'MECHANIC_TURN')!.payload['language']).toBe('ta');
    await acceptAllAndSend(kit, id);
    expect(new Set(kit.translate.calls.map((c) => `${c.source}>${c.target}`))).toEqual(new Set(['ta-IN>hi-IN', 'hi-IN>ta-IN']));
  });
});

describe('DEC-386: voice commands in a Hindi case (GL_VOICE=1)', () => {
  it('command audio is transcribed in hi-IN (one call); the lexicon has Hindi names; "चेन तुरंत ले लो" sets urgency from the command (GL-10)', async () => {
    kit = await makeKit({ GL_VOICE: '1' }, { stt: stubStt({ detected: 'hi-IN' }) });
    await login(kit);
    const id = (await create(kit, { customer_language: 'en', mechanic_language: 'hi' })).body.case_id as string;
    const m = (await kit.garage.post(`/api/cases/${id}/turns`).send({ command_id: cmd(), text: 'चेन ढीली है।' })).body.view as MechanicView;
    const chain = m.findings.find((f) => f.key === 'chain_set')!;
    expect(chain.urgency).toBe('unspecified');
    const lex = (await kit.garage.get(`/api/cases/${id}/command-lexicon`)).body as { items: Array<{ key: string; names: string[] }> };
    expect(lex.items.find((i) => i.key === 'chain_set')!.names).toContain('चेन');
    const said = 'चेन तुरंत ले लो';
    const ca = await kit.garage.post(`/api/cases/${id}/command-audio`).set('Content-Type', 'audio/mp4').set('X-Command-Id', cmd()).set('X-Duration-Ms', '1500').send(fakeAudio(said));
    expect(ca.status).toBe(200);
    expect(ca.body.transcript).toBe(said);
    expect(kit.stt.calls.map((c) => c.language_code)).toEqual(['hi-IN']);
    const lines = events(kit, id).length;
    const r = await kit.garage.post(`/api/cases/${id}/findings/accept`).send({ command_id: cmd(), finding_id: chain.finding_id, urgency: 'urgent', source: 'stt', commandId: ca.body.commandId });
    expect(r.status).toBe(200);
    const [turn, proposed] = events(kit, id).slice(lines);
    expect(turn).toMatchObject({ type: 'MECHANIC_TURN', source: 'stt', payload: { language: 'hi', corrected_transcript: said } });
    expect(proposed!.payload['item']).toMatchObject({ key: 'chain_set', urgency: 'urgent', urgency_source: 'mechanic_command', urgency_source_phrase: 'तुरंत' });
  });

  it('VOICE_URGENCY_NOT_SAID names Hindi examples in a Hindi case', async () => {
    kit = await makeKit({ GL_VOICE: '1' }, { stt: stubStt({ detected: 'hi-IN' }) });
    await login(kit);
    const id = (await create(kit, { customer_language: 'en', mechanic_language: 'hi' })).body.case_id as string;
    const m = (await kit.garage.post(`/api/cases/${id}/turns`).send({ command_id: cmd(), text: 'चेन ढीली है।' })).body.view as MechanicView;
    const ca = await kit.garage.post(`/api/cases/${id}/command-audio`).set('Content-Type', 'audio/mp4').set('X-Command-Id', cmd()).set('X-Duration-Ms', '1500').send(fakeAudio('चेन ले लो'));
    const r = await kit.garage.post(`/api/cases/${id}/findings/accept`).send({ command_id: cmd(), finding_id: m.findings[0]!.finding_id, urgency: 'urgent', source: 'stt', commandId: ca.body.commandId });
    expect(r.status).toBe(409);
    expect(r.body.message).toContain('तुरंत');
  });
});
