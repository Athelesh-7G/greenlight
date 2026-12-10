// B6 Tasks 2, 4, 10: Sample mode over HTTP with a self-contained fixture library (not the real recordings).
// Endpoint security, both cookies in one browser, scenario-step vs exact-text-match, NEEDS_KEY, optional audio,
// zero network, and no canned fallback in Live mode.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { verifyChain } from '../src/ledger/chain.ts';
import { ProviderError } from '../src/speech/http.ts';
import { audioSha, emptyManifest, libraryFrom, sttKey, translateKey, ttsKey, type Manifest } from '../src/speech/recorded.ts';
import { extractFindings } from '../src/understand/findings.ts';
import { stripVocative } from '../src/understand/translation.ts';
import { loadRateCardFile } from '../src/ledger/rate-card-file.ts';
import { cmd, makeKit, stubTranslate, type Kit } from './test-kit.ts';
import type { CustomerView, MechanicView } from './view-types.ts';

const card = loadRateCardFile(path.resolve('config/rate-card.json'));
const META = { captured_at: '2026-11-29T06:00:00.000Z', scenario_id: 'T1' };
const TRANSCRIPT = 'front brake pad ரொம்ப தேஞ்சிருக்கு, இதை urgent மாற்றணும். horn work ஆகல. அதை அப்புறம் பார்த்துக்கலாம்.';
const QUESTION = 'ब्रेक अभी बदलना ज़रूरी है क्या?';
const ANSWER = 'பிரேக்கை உடனே மாத்தணும். ஹாரன் பிறகு பார்க்கலாம்.';
const ANSWER_HI = 'ब्रेक तुरंत बदलना होगा। हॉर्न बाद में देख लेंगे।';
const CLIP = Buffer.from('maintainer m4a bytes (fixture)');
const QCLIP_SHA = createHash('sha256').update('synthetic customer question (not present)').digest('hex');
const TTS_WAV = Buffer.from('RIFF recorded answer audio');
const MT = { model: 'mayura:v1', mode: 'code-mixed' } as const;

function tr(source: string, target: string, input: string, output: string, step: string) {
  return { hash: translateKey({ ...MT, source, target, text: input }), ...MT, source, target, speaker_gender: 'Male', input, output, purpose: step, ...META, step_id: step };
}
function stt(sha: string, mode: string, lang: string | null, keyterms: boolean, transcript: string, voice: 'maintainer' | 'synthetic_customer', step: string) {
  return { hash: sttKey(sha, { model: 'saaras:v4', mode, language_code: lang, keyterms }), audio_sha256: sha, model: 'saaras:v4', mode, language_code: lang, keyterms, keyterms_count: keyterms ? 10 : 0, transcript, detected_language: lang ?? 'hi-IN', language_probability: 0.9, voice, ...META, step_id: step };
}

function fixture(): Manifest {
  const m = emptyManifest();
  const sha = audioSha(CLIP);
  m.clips.push({ clip_id: 't1-findings', audio_sha256: sha, mime: 'audio/mp4', duration_ms: 9000, voice: 'maintainer', file: 'samples/t1.m4a', committed: true, text: null, ...META, step_id: 'findings' });
  m.clips.push({ clip_id: 't1-question', audio_sha256: QCLIP_SHA, mime: 'audio/wav', duration_ms: 3000, voice: 'synthetic_customer', file: 'recorded-audio/t1-question.wav', committed: false, text: QUESTION, ...META, step_id: 'question' });
  m.stt.push(stt(sha, 'codemix', 'ta-IN', false, TRANSCRIPT, 'maintainer', 'findings'));
  m.stt.push(stt(sha, 'transcribe', 'ta-IN', true, TRANSCRIPT, 'maintainer', 'findings'));
  m.stt.push(stt(QCLIP_SHA, 'transcribe', null, true, QUESTION, 'synthetic_customer', 'question'));
  for (const f of extractFindings(TRANSCRIPT, card).findings) {
    const sent = stripVocative(f.source_phrase).trim();
    m.translate.push(tr('ta-IN', 'hi-IN', sent, f.key === 'horn' ? 'हॉर्न काम नहीं कर रहा। बाद में देख लेंगे।' : 'आगे का ब्रेक पैड बहुत घिस गया है, इसे तुरंत बदलना है।', `reason:${f.key}`));
  }
  m.translate.push(tr('hi-IN', 'ta-IN', QUESTION, 'பிரேக்கை இப்போதே மாற்ற வேண்டுமா?', 'question'));
  m.translate.push(tr('ta-IN', 'hi-IN', ANSWER, ANSWER_HI, 'answer'));
  m.translate.push(tr('hi-IN', 'ta-IN', ANSWER_HI, 'பிரேக்கை உடனே மாற்ற வேண்டும். ஹாரனை பிறகு பார்க்கலாம்.', 'answer-back'));
  m.tts.push({ hash: ttsKey({ model: 'bulbul:v4-flash', language_code: 'hi-IN', speaker: 'aparna_hi_customer', text: ANSWER_HI }), model: 'bulbul:v4-flash', language_code: 'hi-IN', speaker: 'aparna_hi_customer', pace: 1, text: ANSWER_HI, audio_file: 'answer.wav', audio_sha256: audioSha(TTS_WAV), bytes: TTS_WAV.length, chunks: 1, ...META, step_id: 'answer-audio' });
  return m;
}

let samplesDir: string;
const scenario = {
  id: 'T1',
  order: 1,
  title: 'Test scenario',
  summary: 'fixture',
  vehicle_label: 'Sample T1 · Test bike',
  customer_name: 'Deepak',
  customer_name_ta: 'தீபக்',
  customer_language: 'hi',
  findings_clip: { clip_id: 't1-findings', file: 'samples/t1.m4a', voice: 'maintainer' },
  answer: { text_id: 't1-answer' },
  customer_lines: [{ line_id: 'question', text_hi: QUESTION, clip_id: 't1-question' }],
  texts: [{ text_id: 't1-answer', text_ta: ANSWER, label: 'Selvam types his answer' }],
  price_edit: null,
  note: null,
};

beforeAll(() => {
  samplesDir = mkdtempSync(path.join(os.tmpdir(), 'gl-samples-'));
  mkdirSync(path.join(samplesDir, 'scenarios'));
  mkdirSync(path.join(samplesDir, 'recorded-audio'));
  writeFileSync(path.join(samplesDir, 'scenarios', 'T1.json'), JSON.stringify(scenario));
  writeFileSync(path.join(samplesDir, 't1.m4a'), CLIP);
  writeFileSync(path.join(samplesDir, 'recorded-audio', 'answer.wav'), TTS_WAV);
});
afterAll(() => rmSync(samplesDir, { recursive: true, force: true }));

const lib = () => libraryFrom(fixture(), { audioDir: path.join(samplesDir, 'recorded-audio'), samplesDir });
const sampleKit = (env: Record<string, string> = {}, opts: Parameters<typeof makeKit>[1] = {}) => makeKit({ SARVAM_API_KEY: '', GARAGE_PASSCODE: '', GL_SAMPLES_DIR: samplesDir, ...env }, { library: lib(), ...opts });
const mv = (b: unknown) => (b as { view: MechanicView }).view;
const cv = (b: unknown) => (b as { view: CustomerView }).view;

async function start(kit: Kit) {
  const agent = request.agent(kit.app);
  const r = await agent.post('/api/sample/start').send({ scenario_id: 'T1', command_id: cmd() });
  expect(r.status).toBe(201);
  return { agent, caseId: r.body.case_id as string, cookies: r.headers['set-cookie'] as unknown as string[] };
}

describe('B6 Sample mode over HTTP (fixture library)', () => {
  let kit: Kit;
  afterEach(async () => {
    vi.restoreAllMocks();
    await kit?.close();
  });

  it('sample endpoints answer 404 in Live mode unless GL_SAMPLE_ENABLED=1', async () => {
    kit = await makeKit({ GL_SAMPLES_DIR: samplesDir }, { library: lib() });
    expect((await kit.garage.get('/api/sample/scenarios')).status).toBe(404);
    expect((await kit.garage.post('/api/sample/start').send({ scenario_id: 'T1', command_id: cmd() })).status).toBe(404);
    await kit.close();
    kit = await makeKit({ GL_SAMPLES_DIR: samplesDir, GL_SAMPLE_ENABLED: '1' }, { library: lib() });
    expect((await kit.garage.get('/api/sample/scenarios')).body.scenarios[0]).toMatchObject({ id: 'T1', findings: { clip_id: 't1-findings', audio_available: true }, customer_lines: [{ line_id: 'question', audio_available: false }] });
  });

  it('start sets both cookies (HttpOnly, SameSite=Lax, Path=/) and both roles work in one browser on that case only', async () => {
    kit = await sampleKit();
    const { agent, caseId, cookies } = await start(kit);
    expect(caseId).toMatch(/^s-t1-[0-9a-f]{12}$/);
    const g = cookies.find((c) => c.startsWith('gl_garage='))!;
    const c = cookies.find((x) => x.startsWith('gl_customer='))!;
    for (const k of [g, c]) {
      expect(k).toMatch(/; Path=\//);
      expect(k).toMatch(/; HttpOnly/);
      expect(k).toMatch(/; SameSite=Lax/);
      expect(k).not.toMatch(/; Secure/); // plain http in tests; Secure is set when the request is https
    }
    expect((await agent.get(`/api/cases/${caseId}`)).status).toBe(200);
    expect((await agent.get('/api/me')).status).toBe(200);
    expect((await agent.get('/api/cases')).body.cases.map((x: { case_id: string }) => x.case_id)).toEqual([caseId]);
    // The scoped garage session opens nothing else.
    expect((await agent.post('/api/cases').send({ command_id: cmd(), vehicle_label: 'x', customer_language: 'hi' })).body.code).toBe('SAMPLE_SESSION');
    const other = await kit.garage.post('/api/cases').send({ command_id: cmd(), vehicle_label: 'other', customer_language: 'hi' });
    expect((await agent.get(`/api/cases/${other.body.case_id}`)).status).toBe(403);
    // Leave: both cookies cleared, sessions revoked.
    expect((await agent.post('/api/sample/leave')).status).toBe(200);
    expect((await agent.get('/api/me')).status).toBe(401);
  });

  it('a scoped sample session never opens a passcode-protected live case (live mode + GL_SAMPLE_ENABLED=1)', async () => {
    kit = await makeKit({ GL_SAMPLES_DIR: samplesDir, GL_SAMPLE_ENABLED: '1' }, { library: lib() });
    const { agent, caseId } = await start(kit);
    expect((await agent.get(`/api/cases/${caseId}`)).status).toBe(200);
    expect((await agent.get('/api/cases')).body.cases).toHaveLength(1);
    expect((await agent.post('/api/cases').send({ command_id: cmd(), vehicle_label: 'x', customer_language: 'hi' })).status).toBe(403);
    expect((await request(kit.app).get('/api/cases')).status).toBe(401); // without the sample cookie: passcode as before
  });

  it('full flow on recorded results: clip by bytes, reasons, question, answer, audio only where a file exists, confirm, receipt, verify; zero network', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => Promise.reject(new Error('network blocked')));
    kit = await sampleKit();
    const { agent, caseId } = await start(kit);
    // Selvam records: the clip goes through the normal upload path and is found by its audio hash.
    const up = await agent.post(`/api/cases/${caseId}/turns/audio`).set('content-type', 'audio/mp4').set('x-command-id', 'clip-1').set('x-duration-ms', '9000').send(CLIP);
    expect(up.body).toMatchObject({ transcript: TRANSCRIPT, provenance: [{ stage: 'stt', source: 'recorded', model: 'saaras:v4', match: 'scenario-step', voice: 'maintainer' }, { stage: 'stt_translation_source' }] });
    let m = mv((await agent.post(`/api/cases/${caseId}/turns`).send({ command_id: cmd(), text: TRANSCRIPT, draft_id: 'clip-1' })).body);
    expect(m.turns[0]!.provenance[0]).toMatchObject({ label: 'Recorded from Sarvam · Saaras v4', voice_label: null });
    for (const f of m.findings.filter((x) => x.kind === 'match')) m = mv((await agent.post(`/api/cases/${caseId}/findings/accept`).send({ command_id: cmd(), finding_id: f.finding_id })).body);
    m = mv((await agent.post(`/api/cases/${caseId}/send`).send({ command_id: cmd() })).body);
    expect(m.items.map((i) => [i.key, i.reason.status, i.reason.provenance?.label, i.reason.provenance?.match_label])).toEqual([
      ['brake_pad_set', 'ok', 'Recorded from Sarvam · Mayura v1', null],
      ['horn', 'ok', 'Recorded from Sarvam · Mayura v1', null],
    ]);
    let c = cv((await agent.get('/api/me')).body);
    expect(c.mode).toBe('sample');
    expect(c.items[0]!.reason).toMatchObject({ text: 'आगे का ब्रेक पैड बहुत घिस गया है, इसे तुरंत बदलना है।', provenance: { source: 'recorded', step_id: 'reason:brake_pad_set' } });
    // Item audio was not recorded in this fixture: text only, and the audio route says so (no call, no fallback).
    expect(c.items[0]!.has_audio).toBe(false);
    expect((await agent.get(`/api/me/audio/item/${c.items[0]!.item_id}`)).body.code).toBe('NEEDS_KEY');
    // Deepak asks with the recorded line (its synthetic audio is not in this checkout: looked up by hash).
    const line = await agent.post('/api/me/sample/line').send({ command_id: 'q-1', line_id: 'question' });
    expect(line.body).toMatchObject({ transcript: QUESTION, intent: { kind: 'question' }, provenance: [{ voice: 'synthetic_customer', source: 'recorded' }] });
    c = cv((await agent.post('/api/me/questions').send({ command_id: cmd(), text: QUESTION, draft_id: 'q-1' })).body);
    expect(c.questions[0]!.provenance[0]).toMatchObject({ label: 'Recorded from Sarvam · Saaras v4', voice_label: 'Synthetic customer voice' });
    m = mv((await agent.get(`/api/cases/${caseId}`)).body);
    expect(m.questions[0]).toMatchObject({ translated: 'பிரேக்கை இப்போதே மாற்ற வேண்டுமா?' });
    // Selvam answers with the scenario text: preview (recorded + back), meaning gate computed live, send.
    expect((await agent.post(`/api/cases/${caseId}/sample/text`).send({ text_id: 't1-answer' })).body.text).toBe(ANSWER);
    const pv = await agent.post(`/api/cases/${caseId}/answers/preview`).send({ text: ANSWER, question_id: m.questions[0]!.question_id });
    expect(pv.body).toMatchObject({ translated: ANSWER_HI, check: { ok: true }, provenance: { match: 'scenario-step' } });
    m = mv((await agent.post(`/api/cases/${caseId}/answers`).send({ command_id: cmd(), text: ANSWER, question_id: m.questions[0]!.question_id, preview_id: pv.body.preview_id })).body);
    c = cv((await agent.get('/api/me')).body);
    const ans = c.questions[0]!.answers[0]!;
    expect(ans).toMatchObject({ text: ANSWER_HI, has_audio: true, provenance: { label: 'Recorded from Sarvam · Mayura v1' } });
    const audio = await agent.get(`/api/me/audio/answer/${ans.answer_id}`).buffer(true).parse((res, done) => {
      const chunks: Buffer[] = [];
      res.on('data', (d: Buffer) => chunks.push(d));
      res.on('end', () => done(null, Buffer.concat(chunks)));
    });
    expect(Buffer.compare(audio.body as Buffer, TTS_WAV)).toBe(0);
    // Greenlight's own logic runs live: budget, selection, read-back text, confirm by tap.
    c = cv((await agent.post('/api/me/budget').send({ command_id: cmd(), amount_paise: 70000 })).body);
    expect(c.options.kind).toBe('options');
    c = cv((await agent.post('/api/me/selection').send({ command_id: cmd(), item_ids: c.items.map((i) => i.item_id), deferred_item_ids: [] })).body);
    expect(c.selection).toMatchObject({ total_paise: 70000, has_audio: false });
    c = cv((await agent.post('/api/me/confirm').send({ command_id: cmd(), selection_id: c.selection!.selection_id, expected_total_paise: 70000 })).body);
    expect(c.summary.total_paise).toBe(70000);
    expect((await agent.get('/api/me/receipt')).body.receipt.total_paise).toBe(70000);
    const lines = kit.services.store.get(caseId)!.lines;
    expect(verifyChain(lines).ok).toBe(true);
    const reasons = lines.filter((l) => l.event.type === 'REASON_TRANSLATED').map((l) => (l.event.payload as { provenance?: Array<{ source: string }> }).provenance?.[0]?.source);
    expect(reasons).toEqual(['recorded', 'recorded']);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(existsSync(path.join(kit.dir, 'data', 'usage.jsonl'))).toBe(false);
  });

  it('typed text identical to a recorded phrase is labelled "Matches a recorded result", not a new translation', async () => {
    kit = await sampleKit();
    const { agent, caseId } = await start(kit);
    let m = mv((await agent.post(`/api/cases/${caseId}/turns`).send({ command_id: cmd(), text: TRANSCRIPT })).body);
    for (const f of m.findings.filter((x) => x.kind === 'match')) m = mv((await agent.post(`/api/cases/${caseId}/findings/accept`).send({ command_id: cmd(), finding_id: f.finding_id })).body);
    m = mv((await agent.post(`/api/cases/${caseId}/send`).send({ command_id: cmd() })).body);
    expect(m.items[0]!.reason.provenance).toMatchObject({ source: 'recorded', match_label: 'Matches a recorded result' });
    const c = cv((await agent.get('/api/me')).body);
    expect(c.items[0]!.reason!.provenance!.match_label).toBe('Matches a recorded result');
    const ev = kit.services.store.get(caseId)!.lines.find((l) => l.event.type === 'REASON_TRANSLATED')!.event.payload as { provenance: Array<{ match: string }> };
    expect(ev.provenance[0]!.match).toBe('exact-text-match');
  });

  it('new text, an edited transcript or the judge\'s own recording says NEEDS_KEY; everything else stays usable', async () => {
    kit = await sampleKit();
    const { agent, caseId } = await start(kit);
    const own = await agent.post(`/api/cases/${caseId}/turns/audio`).set('content-type', 'audio/webm').set('x-command-id', 'mine').set('x-duration-ms', '3000').send(Buffer.from('my own voice'));
    expect(own.status).toBe(422);
    expect(own.body).toEqual({ code: 'NEEDS_KEY', category: 'needs_key', message: 'Transcribing a new recording needs a Sarvam key. Use a recorded clip or add a key to run this live.' });
    const edited = TRANSCRIPT.replace('ரொம்ப', 'கொஞ்சம்');
    let m = mv((await agent.post(`/api/cases/${caseId}/turns`).send({ command_id: cmd(), text: edited })).body);
    for (const f of m.findings.filter((x) => x.kind === 'match')) m = mv((await agent.post(`/api/cases/${caseId}/findings/accept`).send({ command_id: cmd(), finding_id: f.finding_id })).body);
    m = mv((await agent.post(`/api/cases/${caseId}/send`).send({ command_id: cmd() })).body);
    const brake = m.items.find((i) => i.key === 'brake_pad_set')!;
    expect(brake.reason).toMatchObject({ status: 'failed', category: 'needs_key', message: 'Translating new text needs a Sarvam key. Use a recorded clip or add a key to run this live.' });
    expect(brake.state).toBe('SENT'); // extraction, price and sending are Greenlight's own: they still work
    expect(m.items.find((i) => i.key === 'horn')!.reason.status).toBe('ok'); // unchanged text reuses its recording
    {
      const q = await agent.post('/api/me/questions').send({ command_id: cmd(), text: 'क्या हॉर्न ज़रूरी है?' });
      const view = cv(q.body);
      expect(view.questions[0]!.text).toBe('क्या हॉर्न ज़रूरी है?');
      m = mv((await agent.get(`/api/cases/${caseId}`)).body);
      expect(m.questions[0]!.translation_status).toBe('failed');
      const pv = await agent.post(`/api/cases/${caseId}/answers/preview`).send({ text: 'நாளைக்கு வாங்க.', question_id: m.questions[0]!.question_id });
      expect(pv.status).toBe(409);
      expect(pv.body).toMatchObject({ code: 'NEEDS_KEY', message: 'Translating new text needs a Sarvam key. Use a recorded clip or add a key to run this live.' });
    }
    expect(kit.services.store.get(caseId)!.lines.some((l) => l.event.type === 'PROVIDER_FAULT')).toBe(false);
  });

  it('Live mode never falls back to a recording: a failing live provider stays a failure even for a recorded text', async () => {
    const failing = stubTranslate({}, { fail: () => new ProviderError('network', '/translate network error: ENOTFOUND', null, null, 2) });
    kit = await makeKit({ GL_SAMPLES_DIR: samplesDir, GL_SAMPLE_ENABLED: '1' }, { library: lib(), translate: failing });
    await kit.garage.post('/api/garage/login').send({ passcode: 'test-passcode-1234' });
    const created = await kit.garage.post('/api/cases').send({ command_id: cmd(), vehicle_label: 'Live bike', customer_language: 'hi' });
    const id = created.body.case_id as string;
    expect(kit.services.isSampleCase(id)).toBe(false);
    let m = mv((await kit.garage.post(`/api/cases/${id}/turns`).send({ command_id: cmd(), text: TRANSCRIPT })).body);
    for (const f of m.findings.filter((x) => x.kind === 'match')) m = mv((await kit.garage.post(`/api/cases/${id}/findings/accept`).send({ command_id: cmd(), finding_id: f.finding_id })).body);
    m = mv((await kit.garage.post(`/api/cases/${id}/send`).send({ command_id: cmd() })).body);
    expect(m.items.map((i) => i.reason.status)).toEqual(['failed', 'failed']);
    expect(m.items[0]!.reason.category).toBe('no_response');
    expect(m.items[0]!.reason.translated).toBeNull();
    expect(failing.calls.length).toBeGreaterThan(0);
    expect(m.mode).toBe('live');
  });
});

describe('B11 public-hosting safety', () => {
  let kit: Kit;
  afterEach(async () => {
    await kit?.close();
  });
  it('keeps at most GL_MAX_SAMPLE_CASES guided-demo cases (oldest removed first); a new start still works', async () => {
    kit = await sampleKit({ GL_MAX_SAMPLE_CASES: '10' });
    const ids: string[] = [];
    for (let i = 0; i < 13; i += 1) ids.push((await start(kit)).caseId);
    const demo = kit.services.store.caseIds().filter((id) => kit.services.isSampleCase(id));
    expect(demo.length).toBeLessThanOrEqual(10);
    expect(demo).toContain(ids.at(-1));
  });
  it('DEC-233: keyless with GL_DOMAIN_RO=1, an ro- case is a sample case and counts toward GL_MAX_SAMPLE_CASES (evicted oldest-first)', async () => {
    kit = await sampleKit({ GL_DOMAIN_RO: '1', GL_MAX_SAMPLE_CASES: '2' });
    const r = await kit.garage.post('/api/cases').send({ command_id: cmd(), vehicle_label: 'Kitchen RO', customer_language: 'hi', domain: 'ro' });
    expect(r.status).toBe(201);
    const roId = r.body.case_id as string;
    expect(roId).toMatch(/^ro-/);
    expect(kit.services.isSampleCase(roId)).toBe(true);
    const first = (await start(kit)).caseId;
    // two demo cases (the RO case and one guided demo) fill the cap: the next start removes the oldest, the RO case
    expect(kit.services.store.caseIds().filter((id) => kit.services.isSampleCase(id))).toEqual(expect.arrayContaining([roId, first]));
    await new Promise((res) => setTimeout(res, 5));
    const second = (await start(kit)).caseId;
    const demo = kit.services.store.caseIds().filter((id) => kit.services.isSampleCase(id));
    expect(demo).not.toContain(roId);
    expect(demo).toEqual(expect.arrayContaining([first, second]));
  });
  it('/healthz answers "ok" without touching data', async () => {
    kit = await sampleKit();
    const r = await request(kit.app).get('/healthz');
    expect(r.status).toBe(200);
    expect(r.text).toBe('ok');
  });
});
