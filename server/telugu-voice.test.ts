// DEC-371: Telugu voice (stage 2) behind the same review gate as the rest of Telugu (DEC-367). Listen on a te case uses
// the app's Bulbul model with te-IN; a spoken Telugu question is transcribed by the app's Saaras model with te-IN and
// goes te -> ta through Sarvam-Translate (the DEC-360 path). No Telugu voice commands. Fake providers only.
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { loadDomainCard } from '../src/ledger/rate-card-file.ts';
import type { TeluguTranslator } from '../src/speech/translate-telugu.ts';
import type { TtsProvider } from '../src/speech/tts.ts';
import type { Voice, Voices } from '../src/speech/voices.ts';
import { createApp } from './app.ts';
import { ReadbackAudio } from './audio.ts';
import { loadConfig } from './config.ts';
import { createServices } from './services.ts';
import { loadSpeechConfig, SpeechService } from './speech.ts';
import { SpendGuard } from './spend.ts';
import { cmd, customerFor, FAKE_KEY, fakeAudio, login, makeKit, PASSCODE, stubStt, type Kit } from './test-kit.ts';
import type { CustomerView, MechanicView } from './view-types.ts';

let kit: Kit | undefined;
afterEach(async () => {
  await kit?.close();
  kit = undefined;
});

const TE_Q = 'బ్రేక్ ఇప్పుడే మార్చాలా?';
const TA_Q = 'பிரேக் இப்பவே மாத்தணுமா?';
const DEV = { GL_TELUGU: '1', GL_TELUGU_UNREVIEWED: '1' };

/** A TTS fake that keeps the voice of every call (language code, speaker, model). */
function voiceTts(): TtsProvider & { calls: Array<{ text: string; voice: Voice }> } {
  const calls: Array<{ text: string; voice: Voice }> = [];
  return {
    calls,
    label: (v) => `stub/${v.model}`,
    async synthesize(text, voice) {
      calls.push({ text, voice });
      return new Uint8Array(Buffer.from(`RIFF....WAVEfmt stub:${text.length}`));
    },
  };
}

function fakeTelugu(): TeluguTranslator & { calls: Array<{ text: string; source: string; target: string }> } {
  const calls: Array<{ text: string; source: string; target: string }> = [];
  return {
    calls,
    label: 'stub/sarvam-translate:v1',
    async translate(text, source, target) {
      calls.push({ text, source, target });
      return text === TE_Q ? TA_Q : `[${target}] ${text}`;
    },
  };
}

const upload = (agent: ReturnType<typeof request.agent>, text: string, commandId = cmd()) =>
  agent.post('/api/me/turns/audio').set('Content-Type', 'audio/mp4').set('X-Command-Id', commandId).set('X-Duration-Ms', '4000').send(fakeAudio(text));

async function sentCase(k: Kit, lang: 'te' | 'hi'): Promise<{ caseId: string; brake: string }> {
  const r = await k.garage.post('/api/cases').send({ command_id: cmd(), vehicle_label: 'Voice test bike', customer_language: lang, customer_name: 'Ravi', customer_name_ta: 'ரவி' });
  expect(r.status).toBe(201);
  const caseId = r.body.case_id as string;
  const v = (await k.garage.post(`/api/cases/${caseId}/items`).send({ command_id: cmd(), key: 'brake_pad_set', qty: 1, urgency: 'urgent' })).body.view as MechanicView;
  const brake = v.items[0]!.item_id;
  expect((await k.garage.post(`/api/cases/${caseId}/send`).send({ command_id: cmd() })).status).toBe(200);
  return { caseId, brake };
}

describe('DEC-371: Telugu listen (Bulbul te-IN) behind the review gate', () => {
  it('a te case: the item read-back is spoken with te-IN, the configured Telugu speaker and the same Bulbul model as Hindi', async () => {
    const tts = voiceTts();
    kit = await makeKit(DEV, { tts: tts as never, telugu: fakeTelugu() });
    await login(kit);
    const { caseId, brake } = await sentCase(kit, 'te');
    const { customer } = await customerFor(kit, caseId);
    const v = (await customer.get('/api/me')).body.view as CustomerView;
    expect(v.speech).toBe('available');
    expect(v.items.find((i) => i.item_id === brake)!.has_audio).toBe(true);
    const a = await customer.get(`/api/me/audio/item/${brake}`);
    expect(a.status).toBe(200);
    expect(tts.calls).toHaveLength(1);
    const hi = kit.services.voices.hi!;
    expect(tts.calls[0]!.voice).toMatchObject({ language_code: 'te-IN', speaker: 'kavitha_te_conversation', model: hi.model });
  });

  it('Hindi is unchanged: a hi case speaks with hi-IN and the Hindi speaker', async () => {
    const tts = voiceTts();
    kit = await makeKit(DEV, { tts: tts as never, telugu: fakeTelugu() });
    await login(kit);
    const { caseId, brake } = await sentCase(kit, 'hi');
    const { customer } = await customerFor(kit, caseId);
    expect((await customer.get(`/api/me/audio/item/${brake}`)).status).toBe(200);
    expect(tts.calls[0]!.voice).toMatchObject({ language_code: 'hi-IN', speaker: kit.services.voices.hi!.speaker });
  });
});

describe('DEC-371: a spoken Telugu question (Saaras te-IN, then te -> ta)', () => {
  it('upload -> transcript with te-IN and no Hindi keyterms -> send -> Selvam sees the Tamil; Mayura gets no Telugu', async () => {
    const te = fakeTelugu();
    kit = await makeKit(DEV, { telugu: te });
    await login(kit);
    const { caseId } = await sentCase(kit, 'te');
    const { customer } = await customerFor(kit, caseId);
    const draft = cmd();
    const up = await upload(customer, TE_Q, draft);
    expect(up.status).toBe(200);
    expect(up.body.transcript).toBe(TE_Q);
    expect(kit.stt.calls).toHaveLength(1);
    expect(kit.stt.calls[0]).toMatchObject({ model: 'saaras:v4', language_code: 'te-IN' });
    expect(kit.stt.calls[0]!.keyterms).toBeUndefined();

    const q = await customer.post('/api/me/questions').send({ command_id: cmd(), text: TE_Q, draft_id: draft });
    expect(q.status).toBe(200);
    const mq = ((await kit.garage.get(`/api/cases/${caseId}`)).body.view as MechanicView).questions[0]!;
    expect(mq.translated).toBe(TA_Q);
    expect(te.calls).toContainEqual({ text: TE_Q, source: 'te-IN', target: 'ta-IN' });
    expect(kit.translate.calls.filter((c) => c.source === 'te-IN' || c.target === 'te-IN')).toEqual([]);
    const ev = kit.services.store.get(caseId)!.state.evidence.qa.find((x) => x.kind === 'question');
    expect(ev).toMatchObject({ language: 'te', original_transcript: TE_Q, translated_text: TA_Q });
  });

  it('a Telugu clip that comes back in another script is refused, and the message asks for Telugu', async () => {
    kit = await makeKit(DEV, { telugu: fakeTelugu() });
    await login(kit);
    const { caseId } = await sentCase(kit, 'te');
    const { customer } = await customerFor(kit, caseId);
    const r = await upload(customer, 'ब्रेक अभी बदलना है?');
    expect(r.status).toBe(422);
    expect(r.body).toMatchObject({ code: 'UNSUPPORTED_LANGUAGE', category: 'wrong_language' });
    expect(r.body.message).toContain('Telugu');
  });

  it('Hindi is unchanged: a hi case still transcribes with auto-detect and the Hindi keyterms', async () => {
    kit = await makeKit(DEV, { telugu: fakeTelugu() });
    await login(kit);
    const { caseId } = await sentCase(kit, 'hi');
    const { customer } = await customerFor(kit, caseId);
    expect((await upload(customer, 'ब्रेक अभी बदलना है?')).status).toBe(200);
    expect(kit.stt.calls[0]!.language_code).toBeNull();
    expect(kit.stt.calls[0]!.keyterms?.length).toBeGreaterThan(0);
  });
});

describe('DEC-371: gate off means no Telugu audio call', () => {
  const card = loadDomainCard('garage', 'config');
  const voices: Voices = { hi: { model: 'bulbul:v4-flash', speaker: 'aparna_hi_customer', pace: 1, language_code: 'hi-IN' }, te: { model: 'bulbul:v4-flash', speaker: 'kavitha_te_conversation', pace: 1, language_code: 'te-IN' } };
  const spend = () => new SpendGuard({ file: path.join(mkdtempSync(path.join(os.tmpdir(), 'gl-tev-')), 'usage.jsonl'), now: () => new Date(), dailyCapPaise: 10_000, totalCapPaise: 10_000 });

  it('ReadbackAudio without the gate: te reports no_voice and get() makes no TTS call; hi still works', async () => {
    const tts = voiceTts();
    const audio = new ReadbackAudio({ provider: tts, voices, spend: spend(), now: () => Date.now() });
    expect(audio.status('te')).toBe('no_voice');
    expect(await audio.get('c1', 'te', 'బ్రేక్')).toMatchObject({ ok: false, code: 'NO_VOICE' });
    expect(tts.calls).toEqual([]);
    expect((await audio.get('c1', 'hi', 'ब्रेक')).ok).toBe(true);
    const gated = new ReadbackAudio({ provider: tts, voices, spend: spend(), now: () => Date.now(), teluguVoice: () => true });
    expect(gated.status('te')).toBe('available');
  });

  it('SpeechService without the gate: a te customer clip is refused before any STT call', async () => {
    const stt = stubStt();
    const s = new SpeechService({ stt, translate: null, spend: spend(), config: loadSpeechConfig(), rateCard: card, now: () => Date.now() });
    const r = await s.transcribe('c1', cmd(), 'customer', 'te', new Uint8Array(fakeAudio(TE_Q)), 'audio/mp4', 4000);
    expect(r).toMatchObject({ ok: false, code: 'NO_VOICE', category: 'key_not_set' });
    expect(stt.calls).toEqual([]);
  });

  it('a te case made with the gate on, after a restart without GL_TELUGU: no TTS and no STT call', async () => {
    const tts = voiceTts();
    kit = await makeKit(DEV, { tts: tts as never, telugu: fakeTelugu() });
    await login(kit);
    const { caseId, brake } = await sentCase(kit, 'te');
    const { token } = await customerFor(kit, caseId);
    kit.services.stop();
    const tts2 = voiceTts();
    const stt2 = stubStt();
    const services = await createServices(loadConfig({ SARVAM_API_KEY: FAKE_KEY, GARAGE_PASSCODE: PASSCODE, GL_GLOSS: 'off', DATA_DIR: path.join(kit.dir, 'data'), CLIENT_DIST: path.join(kit.dir, 'dist') }), { ttsProvider: tts2, sttProvider: stt2, log: () => {} });
    try {
      const customer = request.agent(createApp(services));
      expect((await customer.get(`/c/${token}`)).status).toBe(302);
      const v = (await customer.get('/api/me')).body.view as CustomerView;
      expect(v.speech).toBe('no_voice');
      expect(v.items.find((i) => i.item_id === brake)!.has_audio).toBe(false);
      expect((await customer.get(`/api/me/audio/item/${brake}`)).status).toBe(503);
      expect((await upload(customer, TE_Q)).body).toMatchObject({ code: 'NO_VOICE' });
      expect(tts2.calls).toEqual([]);
      expect(stt2.calls).toEqual([]);
    } finally {
      services.stop();
    }
  });
});
