import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp, LIVE_STATUS_PLACEHOLDER, LIVE_STATUS_TEXT } from './app.ts';
import { loadConfig } from './config.ts';
import { createServices } from './services.ts';

const FAKE_KEY = 'fake-sarvam-key-for-tests-0001';
const FAKE_PASS = 'fake-passcode-0001';
const FIXED_NOW = new Date('2026-11-28T10:00:00.000Z');

interface Running {
  base: string;
  server: Server;
}

const distDir = mkdtempSync(path.join(os.tmpdir(), 'gl-dist-'));
writeFileSync(
  path.join(distDir, 'index.html'),
  `<!doctype html><html><body><div id="root"><h1>Greenlight</h1>${LIVE_STATUS_PLACEHOLDER}</div></body></html>`,
);

async function start(env: Record<string, string>): Promise<Running> {
  const services = await createServices(loadConfig({ ...env, CLIENT_DIST: distDir, DATA_DIR: path.join(distDir, `data-${Math.random().toString(36).slice(2)}`) }), { now: () => FIXED_NOW, log: () => undefined, ttsProvider: null });
  const app = createApp(services);
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo;
      resolve({ base: `http://127.0.0.1:${port}`, server });
    });
  });
}

const stop = (r: Running): Promise<void> => new Promise((resolve) => r.server.close(() => resolve()));

describe('server without a key (AT-3 keyless start)', () => {
  let r: Running;
  beforeAll(async () => {
    r = await start({});
  });
  afterAll(() => stop(r));

  it('GET /api/health returns status ok and an ISO time', async () => {
    const res = await fetch(`${r.base}/api/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'ok', time: FIXED_NOW.toISOString(), mode: 'sample' });
  });

  it('AT-3: GET /api/config reports liveAvailable=false', async () => {
    const res = await fetch(`${r.base}/api/config`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ liveAvailable: false, mode: 'sample', sampleEnabled: true, liveDemoUrl: null });
  });

  it('B9: GET /api/diag reports version, mode, key/passcode yes/no, library and storage; no secrets or spend', async () => {
    const res = await fetch(`${r.base}/api/diag`);
    expect(res.status).toBe(200);
    const d = (await res.json()) as Record<string, unknown> & { library: Record<string, number> | null; storage: Record<string, unknown> };
    expect(d.app).toBe('greenlight');
    expect(typeof d.version).toBe('string');
    expect(d.mode).toBe('sample');
    expect(d.speech_key_set).toBe(false);
    expect(d.garage_passcode_set).toBe(false);
    expect(d.live_available).toBe(false);
    expect(d.library?.transcripts).toBeGreaterThan(0);
    expect(d.storage.writable).toBe(true);
    const text = JSON.stringify(d);
    expect(text).not.toMatch(/paise|spend|key"\s*:\s*"|passcode"\s*:\s*"/i);
  });

  it('AT-3: the main page is served with "Speech provider key not set"', async () => {
    const res = await fetch(`${r.base}/`);
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('Greenlight');
    expect(html).toContain(LIVE_STATUS_TEXT.notSet);
    expect(html).not.toContain(LIVE_STATUS_PLACEHOLDER);
  });

  it('FR-S5: client routes such as /diag/mic fall back to the app shell', async () => {
    const res = await fetch(`${r.base}/diag/mic`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toMatch(/text\/html/);
    expect(await res.text()).toContain('Greenlight');
  });

  it('unknown API routes return JSON 404, not the app shell', async () => {
    const res = await fetch(`${r.base}/api/nope`);
    expect(res.status).toBe(404);
    expect(((await res.json()) as { code: string }).code).toBe('not_found');
  });

  it('sets Referrer-Policy no-referrer', async () => {
    const res = await fetch(`${r.base}/api/health`);
    expect(res.headers.get('referrer-policy')).toBe('no-referrer');
  });
});

describe('server with a key', () => {
  let r: Running;
  beforeAll(async () => {
    r = await start({ SARVAM_API_KEY: FAKE_KEY, GARAGE_PASSCODE: FAKE_PASS });
  });
  afterAll(() => stop(r));

  it('GET /api/config reports liveAvailable=true and never contains the key or passcode', async () => {
    const res = await fetch(`${r.base}/api/config`);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ liveAvailable: true, mode: 'live', sampleEnabled: false, liveDemoUrl: null });
    expect(text).not.toContain(FAKE_KEY);
    expect(text).not.toContain(FAKE_PASS);
  });

  it('the main page says "Speech provider connected" and never contains the key', async () => {
    const html = await (await fetch(`${r.base}/`)).text();
    expect(html).toContain(LIVE_STATUS_TEXT.connected);
    expect(html).not.toContain(FAKE_KEY);
    expect(html).not.toContain(FAKE_PASS);
  });

  it('GET /api/health never contains the key', async () => {
    const text = await (await fetch(`${r.base}/api/health`)).text();
    expect(text).not.toContain(FAKE_KEY);
  });

  it('B9: GET /api/diag says yes/no for the key and passcode and never contains either', async () => {
    const text = await (await fetch(`${r.base}/api/diag`)).text();
    const d = JSON.parse(text) as { speech_key_set: boolean; garage_passcode_set: boolean; live_available: boolean; library: unknown };
    expect(d.speech_key_set).toBe(true);
    expect(d.garage_passcode_set).toBe(true);
    expect(d.live_available).toBe(true);
    expect(d.library).toBeNull();
    expect(text).not.toContain(FAKE_KEY);
    expect(text).not.toContain(FAKE_PASS);
  });
});

afterAll(() => rmSync(distDir, { recursive: true, force: true }));
