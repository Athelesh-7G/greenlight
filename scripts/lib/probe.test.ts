// Finale Phase 1.1 (item 4): the preflight probe goes through the server's spend accounting. Stub fetch, temp DATA_DIR:
// no network, no spend.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { SpendGuard, sttEstimatePaise } from '../../server/spend.ts';
import type { HttpDeps } from '../../src/speech/http.ts';
import { sarvamProbe, type ProbeInput } from './probe.ts';

const NOW = new Date('2026-12-07T10:00:00Z');
const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});
const tmp = () => {
  const d = mkdtempSync(path.join(os.tmpdir(), 'gl-probe-'));
  dirs.push(d);
  return d;
};
function stub(reply: () => Response) {
  const urls: string[] = [];
  const http: HttpDeps = { fetch: async (u) => (urls.push(String(u)), reply()), sleep: async () => {}, random: () => 0.5 };
  return { http, urls };
}
const input = (dataDir: string, http: HttpDeps, caps = { daily: 20_000, total: 100_000 }): ProbeInput => ({
  apiKey: 'fake-key-for-tests',
  dataDir,
  dailyCapPaise: caps.daily,
  totalCapPaise: caps.total,
  audio: new Uint8Array([1, 2, 3]),
  mime: 'audio/mp4',
  durationMs: 10_581,
  opts: { model: 'saaras:v4', mode: 'codemix', language_code: 'ta-IN' },
  http,
  now: () => NOW,
});
const lines = (dir: string) =>
  readFileSync(path.join(dir, 'usage.jsonl'), 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l) as { provider: string; ms: number; est_paise: number });
const EST = sttEstimatePaise(10_581);

describe('preflight --sarvam-probe accounting (stub provider, temp DATA_DIR)', () => {
  it('a successful probe makes one call and appends its estimate to DATA_DIR/usage.jsonl', async () => {
    const dir = tmp();
    const s = stub(() => new Response(JSON.stringify({ request_id: 'r', transcript: 'அண்ணா brake', language_code: 'ta-IN' }), { status: 200 }));
    const r = await sarvamProbe(input(dir, s.http));
    expect(r).toMatchObject({ level: 'PASS', calls: 1, recorded: true, est_paise: EST, usageFile: path.join(dir, 'usage.jsonl') });
    expect(s.urls).toHaveLength(1);
    expect(lines(dir)).toEqual([{ at: NOW.toISOString(), provider: 'sarvam/saaras:v4', ms: 10_581, est_paise: EST }]);
  });

  it('refuses BEFORE any call when the cap would be exceeded; the usage log is unchanged', async () => {
    const dir = tmp();
    const prior = `${JSON.stringify({ at: NOW.toISOString(), provider: 'sarvam/mayura:v1', chars: 100, est_paise: 95 })}\n`;
    writeFileSync(path.join(dir, 'usage.jsonl'), prior);
    const s = stub(() => new Response('{}', { status: 200 }));
    const daily = await sarvamProbe(input(dir, s.http, { daily: 100, total: 100_000 }));
    expect(daily).toMatchObject({ level: 'WARN', calls: 0, recorded: false });
    expect(daily.detail).toMatch(/refused before any call.*today 95\/100/);
    const total = await sarvamProbe(input(dir, s.http, { daily: 20_000, total: 100 }));
    expect(total).toMatchObject({ level: 'WARN', calls: 0 });
    expect(s.urls).toHaveLength(0);
    expect(readFileSync(path.join(dir, 'usage.jsonl'), 'utf8')).toBe(prior);
  });

  it('a failed probe still makes at most one call (no retry) and records it, because the request was sent', async () => {
    const dir = tmp();
    const s = stub(() => new Response(JSON.stringify({ error: { code: 'x' } }), { status: 503 }));
    const r = await sarvamProbe(input(dir, s.http));
    expect(r).toMatchObject({ level: 'FAIL', calls: 1, recorded: true });
    expect(r.detail).not.toMatch(/credit|balance|quota/i);
    expect(s.urls).toHaveLength(1);
    expect(lines(dir)).toHaveLength(1);
  });

  it('a network failure counts as one sent request (recorded conservatively) and is not retried', async () => {
    const dir = tmp();
    const http: HttpDeps = { fetch: async () => Promise.reject(new TypeError('fetch failed')), sleep: async () => {}, random: () => 0.5 };
    let n = 0;
    const counting: HttpDeps = { ...http, fetch: async (u, i) => (n++, http.fetch(u, i)) };
    const r = await sarvamProbe(input(dir, counting));
    // fetch was invoked once (the request may have left the machine); the client's retry was refused locally
    expect(n).toBe(1);
    expect(r).toMatchObject({ level: 'FAIL', calls: 1, recorded: true });
    expect(lines(dir)).toHaveLength(1);
  });

  it('concurrent appends: the server guard and several probes write to the same usage.jsonl without torn or lost lines', async () => {
    const dir = tmp();
    const server = new SpendGuard({ file: path.join(dir, 'usage.jsonl'), now: () => NOW, dailyCapPaise: 20_000, totalCapPaise: 100_000 });
    await server.load();
    const s = stub(() => new Response(JSON.stringify({ request_id: 'r', transcript: 'ok', language_code: 'ta-IN' }), { status: 200 }));
    const serverWrites = Array.from({ length: 20 }, async (_, i) => {
      const r = await server.reserve({ chars: 10 + i });
      await server.commit(r!, 'sarvam/mayura:v1');
    });
    const probes = Array.from({ length: 5 }, () => sarvamProbe(input(dir, s.http)));
    const results = await Promise.all([...probes, ...serverWrites]);
    expect(results.slice(0, 5).every((r) => r && (r as { level: string }).level === 'PASS')).toBe(true);
    const all = lines(dir);
    expect(all).toHaveLength(25);
    expect(all.filter((l) => l.provider === 'sarvam/saaras:v4')).toHaveLength(5);
    expect(all.reduce((a, l) => a + l.est_paise, 0)).toBe(5 * EST + Array.from({ length: 20 }, (_, i) => Math.ceil((10 + i) / 10) * 2).reduce((a, b) => a + b, 0));
  });
});
