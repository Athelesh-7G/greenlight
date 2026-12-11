// B6 Task 3: record the Sample-mode library ONCE with the real Sarvam APIs (npm run record:samples).
// It runs the real app in-process (createServices + createApp, live mode) over samples/scenarios/*.json and drives
// every scenario through the same HTTP routes the browser uses. The speech providers are "tees": each call the app
// makes goes to Sarvam exactly as the app makes it, and its input/output is captured with the scenario and step.
//   text fixtures  -> samples/recorded/manifest.json   (committed)
//   Bulbul audio   -> samples/recorded-audio/          (GITIGNORED; stored exactly as returned; docs/ASSETS.md)
// A repeated run reuses recorded entries (no new call) unless --fresh; entries no longer used are dropped.
// Never runs in Docker or tests. The key is read from the environment inside this process and never printed.
//   node --env-file=.env scripts/record-samples.ts [--stt-only] [--fresh] [--scenario S2] [--takes 6] [--cap-paise N]
//   node scripts/record-samples.ts --estimate [--scenario R1]   (no key, no network, writes nothing)
//   ... --seed-manifest <path>   (DEC-378: reuse a saved run's paid outputs for IDENTICAL inputs)
// DEC-375: RO scenes (samples/scenarios/ro/*.json) are recorded on an RO case ("ro-" ID, the RO card and pack).
// --estimate runs the same flow with offline stand-in providers (scripted transcripts; stand-in translations sized
// from the S1 recording; silent WAVs sized like S1's Bulbul clips) and prints this script's own paise formula over
// the calls a real run would make that are not already recorded. --cap-paise N aborts BEFORE any real call that
// would take this run's estimate above N (what was captured so far is kept in manifest.json.partial and reused).
// DEC-378 --seed-manifest <path>: a saved manifest (e.g. a failed run's, kept outside the repo) is a read-only cache.
// Its entries are looked up by the same content hashes as the library's own (STT: audio SHA-256 + model, mode,
// language, keyterms on/off; translation: model, mode, languages, text; TTS: model, language, speaker, text), so only
// calls whose inputs are identical are reused; audio it names (Bulbul output, synthetic clips) is read from the
// library folder or, failing that, from the seed manifest's own folder, and must match its recorded SHA-256. Seeded
// entries reach manifest.json only if this run uses them. --estimate counts seeded hits as free, like any hit.
// B6b --takes N: each S1-S4 Tamil->Hindi reason/answer translation is requested N times; every take is read back
// into Tamil and screened by the meaning check, all takes are kept in samples/recorded/takes.json, and the kept one
// is the take with the fewest check issues (and no unsaid number), unless samples/recorded/take-selections.json
// names another take with a written reason (a human comparison against the Tamil). Disclosed in the manifest
// entry (take_count, selected_of, selection) and in the app ("Selected from N recorded takes").
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { loadConfig } from '../server/config.ts';
import { createApp } from '../server/app.ts';
import { loadScenarios, type Scenario } from '../server/sample.ts';
import { createServices } from '../server/services.ts';
import type { CustomerView, MechanicView } from '../server/view-types.ts';
import { checkEnglishGloss, checkTranslation } from '../src/understand/answer-meaning.ts';
import { guardNumbers, normaliseItemNames, stripVocative } from '../src/understand/translation.ts';
import { extractFindings } from '../src/understand/findings.ts';
import { loadDomainCard, loadRateCardFile } from '../src/ledger/rate-card-file.ts';
import type { RateCard } from '../src/engine/rate-card.ts';
import { audioSha, ManifestSchema, emptyManifest, sttKey, translateKey, ttsKey, type ClipEntry, type Manifest } from '../src/speech/recorded.ts';
import { sarvamStt, type SttProvider } from '../src/speech/stt.ts';
import { sarvamTranslate, type TranslateProvider } from '../src/speech/translate.ts';
import { sarvamTts, type TtsProvider } from '../src/speech/tts.ts';
import { parseVoices } from '../src/speech/voices.ts';

const args = process.argv.slice(2);
const STT_ONLY = args.includes('--stt-only');
const FRESH = args.includes('--fresh');
const ONLY = args.includes('--scenario') ? args[args.indexOf('--scenario') + 1] : null;
const TAKES = args.includes('--takes') ? Number(args[args.indexOf('--takes') + 1]) : 1;
const ESTIMATE = args.includes('--estimate');
const SEED = args.includes('--seed-manifest') ? path.resolve(args[args.indexOf('--seed-manifest') + 1] ?? '') : null;
if (SEED !== null && !existsSync(SEED)) throw new Error(`--seed-manifest: no file ${SEED}`);
const CAP = args.includes('--cap-paise') ? Number(args[args.indexOf('--cap-paise') + 1]) : null;
if (CAP !== null && !(CAP > 0)) throw new Error('--cap-paise needs a positive number');
const KEY = ESTIMATE ? 'estimate-offline-no-key' : (process.env['SARVAM_API_KEY'] ?? '').trim();
if (!KEY) throw new Error('record:samples needs SARVAM_API_KEY (run with node --env-file=.env); it never runs keyless');
if (existsSync('/.dockerenv')) throw new Error('record:samples does not run inside Docker');

const ROOT = path.resolve('samples');
const MANIFEST = path.join(ROOT, 'recorded', 'manifest.json');
const AUDIO = path.join(ROOT, 'recorded-audio');
mkdirSync(path.dirname(MANIFEST), { recursive: true });
mkdirSync(AUDIO, { recursive: true });
const garageCard = loadRateCardFile(path.resolve('config/rate-card.json'));
/** The card of the scene being recorded (DEC-375: an RO scene uses the RO card and pack). */
let card: RateCard = garageCard;
const voices = parseVoices(JSON.parse(readFileSync('config/voices.json', 'utf8')));
const prev: Manifest = existsSync(MANIFEST) ? ManifestSchema.parse(JSON.parse(readFileSync(MANIFEST, 'utf8'))) : emptyManifest();
// Entries captured by a failed run (manifest.json.partial) are real outputs too: reuse them instead of calling again.
if (existsSync(`${MANIFEST}.partial`)) {
  const p = ManifestSchema.parse(JSON.parse(readFileSync(`${MANIFEST}.partial`, 'utf8')));
  for (const e of p.stt) if (!prev.stt.some((x) => x.hash === e.hash)) prev.stt.push(e);
  for (const e of p.translate) if (!prev.translate.some((x) => x.hash === e.hash)) prev.translate.push(e);
  for (const e of p.tts) if (!prev.tts.some((x) => x.hash === e.hash)) prev.tts.push(e);
  for (const c of p.clips) if (!prev.clips.some((x) => x.clip_id === c.clip_id)) prev.clips.push(c);
}
const m: Manifest = { ...emptyManifest(), checks: [], runs: prev.runs };
const old = { stt: new Map(prev.stt.map((e) => [e.hash, e])), tr: new Map(prev.translate.map((e) => [e.hash, e])), tts: new Map(prev.tts.map((e) => [e.hash, e])), clips: new Map(prev.clips.map((c) => [c.clip_id, c])) };
// DEC-378: the seed is consulted only where `old` is (lookups by exact hash); the library's own entries win.
const seedHits = { stt: 0, translate: 0, tts: 0, clips: 0 };
const seedHashes = new Set<string>();
if (SEED) {
  const sm = ManifestSchema.parse(JSON.parse(readFileSync(SEED, 'utf8')));
  for (const e of sm.stt) if (!old.stt.has(e.hash)) {
    old.stt.set(e.hash, e);
    seedHashes.add(e.hash);
  }
  for (const e of sm.translate) if (!old.tr.has(e.hash)) {
    old.tr.set(e.hash, e);
    seedHashes.add(e.hash);
  }
  for (const e of sm.tts) if (!old.tts.has(e.hash)) {
    old.tts.set(e.hash, e);
    seedHashes.add(e.hash);
  }
  // A seeded synthetic clip counts only for the same scripted line (its text is the generation's input).
  for (const c of sm.clips) if (!old.clips.has(c.clip_id)) {
    old.clips.set(c.clip_id, c);
    seedHashes.add(`clip:${c.clip_id}:${c.audio_sha256}`);
  }
  console.log(`seed manifest: ${sm.stt.length} transcripts, ${sm.translate.length} translations, ${sm.tts.length} voice clips, ${sm.clips.length} input clips (cache for identical inputs only)`);
}
/** An audio file the library names: the library copy, else (with a seed) the seed folder's copy if its SHA matches;
 * that copy is placed in the library folder (not in --estimate, which writes nothing). */
function audioFile(abs: string, sha: string): string | null {
  if (existsSync(abs) && audioSha(readFileSync(abs)) === sha) return abs;
  if (!SEED) return null;
  const alt = path.join(path.dirname(SEED), path.basename(abs));
  if (!existsSync(alt) || audioSha(readFileSync(alt)) !== sha) return null;
  if (ESTIMATE) return alt;
  writeFileSync(abs, readFileSync(alt));
  return abs;
}
const put = <T extends { hash: string }>(list: T[], e: T) => {
  const i = list.findIndex((x) => x.hash === e.hash);
  if (i >= 0) list[i] = e;
  else list.push(e);
};

// ---------------- B6b best-of-N takes ----------------
interface Take {
  readonly raw: string;
  readonly hindi: string;
  readonly back_input: string;
  readonly back: string | null;
  readonly issues: readonly string[];
  readonly guard_ok: boolean;
  readonly captured_at: string;
}
interface TakeSet {
  readonly hash: string;
  readonly scenario_id: string;
  readonly step_id: string;
  readonly input: string;
  readonly takes: readonly Take[];
  selected: number;
  selection: string;
}
const TAKES_FILE = path.join(ROOT, 'recorded', 'takes.json');
const SELECT_FILE = path.join(ROOT, 'recorded', 'take-selections.json');
const takeSets: Record<string, TakeSet> = existsSync(TAKES_FILE) ? (JSON.parse(readFileSync(TAKES_FILE, 'utf8')) as { sets: Record<string, TakeSet> }).sets : {};
const manual: Record<string, { selected: number; reason: string }> = existsSync(SELECT_FILE) ? (JSON.parse(readFileSync(SELECT_FILE, 'utf8')) as { selections: Record<string, { selected: number; reason: string }> }).selections : {};
const wantsTakes = (source: string, target: string) => TAKES > 1 && source === 'ta-IN' && target === 'hi-IN' && ['S1', 'S2', 'S3', 'S4'].includes(ctx.scenario) && (ctx.step === 'reasons' || ctx.step === 'answer' || ctx.step.startsWith('alt:'));
function choose(set: TakeSet): void {
  const man = manual[set.input];
  if (man && man.selected >= 1 && man.selected <= set.takes.length) {
    set.selected = man.selected;
    set.selection = `manual: ${man.reason}`.slice(0, 400);
    return;
  }
  const score = (t: Take) => t.issues.length + (t.guard_ok ? 0 : 10);
  let best = 0;
  set.takes.forEach((t, i) => {
    if (score(t) < score(set.takes[best]!)) best = i;
  });
  set.selected = best + 1;
  set.selection = `automatic: fewest meaning-check issues (${set.takes[best]!.issues.length}) without an unsaid number; first such take`;
}

const ctx = { scenario: 'setup', step: 'setup' };
const calls = { stt: 0, translate: 0, tts: 0 };
// Real Sarvam calls only (the app's own guard also meters replayed cache hits, so its total overstates spend).
const real_chars = { translate: 0, tts: 0 };
let realSttMs = 0;
/** This script's own estimate (also printed at the end): Mayura and Bulbul 2 paise per 10 characters, Saaras 49 paise
 * per minute with a rough duration of bytes / 16 per call (at least 1 s). */
const formula = (tr: number, tts: number, sttMs: number) => Math.ceil(tr / 10) * 2 + Math.ceil(tts / 10) * 2 + Math.ceil((sttMs / 60_000) * 49);
/** Count one real call before it is made; with --cap-paise, refuse the call if it would pass the cap. */
function meter(kind: 'stt' | 'translate' | 'tts', amount: number): void {
  const next = { tr: real_chars.translate + (kind === 'translate' ? amount : 0), tts: real_chars.tts + (kind === 'tts' ? amount : 0), ms: realSttMs + (kind === 'stt' ? amount : 0) };
  const est = formula(next.tr, next.tts, next.ms);
  if (CAP !== null && est > CAP) throw new Error(`spend cap: this ${kind} call would take the run's estimate to ${est} paise (> --cap-paise ${CAP}); stopped before calling`);
  calls[kind] += 1;
  if (kind === 'translate') real_chars.translate += amount;
  else if (kind === 'tts') real_chars.tts += amount;
  else realSttMs += amount;
}
const now = () => new Date().toISOString();
const voiceBySha = new Map<string, ClipEntry['voice']>();
const forceFresh = new Set<string>();

// ---------------- tee providers ----------------
/** --estimate: the scripted text of each clip, by audio hash (maintainer clips: text_ta; synthetic: the line's text). */
const scriptBySha = new Map<string, string>();
/** A silent 22.05 kHz 16-bit mono WAV of n data bytes (stand-in for a Bulbul clip; only its size matters here). */
function silentWav(n: number): Uint8Array {
  const b = Buffer.alloc(44 + n);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + n, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(22_050, 24);
  b.writeUInt32LE(44_100, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(n, 40);
  return new Uint8Array(b);
}
/** Sizes measured on the S1 recording (manifest): Hindi/Tamil 0.97 (reasons) to 1.57 (code-mixed answer), so 1.2;
 * Bulbul WAV bytes per character of S1's three customer clips: 321,180 / 122 = 2,633. */
const EST_RATIO = 1.2;
const EST_WAV_BYTES_PER_CHAR = 2_633;
const filler = (target: string, n: number) => (target.startsWith('hi') ? 'क' : target.startsWith('ta') ? 'க' : 'x').repeat(Math.max(1, Math.round(n)));
const offline: { stt: SttProvider; tr: TranslateProvider; tts: TtsProvider } = {
  stt: { label: () => 'estimate (offline)', transcribe: async (audio) => ({ transcript: scriptBySha.get(audioSha(audio)) ?? '', language_code: null, language_probability: null }) },
  tr: { label: () => 'estimate (offline)', translate: async (text, _source, target) => filler(target, text.length * EST_RATIO) },
  tts: { label: () => 'estimate (offline)', synthesize: async (text) => silentWav(text.length * EST_WAV_BYTES_PER_CHAR) },
};
const real = ESTIMATE ? offline : { stt: sarvamStt(KEY), tr: sarvamTranslate(KEY), tts: sarvamTts(KEY) };
const teeStt: SttProvider = {
  label: real.stt.label,
  async transcribe(audio, mime, opts) {
    const sha = audioSha(audio);
    const keyterms = (opts.keyterms?.length ?? 0) > 0;
    const key = sttKey(sha, { model: opts.model, mode: opts.mode, language_code: opts.language_code, keyterms });
    const hit = m.stt.find((e) => e.hash === key) ?? (!FRESH ? old.stt.get(key) : undefined);
    if (hit) {
      if (seedHashes.delete(key)) seedHits.stt += 1;
      put(m.stt, hit);
      return { transcript: hit.transcript, language_code: hit.detected_language, language_probability: hit.language_probability };
    }
    meter('stt', Math.max(1000, Math.round(audio.length / 16))); // rough: ~16 bytes per ms for these clips
    const r = await real.stt.transcribe(audio, mime, opts);
    put(m.stt, { hash: key, audio_sha256: sha, model: opts.model, mode: opts.mode, language_code: opts.language_code, keyterms, keyterms_count: opts.keyterms?.length ?? 0, transcript: r.transcript, detected_language: r.language_code, language_probability: r.language_probability, voice: voiceBySha.get(sha) ?? 'maintainer', captured_at: now(), scenario_id: ctx.scenario, step_id: ctx.step });
    return r;
  },
};
const teeTr: TranslateProvider = {
  label: real.tr.label,
  async translate(text, source, target, opts) {
    const key = translateKey({ model: opts.model, mode: opts.mode, source, target, text });
    // B6b: a best-of-N set for this exact request (existing, or collected now for S1-S4 reasons and answers).
    let set = takeSets[key];
    if (!set && wantsTakes(source, target)) {
      const list: Take[] = [];
      for (let i = 0; i < TAKES; i += 1) {
        meter('translate', text.length);
        const raw = await real.tr.translate(text, source, target, opts);
        const hindi = normaliseItemNames(raw.trim(), card);
        const backInput = stripVocative(hindi).trim() || hindi;
        meter('translate', backInput.length);
        const back = await real.tr.translate(backInput, 'hi-IN', 'ta-IN', opts).catch(() => null);
        const check = checkTranslation({ source: text, hindi, back, card });
        list.push({ raw, hindi, back_input: backInput, back, issues: check.issues.map((x) => x.kind), guard_ok: guardNumbers(text, hindi).ok, captured_at: now() });
        console.log(`  take ${i + 1}/${TAKES} [${ctx.scenario} ${ctx.step}] ${check.issues.map((x) => x.kind).join(',') || 'ok'} | ${hindi.slice(0, 110)}`);
      }
      set = { hash: key, scenario_id: ctx.scenario, step_id: ctx.step, input: text, takes: list, selected: 1, selection: '' };
      takeSets[key] = set;
    }
    if (set) {
      choose(set);
      const t = set.takes[set.selected - 1]!;
      put(m.translate, { hash: key, model: opts.model, mode: opts.mode, source, target, speaker_gender: opts.speaker_gender, input: text, output: t.raw, purpose: ctx.step.slice(0, 40), take_count: set.takes.length, selected_of: set.selected, selection: set.selection, captured_at: t.captured_at, scenario_id: set.scenario_id, step_id: set.step_id });
      if (t.back !== null) {
        const bk = translateKey({ model: opts.model, mode: opts.mode, source: 'hi-IN', target: 'ta-IN', text: t.back_input });
        put(m.translate, { hash: bk, model: opts.model, mode: opts.mode, source: 'hi-IN', target: 'ta-IN', speaker_gender: opts.speaker_gender, input: t.back_input, output: t.back, purpose: 'back of the selected take', captured_at: t.captured_at, scenario_id: set.scenario_id, step_id: `${set.step_id} (back)` });
      }
      return t.raw;
    }
    // The Tamil read-back of a selected take was recorded with it.
    if (source === 'hi-IN' && target === 'ta-IN') {
      const owner = Object.values(takeSets).find((s) => s.takes[s.selected - 1]?.back_input === normaliseItemNames(text, card) || s.takes[s.selected - 1]?.back_input === text);
      const t = owner?.takes[owner.selected - 1];
      if (t && t.back !== null && m.translate.some((e) => e.hash === key)) return t.back;
    }
    const fresh = FRESH || forceFresh.has(key);
    const hit = m.translate.find((e) => e.hash === key && !forceFresh.has(key)) ?? (!fresh ? old.tr.get(key) : undefined);
    if (hit) {
      if (seedHashes.delete(key)) seedHits.translate += 1;
      put(m.translate, hit);
      return hit.output;
    }
    meter('translate', text.length);
    const out = await real.tr.translate(text, source, target, opts);
    forceFresh.delete(key);
    put(m.translate, { hash: key, model: opts.model, mode: opts.mode, source, target, speaker_gender: opts.speaker_gender, input: text, output: out, purpose: ctx.step.slice(0, 40), captured_at: now(), scenario_id: ctx.scenario, step_id: ctx.step });
    return out;
  },
};
const fileFor = (key: string) => `tts-${key.slice(0, 24)}.wav`;
const teeTts: TtsProvider = {
  label: real.tts.label,
  async synthesize(text, voice) {
    const key = ttsKey({ model: voice.model, language_code: voice.language_code, speaker: voice.speaker, text });
    const hit = m.tts.find((e) => e.hash === key) ?? (!FRESH ? old.tts.get(key) : undefined);
    const file = path.join(AUDIO, fileFor(key));
    const found = hit ? audioFile(file, hit.audio_sha256) : null;
    if (hit && found) {
      if (seedHashes.delete(key)) seedHits.tts += 1;
      put(m.tts, hit);
      return new Uint8Array(readFileSync(found));
    }
    meter('tts', text.length);
    const bytes = await real.tts.synthesize(text, voice);
    if (!ESTIMATE) writeFileSync(file, bytes); // exactly as returned (base64-decoded); never transcoded or trimmed
    put(m.tts, { hash: key, model: voice.model, language_code: voice.language_code, speaker: voice.speaker, pace: voice.pace, text, audio_file: fileFor(key), audio_sha256: audioSha(bytes), bytes: bytes.length, chunks: 1, captured_at: now(), scenario_id: ctx.scenario, step_id: ctx.step });
    return bytes;
  },
};

// ---------------- clips ----------------
const wavMs = (b: Buffer) => Math.max(1, Math.round(((b.length - 44) / b.readUInt32LE(28)) * 1000));
function m4aMs(file: string): number {
  const out = execFileSync('afinfo', [file], { encoding: 'utf8' });
  const sec = /estimated duration: ([\d.]+) sec/.exec(out)?.[1];
  if (!sec) throw new Error(`no duration for ${file}`);
  return Math.round(Number(sec) * 1000);
}
async function clip(c: { clip_id: string; file: string; voice: ClipEntry['voice']; text: string | null; lang: 'hi' | 'ta' }): Promise<{ entry: ClipEntry; bytes: Buffer }> {
  const committed = c.voice === 'maintainer';
  const abs = committed ? path.join(ROOT, c.file.replace(/^samples\//, '')) : path.join(AUDIO, c.file.replace(/^recorded-audio\//, ''));
  const known = m.clips.find((x) => x.clip_id === c.clip_id) ?? old.clips.get(c.clip_id);
  if (committed) {
    const bytes = readFileSync(abs);
    const entry: ClipEntry = { clip_id: c.clip_id, audio_sha256: audioSha(bytes), mime: 'audio/mp4', duration_ms: m4aMs(abs), voice: 'maintainer', file: c.file, committed: true, text: null, captured_at: known?.captured_at ?? now(), scenario_id: known?.scenario_id ?? ctx.scenario, step_id: known?.step_id ?? ctx.step };
    voiceBySha.set(entry.audio_sha256, 'maintainer');
    if (c.text) scriptBySha.set(entry.audio_sha256, c.text);
    m.clips = [...m.clips.filter((x) => x.clip_id !== c.clip_id), entry];
    return { entry, bytes };
  }
  // A synthetic (Bulbul) voice clip, labelled as such; gitignored. Reused if the stored file still matches.
  const seededClip = known ? seedHashes.has(`clip:${known.clip_id}:${known.audio_sha256}`) : false;
  const knownFile = !FRESH && known && (!seededClip || known.text === c.text) ? audioFile(abs, known.audio_sha256) : null;
  if (known && knownFile) {
    if (seedHashes.delete(`clip:${known.clip_id}:${known.audio_sha256}`)) seedHits.clips += 1;
    voiceBySha.set(known.audio_sha256, known.voice);
    if (c.text) scriptBySha.set(known.audio_sha256, c.text);
    m.clips = [...m.clips.filter((x) => x.clip_id !== c.clip_id), known];
    return { entry: known, bytes: readFileSync(knownFile) };
  }
  meter('tts', (c.text ?? '').length);
  const voice = voices[c.lang]!;
  const bytes = Buffer.from(await real.tts.synthesize(c.text!, voice));
  if (!ESTIMATE) writeFileSync(abs, bytes);
  const entry: ClipEntry = { clip_id: c.clip_id, audio_sha256: audioSha(bytes), mime: 'audio/wav', duration_ms: wavMs(bytes), voice: c.voice, file: c.file, committed: false, text: c.text, captured_at: now(), scenario_id: ctx.scenario, step_id: ctx.step };
  voiceBySha.set(entry.audio_sha256, c.voice);
  if (c.text) scriptBySha.set(entry.audio_sha256, c.text);
  m.clips = [...m.clips.filter((x) => x.clip_id !== c.clip_id), entry];
  return { entry, bytes };
}

// ---------------- the app, in-process, live mode ----------------
const tmp = mkdtempSync(path.join(os.tmpdir(), 'gl-record-'));
const PASS = 'record-samples-passcode';
const scenarios = loadScenarios(path.join(ROOT, 'scenarios')).filter((s) => !ONLY || s.id === ONLY);
if (ONLY && scenarios.length === 0) throw new Error(`no scenario ${ONLY}`);
const config = loadConfig({ SARVAM_API_KEY: KEY, GARAGE_PASSCODE: PASS, GL_MODE: 'live', DATA_DIR: path.join(tmp, 'data'), CLIENT_DIST: path.join(tmp, 'dist'), GL_SPEND_DAILY_PAISE: '200000', GL_SPEND_TOTAL_PAISE: '400000', ...(scenarios.some((s) => s.domain === 'ro') ? { GL_DOMAIN_RO: '1' } : {}) });
const logs: string[] = [];
const services = await createServices(config, { sttProvider: teeStt, translateProvider: teeTr, ttsProvider: teeTts, log: (l) => logs.push(l) });
const app = createApp(services);
const g = request.agent(app);
if ((await g.post('/api/garage/login').send({ passcode: PASS })).status !== 200) throw new Error('login failed');
let n = 0;
const cid = () => `rec-${Date.now().toString(36)}-${(n += 1)}`;
const mv = (r: { body: unknown }) => (r.body as { view: MechanicView }).view;
const cv = (r: { body: unknown }) => (r.body as { view: CustomerView }).view;
type Res = { status: number; body: Record<string, unknown> };
const must = (r: Res, what: string): Res => {
  if (r.status >= 300) throw new Error(`${what}: ${r.status} ${JSON.stringify(r.body).slice(0, 300)}`);
  return r;
};
/** The app limits audio to 10 provider calls per minute per case: wait out the window instead of changing the app. */
async function audioGet(agent: ReturnType<typeof request.agent>, url: string, what: string): Promise<Res> {
  for (let i = 0; ; i += 1) {
    const r = (await agent.get(url)) as Res;
    if (r.status !== 429 || i >= 3) return must(r, what);
    console.log(`  (rate limit on ${what}; waiting 62 s, as a browser would)`);
    await new Promise((ok) => setTimeout(ok, 62_000));
  }
}
const upload = (agent: ReturnType<typeof request.agent>, url: string, c: { entry: ClipEntry; bytes: Buffer }, id: string) =>
  agent.post(url).set('content-type', c.entry.mime).set('x-command-id', id).set('x-duration-ms', String(c.entry.duration_ms)).send(c.bytes);
const subsets = <T>(xs: T[]): T[][] => (xs.length > 4 ? [] : Array.from({ length: (1 << xs.length) - 1 }, (_, i) => xs.filter((_x, j) => (i + 1) & (1 << j))));

const gate = JSON.parse(readFileSync('results/answers-eval.json', 'utf8')) as { run_at: string; config: { translate: { model: string; mode: string; speaker_gender: string } }; rows: Array<{ id: string; tamil: string; sent_text: string; hindi: string; back_tamil: string | null }> };

async function scenario(sc: Scenario) {
  ctx.scenario = sc.id;
  card = sc.domain === 'ro' ? loadDomainCard('ro') : garageCard;
  const report: Record<string, unknown> = { scenario: sc.id };
  // 1. Selvam records his findings (the real upload route: codemix + transcribe-with-keyterms).
  ctx.step = 'findings';
  const fc = await clip({ clip_id: sc.findings_clip.clip_id, file: sc.findings_clip.file, voice: sc.findings_clip.voice, text: ESTIMATE ? (sc.findings_clip.text_ta ?? null) : null, lang: 'ta' });
  const created = must(await g.post('/api/cases').send({ command_id: cid(), vehicle_label: sc.vehicle_label, customer_language: 'hi', customer_name: sc.customer_name, customer_name_ta: sc.customer_name_ta, ...(sc.domain === 'ro' ? { domain: 'ro' } : {}) }), 'create');
  const caseId = created.body['case_id'] as string;
  const draftId = cid();
  const up = must(await upload(g, `/api/cases/${caseId}/turns/audio`, fc, draftId), 'findings stt');
  const transcript = up.body['transcript'] as string;
  const ex = extractFindings(transcript, card);
  report['findings_transcript'] = transcript;
  report['extraction'] = { findings: ex.findings.map((f) => ({ key: f.key, urgency: f.urgency, phrase: f.source_phrase, urgency_phrase: f.urgency_phrase })), unmatched: ex.unmatched.map((u) => u.text) };
  if (STT_ONLY) {
    const alt = services.speech.draft(caseId, draftId)?.translation_source_text ?? null;
    report['translation_source_text'] = alt;
    report['extraction_transcribe_mode'] = alt ? extractFindings(alt, card).findings.map((f) => ({ key: f.key, urgency: f.urgency, phrase: f.source_phrase })) : null;
    if (sc.answer && 'clip' in sc.answer) {
      ctx.step = 'answer';
      const ac = await clip({ clip_id: sc.answer.clip.clip_id, file: sc.answer.clip.file, voice: sc.answer.clip.voice, text: sc.answer.clip.text_ta ?? null, lang: 'ta' });
      report['answer_transcript'] = must(await upload(g, `/api/cases/${caseId}/turns/audio`, ac, cid()), 'answer stt').body['transcript'];
    }
    return report;
  }
  let view = mv(must(await g.post(`/api/cases/${caseId}/turns`).send({ command_id: cid(), text: transcript, draft_id: draftId }), 'turn'));
  for (const f of view.findings.filter((x) => x.status === 'pending')) {
    view = mv(must(await g.post(`/api/cases/${caseId}/findings/${f.kind === 'match' ? 'accept' : 'dismiss'}`).send({ command_id: cid(), finding_id: f.finding_id }), 'finding'));
  }
  const link = must(await g.post(`/api/cases/${caseId}/link`).send({ command_id: cid() }), 'link').body['link_url'] as string;
  const customer = request.agent(app);
  const ex302 = await customer.get(`/c/${link.split('/c/')[1]}`).redirects(0).ok(() => true);
  if (ex302.status !== 302) throw new Error(`exchange: ${ex302.status}`);
  // 2. Send: Mayura translates each reason (the app's own source choice, DEC-57); then the Tamil check of each.
  ctx.step = 'reasons';
  view = mv(must(await g.post(`/api/cases/${caseId}/send`).send({ command_id: cid() }), 'send'));
  for (const it of view.items) {
    ctx.step = `reason-check:${it.key}`;
    const chk = (await g.post(`/api/cases/${caseId}/items/${it.item_id}/reason/check`).send({})) as { body: { check?: { back?: string | null; check?: unknown } } };
    const ev = services.store.get(caseId)!.lines.filter((l) => l.event.type === 'REASON_TRANSLATED' && (l.event.payload as { item_id: string }).item_id === it.item_id).at(-1)?.event.payload as { sent_text: string; translated_text: string | null } | undefined;
    m.checks.push({ scenario: sc.id, step: `reason:${it.key}`, kind: 'reason', source: ev?.sent_text ?? null, hindi: ev?.translated_text ?? null, back: chk.body.check?.back ?? null, check: chk.body.check?.check ?? chk.body.check ?? null });
    if (ev?.sent_text) {
      ctx.step = `gloss:reason:${it.key}`;
      const en = await services.speech.translate(caseId, ev.sent_text, 'ta', 'en');
      m.checks.push({ scenario: sc.id, step: `gloss:reason:${it.key}`, kind: 'gloss', source: ev.sent_text, english: en.text, status: en.status, check: en.text ? checkEnglishGloss({ source: ev.sent_text, english: en.text, card }) : null });
    }
  }
  // 3. Deepak hears each item (Bulbul, the exact text the app speaks).
  let c = cv(must(await customer.get('/api/me'), 'me'));
  for (const it of c.items) {
    ctx.step = `item-audio:${it.key}`;
    await audioGet(customer, `/api/me/audio/item/${it.item_id}`, 'audio');
  }
  // 4. Deepak asks (a synthetic customer voice clip -> Saaras -> Mayura hi->ta), English gloss of the question.
  const lines = Object.fromEntries(sc.customer_lines.map((l) => [l.line_id, l]));
  let questionId: string | null = null;
  if (lines['question']) {
    ctx.step = 'question';
    const qc = await clip({ clip_id: lines['question'].clip_id, file: `recorded-audio/clip-${lines['question'].clip_id}.wav`, voice: 'synthetic_customer', text: lines['question'].text_hi, lang: 'hi' });
    const qd = cid();
    const heard = must(await upload(customer, '/api/me/turns/audio', qc, qd), 'question stt').body as { transcript: string; intent: { kind: string } };
    report['question_transcript'] = heard.transcript;
    c = cv(must(await customer.post('/api/me/questions').send({ command_id: cid(), text: heard.transcript, draft_id: qd }), 'question'));
    questionId = c.questions.at(-1)!.question_id;
    ctx.step = 'gloss:question';
    const en = await services.speech.translate(caseId, heard.transcript, 'hi', 'en');
    m.checks.push({ scenario: sc.id, step: 'gloss:question', kind: 'gloss', source: heard.transcript, english: en.text, status: en.status });
  }
  // 5. Selvam answers: a clip (maintainer or synthetic mechanic voice) or a typed scenario text; preview; send.
  if (sc.answer && questionId) {
    ctx.step = 'answer';
    let text: string;
    let draft: string | undefined;
    if ('clip' in sc.answer) {
      const ac = await clip({ clip_id: sc.answer.clip.clip_id, file: sc.answer.clip.file, voice: sc.answer.clip.voice, text: sc.answer.clip.text_ta ?? null, lang: 'ta' });
      draft = cid();
      text = must(await upload(g, `/api/cases/${caseId}/turns/audio?purpose=answer`, ac, draft), 'answer stt').body['transcript'] as string;
      report['answer_transcript'] = text;
    } else {
      const textId = sc.answer.text_id;
      text = sc.texts.find((t) => t.text_id === textId)!.text_ta;
      // GATE: the genuine inversion captured by the B4 eval (results/answers-eval.json), imported verbatim.
      const row = gate.rows.find((r) => r.sent_text === text);
      if (row && row.back_tamil) {
        const o = gate.config.translate;
        put(m.translate, { hash: translateKey({ model: o.model, mode: o.mode, source: 'ta-IN', target: 'hi-IN', text: row.sent_text }), model: o.model, mode: o.mode, source: 'ta-IN', target: 'hi-IN', speaker_gender: o.speaker_gender, input: row.sent_text, output: row.hindi, purpose: 'gate-answer (B4 eval, verbatim)', captured_at: gate.run_at, scenario_id: sc.id, step_id: 'answer (imported from results/answers-eval.json)' });
        put(m.translate, { hash: translateKey({ model: o.model, mode: o.mode, source: 'hi-IN', target: 'ta-IN', text: row.hindi }), model: o.model, mode: o.mode, source: 'hi-IN', target: 'ta-IN', speaker_gender: o.speaker_gender, input: row.hindi, output: row.back_tamil, purpose: 'gate-back (B4 eval, verbatim)', captured_at: gate.run_at, scenario_id: sc.id, step_id: 'answer-back (imported from results/answers-eval.json)' });
        report['gate_source'] = `results/answers-eval.json row ${row.id} (run ${gate.run_at})`;
      }
    }
    const pv = must(await g.post(`/api/cases/${caseId}/answers/preview`).send({ text, question_id: questionId }), 'preview').body as { preview_id: string; translated: string; back_translation: string | null; check: { ok: boolean; issues: Array<{ kind: string }> } };
    m.checks.push({ scenario: sc.id, step: 'answer', kind: 'answer', source: text, hindi: pv.translated, back: pv.back_translation, check: pv.check });
    report['answer_check'] = pv.check;
    ctx.step = 'gloss:answer';
    const en = await services.speech.translate(caseId, text, 'ta', 'en');
    m.checks.push({ scenario: sc.id, step: 'gloss:answer', kind: 'gloss', source: text, english: en.text, status: en.status, check: en.text ? checkEnglishGloss({ source: text, english: en.text, card }) : null });
    ctx.step = 'answer';
    c = cv((await customer.get('/api/me')) as { body: unknown });
    must(await g.post(`/api/cases/${caseId}/answers`).send({ command_id: cid(), text, question_id: questionId, ...(draft ? { draft_id: draft } : {}), preview_id: pv.preview_id, ...(pv.check.ok ? {} : { override: true }) }), 'answer send');
    c = cv(must(await customer.get('/api/me'), 'me'));
    ctx.step = 'answer-audio';
    const ans = c.questions.at(-1)!.answers.at(-1)!;
    await audioGet(customer, `/api/me/audio/answer/${ans.answer_id}`, 'audio');
    // GATE: also the simpler wording, so a judge can try it (preview + its Hindi voice); not sent here.
    for (const t of sc.texts.filter((x) => !(sc.answer && 'text_id' in sc.answer && x.text_id === sc.answer.text_id))) {
      ctx.step = `alt:${t.text_id}`;
      const alt = (await g.post(`/api/cases/${caseId}/answers/preview`).send({ text: t.text_ta, question_id: questionId })) as { body: { translated?: string; back_translation?: string | null; check?: unknown } };
      m.checks.push({ scenario: sc.id, step: `alt:${t.text_id}`, kind: 'answer', source: t.text_ta, hindi: alt.body.translated ?? null, back: alt.body.back_translation ?? null, check: alt.body.check ?? null });
      if (alt.body.translated) await services.audio.get(caseId, 'hi', alt.body.translated);
      ctx.step = `gloss:alt:${t.text_id}`;
      await services.speech.translate(caseId, t.text_ta, 'ta', 'en');
    }
  }
  // 6. Budget by voice (synthetic customer voice), then every read-back the flow can speak.
  if (lines['budget']) {
    ctx.step = 'budget';
    const bc = await clip({ clip_id: lines['budget'].clip_id, file: `recorded-audio/clip-${lines['budget'].clip_id}.wav`, voice: 'synthetic_customer', text: lines['budget'].text_hi, lang: 'hi' });
    const heard = must(await upload(customer, '/api/me/turns/audio', bc, cid()), 'budget stt').body as { transcript: string; intent: { kind: string; amount_paise?: number } };
    report['budget_transcript'] = heard.transcript;
    report['budget_intent'] = heard.intent;
    if (heard.intent.kind === 'budget') must(await customer.post('/api/me/budget').send({ command_id: cid(), amount_paise: heard.intent.amount_paise }), 'budget');
  }
  const readbacks = async (label: string) => {
    c = cv(must(await customer.get('/api/me'), 'me'));
    const selectable = c.items.filter((i) => i.selectable);
    for (const sub of subsets(selectable)) {
      ctx.step = `readback:${label}:${sub.map((i) => i.key).join('+')}`;
      const s = cv(must(await customer.post('/api/me/selection').send({ command_id: cid(), item_ids: sub.map((i) => i.item_id), deferred_item_ids: [] }), 'selection'));
      await audioGet(customer, `/api/me/selection/${s.selection!.selection_id}/audio`, 'audio');
    }
  };
  await readbacks('initial');
  // 7. Selection by voice, then the confirm TAP; S1 then edits the brake price and re-confirms.
  if (lines['selection']) {
    ctx.step = 'selection';
    const sc2 = await clip({ clip_id: lines['selection'].clip_id, file: `recorded-audio/clip-${lines['selection'].clip_id}.wav`, voice: 'synthetic_customer', text: lines['selection'].text_hi, lang: 'hi' });
    const heard = must(await upload(customer, '/api/me/turns/audio', sc2, cid()), 'selection stt').body as { transcript: string; intent: { kind: string; item_ids?: string[]; deferred_item_ids?: string[] } };
    report['selection_transcript'] = heard.transcript;
    report['selection_intent'] = heard.intent.kind;
    if (heard.intent.kind === 'selection') {
      const s = cv(must(await customer.post('/api/me/selection').send({ command_id: cid(), item_ids: heard.intent.item_ids, deferred_item_ids: heard.intent.deferred_item_ids, basis: 'speech' }), 'selection'));
      await audioGet(customer, `/api/me/selection/${s.selection!.selection_id}/audio`, 'audio');
      const conf = cv(must(await customer.post('/api/me/confirm').send({ command_id: cid(), selection_id: s.selection!.selection_id, expected_total_paise: s.selection!.total_paise }), 'confirm'));
      report['confirmed_total_paise'] = conf.summary.total_paise;
    }
  }
  if (sc.price_edit) {
    const it = mv(must(await g.get(`/api/cases/${caseId}`), 'view')).items.find((i) => i.key === sc.price_edit!.key)!;
    must(await g.patch(`/api/cases/${caseId}/items/${it.item_id}`).send({ command_id: cid(), unit_price_paise: sc.price_edit.to_paise }), 'price edit');
    await readbacks('after-price-edit');
    c = cv(must(await customer.get('/api/me'), 'me'));
    const re = c.items.filter((i) => i.state === 'REAUTH_REQUIRED');
    const s = cv(must(await customer.post('/api/me/selection').send({ command_id: cid(), item_ids: re.map((i) => i.item_id), deferred_item_ids: [] }), 'reauth selection'));
    await audioGet(customer, `/api/me/selection/${s.selection!.selection_id}/audio`, 'audio');
    const conf = cv(must(await customer.post('/api/me/confirm').send({ command_id: cid(), selection_id: s.selection!.selection_id, expected_total_paise: s.selection!.total_paise }), 'reconfirm'));
    report['final_total_paise'] = conf.summary.total_paise;
  }
  return report;
}

const reports: Record<string, unknown>[] = [];
let completed = false;
try {
  for (const sc of scenarios) {
    console.log(`\n=== ${sc.id}: ${sc.title}`);
    const r = await scenario(sc);
    reports.push(r);
    console.log(JSON.stringify(r, null, 2));
  }
  completed = true;
} finally {
  const usage = existsSync(path.join(tmp, 'data', 'usage.jsonl')) ? readFileSync(path.join(tmp, 'data', 'usage.jsonl'), 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l) as { est_paise: number }) : [];
  const est = usage.reduce((a, u) => a + u.est_paise, 0);
  const realPaise = formula(real_chars.translate, real_chars.tts, realSttMs);
  if (SEED) console.log(`\nseeded cache hits (identical inputs, no call): stt ${seedHits.stt}, translate ${seedHits.translate}, tts ${seedHits.tts}, synthetic clips ${seedHits.clips}`);
  if (ESTIMATE) console.log(`\nESTIMATE (offline, nothing written): a real run would make stt ${calls.stt} (${realSttMs} ms by the bytes/16 rule), translate ${calls.translate} (${real_chars.translate} chars), tts ${calls.tts} (${real_chars.tts} chars) calls not already recorded; estimated ${realPaise} paise by this script's formula`);
  else console.log(`\nREAL provider calls this run: stt ${calls.stt}, translate ${calls.translate} (${real_chars.translate} chars), tts ${calls.tts} (${real_chars.tts} chars); estimated ${realPaise} paise for these calls (the app guard's figure, ${est}, also counts replayed cache hits)`);
  if (ESTIMATE) {
    // nothing is written in an estimate
  } else if (!completed) {
    // Never overwrite the library with a partial run: keep what was recorded so far next to it for inspection.
    writeFileSync(`${MANIFEST}.partial`, `${JSON.stringify(m, null, 1)}\n`);
    console.log(`run failed: the manifest was NOT changed (partial capture in ${MANIFEST}.partial; its entries are reused next time)`);
  } else if (!STT_ONLY) {
    // A partial (--scenario) run keeps the other scenarios' entries.
    if (ONLY) {
      for (const e of prev.stt) if (!m.stt.some((x) => x.hash === e.hash) && e.scenario_id !== ONLY) m.stt.push(e);
      for (const e of prev.translate) if (!m.translate.some((x) => x.hash === e.hash) && e.scenario_id !== ONLY) m.translate.push(e);
      for (const e of prev.tts) if (!m.tts.some((x) => x.hash === e.hash) && e.scenario_id !== ONLY) m.tts.push(e);
      for (const c of prev.clips) if (!m.clips.some((x) => x.clip_id === c.clip_id)) m.clips.push(c);
      for (const c of prev.checks) if (c['scenario'] !== ONLY) m.checks.push(c);
    }
    m.note = 'Real Sarvam outputs recorded once by npm run record:samples through the app\'s own adapters (B6). Text fixtures only: Bulbul audio files are not in the repository (samples/recorded-audio/ is gitignored; docs/ASSETS.md). Replayed by exact content hash in Sample mode; anything else needs a key.';
    m.generated_at = now();
    m.runs = [...m.runs, { at: m.generated_at, scenarios: scenarios.map((s) => s.id), calls: { ...calls }, est_paise_app: est, fresh: FRESH }];
    m.stt.sort((a, b) => a.hash.localeCompare(b.hash));
    m.translate.sort((a, b) => a.hash.localeCompare(b.hash));
    m.tts.sort((a, b) => a.hash.localeCompare(b.hash));
    m.clips.sort((a, b) => a.clip_id.localeCompare(b.clip_id));
    writeFileSync(MANIFEST, `${JSON.stringify(ManifestSchema.parse(m), null, 1)}\n`);
    // B8: keep the other sections (customer_lines: speech generations and transcription attempts, A3).
    const keep = existsSync(TAKES_FILE) ? (JSON.parse(readFileSync(TAKES_FILE, 'utf8')) as Record<string, unknown>) : {};
    writeFileSync(TAKES_FILE, `${JSON.stringify({ ...keep, note: 'B6b best-of-N recorded takes: every take of each S1-S4 Tamil->Hindi reason/answer translation, its Tamil read-back and the meaning-check result; "selected" is the take the library uses (see docs/ASSETS.md). B8: customer_lines lists the recorded Saaras attempts and synthetic speech generations of the customer lines (A3).', sets: takeSets }, null, 1)}\n`);
    // DEC-375: a --scenario run writes its own report file, so the full run's report is not replaced.
    writeFileSync(path.resolve(ONLY ? `results/record-samples-${ONLY}.json` : 'results/record-samples.json'), `${JSON.stringify({ script: 'scripts/record-samples.ts', at: m.generated_at, ...(ONLY ? { scenario: ONLY } : {}), calls, est_paise_formula: realPaise, ...(CAP !== null ? { cap_paise: CAP } : {}), ...(SEED ? { seed_manifest: path.basename(path.dirname(SEED)) + '/' + path.basename(SEED), seed_hits: seedHits } : {}), est_paise_app: est, reports }, null, 2)}\n`);
    rmSync(`${MANIFEST}.partial`, { force: true });
    console.log(`wrote ${MANIFEST}: ${m.stt.length} transcripts, ${m.translate.length} translations, ${m.tts.length} voice clips listed, ${m.clips.length} input clips`);
  } else {
    // Keep the transcripts (Saaras is not deterministic: the full run must reuse exactly these) and the rest as it was.
    for (const e of prev.stt) if (!m.stt.some((x) => x.hash === e.hash)) m.stt.push(e);
    m.translate = prev.translate;
    m.tts = prev.tts;
    m.checks = prev.checks;
    for (const c of prev.clips) if (!m.clips.some((x) => x.clip_id === c.clip_id)) m.clips.push(c);
    m.note = prev.note || 'STT-only pass (record:samples --stt-only); translations not recorded yet.';
    m.generated_at = prev.generated_at || now();
    writeFileSync(MANIFEST, `${JSON.stringify(ManifestSchema.parse(m), null, 1)}\n`);
    writeFileSync(path.resolve('results/record-samples-stt.json'), `${JSON.stringify({ at: now(), calls, reports }, null, 2)}\n`);
  }
  services.stop();
  rmSync(tmp, { recursive: true, force: true });
  const faults = logs.filter((l) => /translate failed|error/i.test(l));
  if (faults.length > 0) console.log(`log lines with failures:\n${faults.join('\n')}`);
}
