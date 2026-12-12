// B11 Phase 8: "a judge runs Live with their own Sarvam key". The REAL Sarvam adapters (sarvamStt, sarvamTranslate,
// sarvamTts) are wired to a local stub fetch that answers 401/403/429/5xx on demand; the global fetch is blocked, so
// no request leaves the process and nothing is spent. Covers: a rejected key fails once with a plain message, is not
// retried, never echoes the key and charges no spend (check 2); a busy provider gets bounded, backed-off retries and a
// plain "busy" message, and the app recovers (check 3); afterwards the Guided demo still runs S1 to the confirmed
// receipt in the same instance and the home page loads (check 4).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MAX_RATE_LIMIT_RETRIES, type HttpDeps } from '../src/speech/http.ts';
import type { SttOptions } from '../src/speech/stt.ts';
import { sarvamStt } from '../src/speech/stt.ts';
import { sarvamTranslate } from '../src/speech/translate.ts';
import { sarvamTts } from '../src/speech/tts.ts';
import { loadSpeechConfig } from './speech.ts';
import { cmd, FAKE_KEY, fakeAudio, login, makeKit, newCase, type Kit } from './test-kit.ts';
import type { CustomerView, MechanicView } from './view-types.ts';

type Reply = { status: number; body: unknown };

/** A scripted Sarvam stand-in: every call takes the next reply (the last one repeats). Records paths, key headers and backoff sleeps. */
function stubSarvam(script: Reply[]) {
  const calls: Array<{ path: string; keyHeader: string | null }> = [];
  const sleeps: number[] = [];
  let i = 0;
  const http: HttpDeps = {
    fetch: async (input, init) => {
      const url = new URL(String(input));
      calls.push({ path: url.pathname, keyHeader: new Headers(init?.headers).get('api-subscription-key') });
      const r = script[Math.min(i, script.length - 1)]!;
      i += 1;
      return new Response(JSON.stringify(r.body), { status: r.status, headers: { 'content-type': 'application/json' } });
    },
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    random: () => 0.5,
  };
  return {
    http,
    calls,
    sleeps,
    set(next: Reply[]) {
      script = next;
      i = 0;
      calls.length = 0;
      sleeps.length = 0;
    },
  };
}

const REJECTED = { error: { message: 'Invalid API key provided', code: 'invalid_api_key_error' } };
const mv = (b: unknown) => (b as { view: MechanicView }).view;
const cv = (b: unknown) => (b as { view: CustomerView }).view;
// The mechanic upload runs the transcript and the translation-source transcript in parallel (DEC-57).
const PARALLEL = loadSpeechConfig().translation_source === 'transcribe' ? 2 : 1;

describe('B11 Phase 8: own Sarvam key (stub provider, no network, no spend)', () => {
  let kit: Kit;
  afterEach(async () => {
    vi.restoreAllMocks();
    await kit?.close();
  });

  async function liveKit(stub: ReturnType<typeof stubSarvam>) {
    kit = await makeKit(
      { GL_MODE: 'auto', GL_SAMPLE_ENABLED: '1', GL_SAMPLE_AUDIO: 'off' },
      {
        stt: Object.assign(sarvamStt(FAKE_KEY, stub.http), { calls: [] as SttOptions[] }),
        translate: Object.assign(sarvamTranslate(FAKE_KEY, stub.http), { calls: [] as Array<{ text: string; source: string; target: string }> }),
        tts: Object.assign(sarvamTts(FAKE_KEY, stub.http), { calls: [] as string[] }),
      },
    );
    expect(kit.services.config.mode).toBe('live');
    await login(kit);
    return (await newCase(kit)).case_id;
  }

  const upload = (caseId: string, text: string) =>
    kit.garage.post(`/api/cases/${caseId}/turns/audio`).set('Content-Type', 'audio/mp4').set('X-Command-Id', cmd()).set('X-Duration-Ms', '4000').send(fakeAudio(text));

  it('check 2: a rejected key (401 or 403) fails once with a plain message, no retry, no key echoed, no spend', async () => {
    const netSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => Promise.reject(new Error('network blocked')));
    const stub = stubSarvam([{ status: 403, body: REJECTED }]);
    const caseId = await liveKit(stub);
    const seen: string[] = [];
    for (const status of [403, 401]) {
      stub.set([{ status, body: REJECTED }]);
      const r = await upload(caseId, 'brake pad தேஞ்சிருக்கு');
      expect(r.status).toBe(503);
      expect(r.body).toMatchObject({ code: 'PROVIDER_AUTH', message: 'The speech provider rejected the API key. Check the key, or use the Guided demo (no key).' });
      expect(stub.calls).toHaveLength(PARALLEL); // one attempt per parallel transcript: never retried
      expect(stub.sleeps).toEqual([]);
      expect(stub.calls.every((c) => c.keyHeader === FAKE_KEY)).toBe(true); // the key went only to the provider
      seen.push(JSON.stringify(r.body));
    }
    expect(kit.services.spend.totals().total_paise).toBe(0); // a failed call is released, not charged
    const health = await kit.garage.get('/api/health');
    expect(health.status).toBe(200); // the server stays up
    const config = await kit.garage.get('/api/config');
    const diag = await kit.garage.get('/api/diag');
    seen.push(JSON.stringify(config.body), JSON.stringify(diag.body), JSON.stringify(mv((await kit.garage.get(`/api/cases/${caseId}`)).body)), ...kit.logs);
    for (const text of seen) {
      expect(text).not.toContain(FAKE_KEY);
      expect(text).not.toContain('invalid_api_key_error'); // provider text is never relayed
    }
    expect(netSpy).not.toHaveBeenCalled();
  });

  it('check 3: 429 / 503 get bounded backed-off retries and a "busy" message; 500 is not retried; then it recovers', async () => {
    const netSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => Promise.reject(new Error('network blocked')));
    const stub = stubSarvam([{ status: 429, body: { error: { code: 'rate_limit_exceeded_error' } } }]);
    const caseId = await liveKit(stub);
    const busy = 'The speech provider is busy or did not respond. Wait a few seconds and try again.';
    for (const [status, attempts] of [
      [429, 1 + MAX_RATE_LIMIT_RETRIES],
      [503, 1 + MAX_RATE_LIMIT_RETRIES],
      [500, 1],
    ] as const) {
      stub.set([{ status, body: { error: { code: 'x' } } }]);
      const r = await upload(caseId, 'chain loose');
      expect(r.status).toBe(503);
      expect(r.body).toMatchObject({ code: 'PROVIDER_ERROR', message: busy });
      expect(stub.calls).toHaveLength(PARALLEL * attempts);
      expect(stub.sleeps.every((ms) => ms >= 500 && ms <= 1500)).toBe(true); // jittered backoff, bounded
    }
    expect(kit.services.spend.totals().total_paise).toBe(0);
    // The provider is back: the same server transcribes normally.
    stub.set([{ status: 200, body: { request_id: 'r1', transcript: 'horn work ஆகல', language_code: 'ta-IN' } }]);
    const ok = await upload(caseId, 'horn work ஆகல');
    expect(ok.status).toBe(200);
    expect(ok.body.transcript).toBe('horn work ஆகல');
    expect(netSpy).not.toHaveBeenCalled();
  });

  it('check 4: after provider failures the Guided demo runs S1 to the confirmed receipt in the same instance; home loads', async () => {
    const netSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => Promise.reject(new Error('network blocked')));
    const stub = stubSarvam([{ status: 403, body: REJECTED }]);
    const liveCase = await liveKit(stub);
    expect((await upload(liveCase, 'brake')).body.code).toBe('PROVIDER_AUTH');
    stub.set([{ status: 429, body: {} }]);
    expect((await upload(liveCase, 'brake')).body.code).toBe('PROVIDER_ERROR');
    stub.set([{ status: 403, body: REJECTED }]);

    expect((await kit.garage.get('/')).status).toBe(200);
    const scenarios = (await kit.garage.get('/api/sample/scenarios')).body.scenarios as Array<{ id: string }>;
    expect(scenarios.map((s) => s.id)).toContain('S1');
    const a = request.agent(kit.app);
    const caseId = (await a.post('/api/sample/start').send({ scenario_id: 'S1', command_id: cmd() })).body.case_id as string;
    const clip = readFileSync(path.resolve('samples/a1_mechanic_ta.m4a'));
    const up = await a.post(`/api/cases/${caseId}/turns/audio`).set('content-type', 'audio/mp4').set('x-command-id', 'f1').set('x-duration-ms', '10581').send(clip);
    expect(up.status).toBe(200);
    let m = mv((await a.post(`/api/cases/${caseId}/turns`).send({ command_id: cmd(), text: up.body.transcript, draft_id: 'f1' })).body);
    for (const f of m.findings) m = mv((await a.post(`/api/cases/${caseId}/findings/accept`).send({ command_id: cmd(), finding_id: f.finding_id })).body);
    m = mv((await a.post(`/api/cases/${caseId}/send`).send({ command_id: cmd() })).body);
    expect(m.items).toHaveLength(3);
    await a.post('/api/me/budget').send({ command_id: cmd(), amount_paise: 70000 });
    const s = await a.post('/api/me/sample/line').send({ command_id: 's1', line_id: 'selection' });
    let c = cv((await a.post('/api/me/selection').send({ command_id: cmd(), item_ids: s.body.intent.item_ids, deferred_item_ids: s.body.intent.deferred_item_ids, basis: 'speech' })).body);
    c = cv((await a.post('/api/me/confirm').send({ command_id: cmd(), selection_id: c.selection!.selection_id, expected_total_paise: 57000 })).body);
    expect(c.summary.total_paise).toBe(57000);
    expect((await a.get('/api/me/receipt')).body.receipt.total_paise).toBe(57000);
    expect(stub.calls).toHaveLength(0); // the demo replays recorded results; the stub provider is never asked
    expect(netSpy).not.toHaveBeenCalled();
  });
});

describe('finale Phase 1 (bugs 1, 2, 4): speech failures carry a safe category and a plain message (stub provider)', () => {
  let kit: Kit;
  afterEach(async () => {
    vi.restoreAllMocks();
    await kit?.close();
  });
  async function liveKit(stub: ReturnType<typeof stubSarvam>) {
    kit = await makeKit(
      { GL_MODE: 'auto', GL_SAMPLE_ENABLED: '1', GL_SAMPLE_AUDIO: 'off' },
      {
        stt: Object.assign(sarvamStt(FAKE_KEY, stub.http), { calls: [] as SttOptions[] }),
        translate: Object.assign(sarvamTranslate(FAKE_KEY, stub.http), { calls: [] as Array<{ text: string; source: string; target: string }> }),
        tts: Object.assign(sarvamTts(FAKE_KEY, stub.http), { calls: [] as string[] }),
      },
    );
    await login(kit);
    return (await newCase(kit)).case_id;
  }
  const post = (caseId: string, body: Uint8Array, h: Record<string, string> = {}) => {
    let r = kit.garage.post(`/api/cases/${caseId}/turns/audio`).set('Content-Type', 'audio/mp4').set('X-Command-Id', h['id'] ?? cmd()).set('X-Duration-Ms', h['ms'] ?? '4000');
    if (h['type']) r = r.set('Content-Type', h['type']);
    return r.send(Buffer.from(body));
  };

  it('each provider failure maps to its category; no provider text, no "(request)" jargon; 400/422 is "audio_rejected"', async () => {
    const stub = stubSarvam([{ status: 200, body: {} }]);
    const caseId = await liveKit(stub);
    const cases = [
      [403, REJECTED, 'PROVIDER_AUTH', 'key_rejected'],
      [402, { error: { code: 'insufficient_quota_error' } }, 'PROVIDER_BALANCE', 'no_credits'],
      [429, { error: { code: 'rate_limit_exceeded_error' } }, 'PROVIDER_ERROR', 'rate_limited'],
      [503, { error: { code: 'x' } }, 'PROVIDER_ERROR', 'unavailable'],
      [500, { error: { code: 'x' } }, 'PROVIDER_ERROR', 'unavailable'],
      [400, { error: { code: 'invalid_request_error', message: 'Audio duration exceeds 30 seconds' } }, 'PROVIDER_REJECTED_AUDIO', 'audio_rejected'],
      [422, { error: { code: 'unprocessable' } }, 'PROVIDER_REJECTED_AUDIO', 'audio_rejected'],
    ] as const;
    for (const [status, body, code, category] of cases) {
      stub.set([{ status, body }]);
      const r = await post(caseId, fakeAudio('chain loose'));
      expect(r.body).toMatchObject({ code, category });
      const text = JSON.stringify(r.body);
      expect(text).not.toMatch(/\(request\)|exceeds 30|invalid_request_error|Invalid API key provided|insufficient_quota/);
      // Phase 1.1: no credit, balance or money words in the message a browser can show (the category stays internal).
      expect(String(r.body.message)).not.toMatch(/credit|balance|quota|billing|rupee|paise|₹/i);
    }
  });

  it('upload problems are refused before any provider call, each with its own category', async () => {
    const stub = stubSarvam([{ status: 200, body: { transcript: 'x' } }]);
    const caseId = await liveKit(stub);
    expect((await post(caseId, new Uint8Array(0))).body).toMatchObject({ code: 'EMPTY_AUDIO', category: 'empty_audio' });
    expect((await post(caseId, fakeAudio('a'), { ms: '31915' })).body).toMatchObject({ code: 'TOO_LONG', category: 'too_long' });
    expect((await post(caseId, fakeAudio('a'), { ms: '0' })).body).toMatchObject({ code: 'BAD_DURATION', category: 'invalid_upload' });
    expect((await post(caseId, fakeAudio('a'), { type: 'text/plain' })).body).toMatchObject({ code: 'UNSUPPORTED_MEDIA', category: 'unsupported_format' });
    const big = await post(caseId, new Uint8Array(2_300_000));
    expect(big.status).toBe(413);
    expect(big.body).toMatchObject({ category: 'too_large' });
    expect(stub.calls).toHaveLength(0);
  });

  it('a Retry with the same command id while the first call is still running joins it: one set of provider calls, one draft', async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const calls: string[] = [];
    const http: HttpDeps = {
      fetch: async (input) => {
        calls.push(String(input));
        await gate;
        return new Response(JSON.stringify({ request_id: 'r', transcript: 'chain loose', language_code: 'ta-IN' }), { status: 200 });
      },
      sleep: async () => {},
      random: () => 0.5,
    };
    const stub = { ...stubSarvam([]), http };
    const caseId = await liveKit(stub);
    const id = cmd();
    const first = post(caseId, fakeAudio('chain loose'), { id }).then((r) => r);
    await new Promise((r) => setTimeout(r, 50));
    const retry = post(caseId, fakeAudio('chain loose'), { id }).then((r) => r);
    await new Promise((r) => setTimeout(r, 50));
    release();
    const [a, b] = await Promise.all([first, retry]);
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect(b.body.transcript).toBe(a.body.transcript);
    expect(calls).toHaveLength(PARALLEL);
  });
});
