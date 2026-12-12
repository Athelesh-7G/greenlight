// Test helpers for the HTTP layer: temp data dir, stub TTS, two cookie jars (garage and customer).
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import type { SttOptions, SttProvider } from '../src/speech/stt.ts';
import type { TranslateProvider } from '../src/speech/translate.ts';
import type { SecondTranslator } from '../src/speech/translate-second.ts';
import type { TeluguTranslator } from '../src/speech/translate-telugu.ts';
import type { TtsProvider } from '../src/speech/tts.ts';
import type { RecordedLibrary } from '../src/speech/recorded.ts';
import type { SpeechConfig } from './speech.ts';
import { createApp } from './app.ts';
import { loadConfig } from './config.ts';
import { createServices, type Services } from './services.ts';
import type { CustomerView, MechanicView } from './view-types.ts';

export const PASSCODE = 'test-passcode-1234';
export const FAKE_KEY = 'fake-sarvam-key-for-tests-0001';

export const cmd = (): string => randomUUID();

export function stubTts(opts: { fail?: () => Error | null; delayMs?: number } = {}): TtsProvider & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    label: (v) => `stub/${v.model}`,
    async synthesize(text) {
      calls.push(text);
      if (opts.delayMs) await new Promise((r) => setTimeout(r, opts.delayMs));
      const err = opts.fail?.();
      if (err) throw err;
      const body = Buffer.from(`RIFF....WAVEfmt stub:${text.length}`);
      return new Uint8Array(body);
    },
  };
}

/**
 * Fake "audio": the bytes "say:<text>\u0000<marker>". The stub STT returns <text> (or the transcribe-mode variant from
 * `alt` when asked for mode=transcribe); the marker lets tests prove the upload never reaches disk or logs.
 */
export const AUDIO_MARKER = 'RAW-AUDIO-BYTES-7f3e9c';
export const fakeAudio = (text: string): Buffer => Buffer.from(`say:${text}\u0000${AUDIO_MARKER}`, 'utf8');

export function stubStt(opts: { alt?: Record<string, string>; fail?: () => Error | null; detected?: string | null } = {}): SttProvider & { calls: SttOptions[] } {
  const calls: SttOptions[] = [];
  return {
    calls,
    label: (o) => `stub/${o.model}`,
    async transcribe(audio, _mime, o) {
      calls.push(o);
      const err = opts.fail?.();
      if (err) throw err;
      const text = Buffer.from(audio).toString('utf8').split('\u0000')[0]!.replace(/^say:/, '');
      const out = o.mode === 'transcribe' && opts.alt?.[text] ? opts.alt[text]! : text;
      return { transcript: out, language_code: opts.detected === undefined ? null : opts.detected, language_probability: null };
    },
  };
}

/** Table-driven fake translation; unknown input becomes "[<target>] <input>". */
export function stubTranslate(table: Record<string, string> = {}, opts: { fail?: () => Error | null } = {}): TranslateProvider & { calls: Array<{ text: string; source: string; target: string }> } {
  const calls: Array<{ text: string; source: string; target: string }> = [];
  return {
    calls,
    label: (o) => `stub/${o.model}`,
    async translate(text, source, target) {
      calls.push({ text, source, target });
      const err = opts.fail?.();
      if (err) throw err;
      return table[text] ?? `[${target}] ${text}`;
    },
  };
}

export interface Kit {
  services: Services;
  app: ReturnType<typeof createApp>;
  dir: string;
  logs: string[];
  tts: ReturnType<typeof stubTts>;
  stt: ReturnType<typeof stubStt>;
  translate: ReturnType<typeof stubTranslate>;
  garage: ReturnType<typeof request.agent>;
  close(): Promise<void>;
}

export async function makeKit(
  env: Record<string, string> = {},
  opts: { tts?: ReturnType<typeof stubTts>; stt?: ReturnType<typeof stubStt>; translate?: ReturnType<typeof stubTranslate>; second?: SecondTranslator; telugu?: TeluguTranslator; speechConfig?: SpeechConfig; now?: () => Date; library?: RecordedLibrary } = {},
): Promise<Kit> {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'gl-api-'));
  const dist = path.join(dir, 'dist');
  // Minimal client shell for page routes.
  await import('node:fs').then((fs) => fs.mkdirSync(dist, { recursive: true }));
  writeFileSync(path.join(dist, 'index.html'), '<!doctype html><html><body><div id="root"><h1>Greenlight</h1><!--gl:live-status--></div></body></html>');
  const logs: string[] = [];
  const tts = opts.tts ?? stubTts();
  const stt = opts.stt ?? stubStt();
  const translate = opts.translate ?? stubTranslate();
  // Glosses add translate calls; tests that count provider calls run without them unless they opt in (GL_GLOSS=on).
  const config = loadConfig({ SARVAM_API_KEY: FAKE_KEY, GARAGE_PASSCODE: PASSCODE, GL_GLOSS: 'off', ...env, DATA_DIR: path.join(dir, 'data'), CLIENT_DIST: dist });
  const services = await createServices(config, { ttsProvider: tts, sttProvider: stt, translateProvider: translate, secondTranslator: opts.second ?? null, teluguTranslator: opts.telugu ?? null, log: (l) => logs.push(l), ...(opts.speechConfig ? { speechConfig: opts.speechConfig } : {}), ...(opts.now ? { now: opts.now } : {}), ...(opts.library ? { library: opts.library } : {}) });
  const app = createApp(services);
  const garage = request.agent(app);
  return {
    services,
    app,
    dir,
    logs,
    tts,
    stt,
    translate,
    garage,
    async close() {
      services.stop();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

export async function login(kit: Kit): Promise<void> {
  const r = await kit.garage.post('/api/garage/login').send({ passcode: PASSCODE });
  if (r.status !== 200) throw new Error(`login failed ${r.status} ${JSON.stringify(r.body)}`);
}

export async function newCase(kit: Kit, vehicle = 'Demo bike'): Promise<MechanicView> {
  const r = await kit.garage.post('/api/cases').send({ command_id: cmd(), vehicle_label: vehicle, customer_language: 'hi', customer_name: 'Deepak', customer_name_ta: 'தீபக்' });
  if (r.status !== 201 && r.status !== 200) throw new Error(`create case ${r.status} ${JSON.stringify(r.body)}`);
  return r.body.view as MechanicView;
}

export async function addItem(kit: Kit, caseId: string, key: string, urgency: 'urgent' | 'can_wait' | 'unspecified', qty = 1): Promise<MechanicView> {
  const r = await kit.garage.post(`/api/cases/${caseId}/items`).send({ command_id: cmd(), key, qty, urgency });
  if (r.status !== 200) throw new Error(`add item ${r.status} ${JSON.stringify(r.body)}`);
  return r.body.view as MechanicView;
}

/** Mechanic creates the link; a fresh agent exchanges the token and becomes the customer. */
export async function customerFor(kit: Kit, caseId: string): Promise<{ customer: ReturnType<typeof request.agent>; url: string; token: string }> {
  const r = await kit.garage.post(`/api/cases/${caseId}/link`).send({ command_id: cmd() });
  if (r.status !== 200) throw new Error(`link ${r.status} ${JSON.stringify(r.body)}`);
  const url = r.body.link_url as string;
  const token = url.split('/c/')[1]!;
  const customer = request.agent(kit.app);
  const ex = await customer.get(`/c/${token}`);
  if (ex.status !== 302) throw new Error(`exchange ${ex.status}`);
  return { customer, url, token };
}

/** Seed (Appendix A): brake 450 urgent, chain 120, horn 250 can_wait; sent. */
export async function seededCase(kit: Kit): Promise<{ caseId: string; ids: Record<'brake' | 'chain' | 'horn', string> }> {
  const v = await newCase(kit);
  await addItem(kit, v.case_id, 'brake_pad_set', 'urgent');
  await addItem(kit, v.case_id, 'chain_set', 'unspecified');
  const last = await addItem(kit, v.case_id, 'horn', 'can_wait');
  const id = (key: string) => last.items.find((i) => i.key === key)!.item_id;
  const ids = { brake: id('brake_pad_set'), chain: id('chain_set'), horn: id('horn') };
  const s = await kit.garage.post(`/api/cases/${v.case_id}/send`).send({ command_id: cmd(), item_ids: [ids.brake, ids.chain, ids.horn] });
  if (s.status !== 200) throw new Error(`send ${s.status} ${JSON.stringify(s.body)}`);
  return { caseId: v.case_id, ids };
}

export const customerView = (body: unknown): CustomerView => (body as { view: CustomerView }).view;
export const mechanicView = (body: unknown): MechanicView => (body as { view: MechanicView }).view;

export function ledgerLines(kit: Kit, caseId: string): number {
  return kit.services.store.get(caseId)?.lines.length ?? 0;
}
