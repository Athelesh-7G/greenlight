import { describe, expect, it } from 'vitest';
import { backoffMs, classifyStatus, type HttpDeps, ProviderError, sarvamRequest } from './http.ts';

const KEY = 'fake-key-never-logged-0001';

function deps(responses: Array<Response | Error>): HttpDeps & { calls: RequestInit[]; sleeps: number[] } {
  const calls: RequestInit[] = [];
  const sleeps: number[] = [];
  let i = 0;
  return {
    calls,
    sleeps,
    fetch: async (_url, init) => {
      calls.push(init ?? {});
      const next = responses[Math.min(i, responses.length - 1)];
      i += 1;
      if (next instanceof Error) throw next;
      if (next === undefined) throw new Error('no response scripted');
      return next.clone();
    },
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    random: () => 0.5,
  };
}

const ok = () => new Response(JSON.stringify({ transcript: 'x' }), { status: 200 });
const status = (s: number, body = `{"error":{"code":"e${s}"}}`) => new Response(body, { status: s });
const timeoutErr = () => Object.assign(new Error('timed out'), { name: 'TimeoutError' });

const req = { path: '/translate', apiKey: KEY, body: () => ({ input: 'hi' }), timeoutMs: 1000 };

async function failure(p: Promise<unknown>): Promise<ProviderError> {
  try {
    await p;
  } catch (e) {
    if (e instanceof ProviderError) return e;
    throw e;
  }
  throw new Error('expected a ProviderError');
}

describe('Sarvam HTTP client error taxonomy (PLAN 9.2)', () => {
  it('classifies statuses', () => {
    expect(classifyStatus(402)).toBe('balance_exhausted');
    expect(classifyStatus(403)).toBe('auth');
    expect(classifyStatus(429)).toBe('rate_limited');
    expect(classifyStatus(503)).toBe('rate_limited');
    expect(classifyStatus(500)).toBe('server');
    expect(classifyStatus(400)).toBe('request');
  });

  it('sends the key only in the api-subscription-key header and JSON as application/json', async () => {
    const d = deps([ok()]);
    const res = await sarvamRequest(req, d);
    expect(res.json).toEqual({ transcript: 'x' });
    const headers = d.calls[0]?.headers as Record<string, string>;
    expect(headers['api-subscription-key']).toBe(KEY);
    expect(headers['content-type']).toBe('application/json');
    expect(d.calls[0]?.body).toBe('{"input":"hi"}');
  });

  it('402 is never retried', async () => {
    const d = deps([status(402)]);
    const e = await failure(sarvamRequest(req, d));
    expect(e.kind).toBe('balance_exhausted');
    expect(d.calls).toHaveLength(1);
    expect(e.body).toContain('e402');
  });

  it('403 is never retried and reported as a key problem', async () => {
    const d = deps([status(403)]);
    const e = await failure(sarvamRequest(req, d));
    expect(e.kind).toBe('auth');
    expect(d.calls).toHaveLength(1);
  });

  it('429 is retried at most twice with jittered backoff, then fails', async () => {
    const d = deps([status(429), status(429), status(429), ok()]);
    const e = await failure(sarvamRequest(req, d));
    expect(e.kind).toBe('rate_limited');
    expect(e.attempts).toBe(3);
    expect(d.calls).toHaveLength(3);
    expect(d.sleeps).toEqual([backoffMs(0, () => 0.5), backoffMs(1, () => 0.5)]);
  });

  it('429 seat_budget_exhausted_error is not retried (balance problem)', async () => {
    const d = deps([status(429, '{"error":{"code":"seat_budget_exhausted_error","message":"top up"}}'), ok()]);
    const e = await failure(sarvamRequest(req, d));
    expect(e.kind).toBe('balance_exhausted');
    expect(d.calls).toHaveLength(1);
  });

  it('503 then success succeeds on the retry', async () => {
    const d = deps([status(503), ok()]);
    const res = await sarvamRequest(req, d);
    expect(res.attempts).toBe(2);
  });

  it('a timeout is retried once, then fails', async () => {
    const d = deps([timeoutErr(), timeoutErr(), ok()]);
    const e = await failure(sarvamRequest(req, d));
    expect(e.kind).toBe('timeout');
    expect(d.calls).toHaveLength(2);
  });

  it('B5: a connection error is retried once with jittered backoff, then succeeds', async () => {
    const net = Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } });
    const d = deps([net, ok()]);
    const res = await sarvamRequest(req, d);
    expect(res.attempts).toBe(2);
    expect(d.sleeps).toEqual([625]); // backoffMs(0) with random 0.5: 500 + 500*0.5*0.5
  });

  it('B5: two connection errors fail as network with the cause code, not the raw message', async () => {
    const net = () => Object.assign(new TypeError('fetch failed: secret-ish detail'), { cause: { code: 'EAI_AGAIN' } });
    const e = await failure(sarvamRequest(req, deps([net(), net(), ok()])));
    expect(e.kind).toBe('network');
    expect(e.attempts).toBe(2);
    expect(e.message).toBe('/translate network error: EAI_AGAIN');
  });

  it('B5: 402, 403 and 429 seat_budget_exhausted_error are never retried', async () => {
    for (const r of [status(402), status(403), status(429, '{"error":{"code":"seat_budget_exhausted_error"}}')]) {
      const d = deps([r, ok()]);
      const e = await failure(sarvamRequest(req, d));
      expect(e.attempts).toBe(1);
      expect(d.sleeps).toEqual([]);
    }
  });

  it('a timeout followed by success succeeds', async () => {
    const d = deps([timeoutErr(), ok()]);
    expect((await sarvamRequest(req, d)).attempts).toBe(2);
  });

  it('400 and 500 are surfaced with their body and not retried', async () => {
    for (const s of [400, 500]) {
      const d = deps([status(s)]);
      const e = await failure(sarvamRequest(req, d));
      expect(d.calls).toHaveLength(1);
      expect(e.status).toBe(s);
    }
  });

  it('the key never appears in the error message or body', async () => {
    const d = deps([status(403, '{"error":{"message":"bad key"}}')]);
    const e = await failure(sarvamRequest(req, d));
    expect(`${e.message} ${e.body ?? ''}`).not.toContain(KEY);
  });

  it('multipart bodies are sent as FormData without a manual content-type', async () => {
    const d = deps([ok()]);
    await sarvamRequest(
      {
        ...req,
        body: () => {
          const f = new FormData();
          f.append('model', 'saaras:v4');
          return f;
        },
      },
      d,
    );
    expect(d.calls[0]?.body).toBeInstanceOf(FormData);
    expect((d.calls[0]?.headers as Record<string, string>)['content-type']).toBeUndefined();
  });
});
