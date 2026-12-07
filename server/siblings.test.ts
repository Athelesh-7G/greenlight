// Finale Phase 1.1 (item 3): the two parallel Saaras calls of one mechanic upload (DEC-57: the reviewed transcript and
// the translation-source transcript) share one operation state. After a terminal failure or the operation deadline,
// no further sibling attempt is made and an in-flight sibling request is aborted locally. A browser Cancel does not end
// the operation: a Retry with the same command id joins it. Real Sarvam adapter code on a fake fetch: no network.
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { HttpDeps } from '../src/speech/http.ts';
import { STT_OPERATION_DEADLINE_MS, sarvamStt, type SttOptions } from '../src/speech/stt.ts';
import { cmd, FAKE_KEY, fakeAudio, ledgerLines, login, makeKit, newCase, PASSCODE, type Kit } from './test-kit.ts';
import { loadSpeechConfig } from './speech.ts';
import { UPLOAD_TIMEOUT_MS } from '../client/src/lib/upload.ts';

const TWO = loadSpeechConfig().translation_source === 'transcribe';

type Mode = 'codemix' | 'transcribe';
interface Fetched {
  mode: Mode;
  signal: AbortSignal;
}

/** A fake Saaras: `script(mode, n)` decides each attempt (n counts attempts per mode). Sleeps wait for `releaseSleeps`. */
function fakeSaaras(script: (mode: Mode, n: number, signal: AbortSignal) => Promise<Response>) {
  const fetched: Fetched[] = [];
  const count: Record<Mode, number> = { codemix: 0, transcribe: 0 };
  let releaseSleeps: () => void = () => {};
  let sleeping = new Promise<void>((r) => (releaseSleeps = r));
  const http: HttpDeps = {
    fetch: async (_input, init) => {
      const mode = (init!.body as FormData).get('mode') as Mode;
      count[mode] += 1;
      fetched.push({ mode, signal: init!.signal! });
      return script(mode, count[mode], init!.signal!);
    },
    sleep: () => sleeping,
    random: () => 0.5,
  };
  return {
    http,
    fetched,
    count,
    release() {
      releaseSleeps();
      sleeping = new Promise<void>((r) => (releaseSleeps = r));
    },
  };
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const ok = (text: string) => json(200, { request_id: 'r', transcript: text, language_code: 'ta-IN' });
const hang = (signal: AbortSignal) => new Promise<Response>((_, rej) => signal.addEventListener('abort', () => rej(signal.reason), { once: true }));
const settle = async () => {
  for (let i = 0; i < 20; i += 1) await new Promise((r) => setImmediate(r));
};

describe.skipIf(!TWO)('Phase 1.1: sibling speech calls stop once the operation has ended (fake fetch, no network)', () => {
  let kit: Kit;
  afterEach(async () => {
    vi.useRealTimers();
    await kit?.close();
  });
  async function liveKit(fake: ReturnType<typeof fakeSaaras>) {
    kit = await makeKit({ GL_MODE: 'live' }, { stt: Object.assign(sarvamStt(FAKE_KEY, fake.http), { calls: [] as SttOptions[] }) });
    await login(kit);
    return (await newCase(kit)).case_id;
  }
  const upload = (caseId: string, id = cmd()) => kit.garage.post(`/api/cases/${caseId}/turns/audio`).set('Content-Type', 'audio/mp4').set('X-Command-Id', id).set('X-Duration-Ms', '4000').send(fakeAudio('chain loose'));

  it('reproduces the leak case: one call fails (403), the other is in a 429 backoff; after the error no further attempt is made', async () => {
    const fake = fakeSaaras(async (mode) => (mode === 'codemix' ? json(403, { error: { code: 'invalid_api_key_error' } }) : json(429, { error: { code: 'rate_limit_exceeded_error' } })));
    const caseId = await liveKit(fake);
    const r = await upload(caseId);
    expect(r.body).toMatchObject({ code: 'PROVIDER_AUTH', category: 'key_rejected' });
    expect(fake.count).toEqual({ codemix: 1, transcribe: 1 });
    // The sibling is waiting in its backoff. Let every backoff finish: before Phase 1.1 it would retry twice more.
    for (let i = 0; i < 3; i += 1) {
      fake.release();
      await settle();
    }
    expect(fake.count).toEqual({ codemix: 1, transcribe: 1 });
  });

  it('a sibling request still in flight is aborted locally when the other call fails terminally; its late result is ignored', async () => {
    const fake = fakeSaaras(async (mode, _n, signal) => (mode === 'codemix' ? json(500, { error: { code: 'x' } }) : hang(signal)));
    const caseId = await liveKit(fake);
    const r = await upload(caseId);
    expect(r.body).toMatchObject({ code: 'PROVIDER_ERROR', category: 'unavailable' });
    const afterError = ledgerLines(kit, caseId); // the one provider_fault entry of this failure
    await settle();
    const sibling = fake.fetched.find((f) => f.mode === 'transcribe')!;
    expect(sibling.signal.aborted).toBe(true);
    fake.release();
    await settle();
    expect(fake.count).toEqual({ codemix: 1, transcribe: 1 });
    expect(ledgerLines(kit, caseId)).toBe(afterError); // the late sibling result added nothing
  });

  it('the operation deadline ends both calls (fake timers): one clear failure, zero further attempts', async () => {
    const fake = fakeSaaras(async (_mode, _n, signal) => hang(signal));
    const caseId = await liveKit(fake);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const pending = kit.services.speechFor(caseId).transcribe(caseId, cmd(), 'mechanic', 'ta', fakeAudio('chain loose'), 'audio/mp4', 4000);
    await vi.advanceTimersByTimeAsync(0);
    await settle();
    expect(fake.count).toEqual({ codemix: 1, transcribe: 1 });
    await vi.advanceTimersByTimeAsync(STT_OPERATION_DEADLINE_MS);
    const out = await pending;
    expect(out).toMatchObject({ ok: false, code: 'PROVIDER_ERROR', category: 'unavailable' });
    fake.release();
    await settle();
    expect(fake.count).toEqual({ codemix: 1, transcribe: 1 });
    expect(STT_OPERATION_DEADLINE_MS).toBeLessThan(UPLOAD_TIMEOUT_MS);
  });

  it('Cancel in the browser does not end the operation: a Retry with the same id joins it; one result, no duplicate ledger events', async () => {
    let open: () => void = () => {};
    const gate = new Promise<void>((r) => (open = r));
    const fake = fakeSaaras(async (mode) => {
      await gate;
      return ok(mode === 'codemix' ? 'chain loose-ஆக இருக்கு' : 'செயின் லூசா இருக்கு');
    });
    const caseId = await liveKit(fake);
    const server = kit.app.listen(0, '127.0.0.1');
    await new Promise((r) => server.once('listening', r));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      const lr = await fetch(`${base}/api/garage/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ passcode: PASSCODE }) });
      const cookie = lr.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
      const id = cmd();
      const send = (signal?: AbortSignal) => fetch(`${base}/api/cases/${caseId}/turns/audio`, { method: 'POST', headers: { cookie, 'content-type': 'audio/mp4', 'x-command-id': id, 'x-duration-ms': '4000' }, body: fakeAudio('chain loose'), ...(signal ? { signal } : {}) });
      const before = ledgerLines(kit, caseId);
      const ac = new AbortController();
      const first = send(ac.signal).catch((e: Error) => e.name);
      await new Promise((r) => setTimeout(r, 50));
      ac.abort(); // the user taps Cancel
      expect(await first).toBe('AbortError');
      expect(fake.fetched.every((f) => !f.signal.aborted)).toBe(true); // the upstream calls were NOT aborted
      const retry = send();
      await new Promise((r) => setTimeout(r, 50));
      open();
      const res = await retry;
      const body = (await res.json()) as { transcript: string };
      expect(res.status).toBe(200);
      expect(body.transcript).toBe('chain loose-ஆக இருக்கு');
      expect(fake.count).toEqual({ codemix: 1, transcribe: 1 }); // one operation, billed once
      expect(ledgerLines(kit, caseId)).toBe(before); // a transcription is a draft: no ledger event yet
      const t = { command_id: cmd(), text: body.transcript, draft_id: id };
      expect((await kit.garage.post(`/api/cases/${caseId}/turns`).send(t)).status).toBe(200);
      const dup = await kit.garage.post(`/api/cases/${caseId}/turns`).send(t);
      expect(dup.body.duplicate).toBe(true);
      expect(ledgerLines(kit, caseId)).toBe(before + 1);
    } finally {
      server.close();
      server.closeAllConnections();
    }
  });
});
