// B3 evaluation against the REAL Sarvam APIs (npm run eval:b3). Uses the production providers, the same guards
// (DEC-56) and its own spend guard capped at ₹5 (aborts when refused). Writes results/b3-eval.json; synthetic audio
// is labelled as such and saved under out/b3/ (git-ignored). Never prints the key.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadRateCardFile } from '../src/ledger/rate-card-file.ts';
import { sarvamStt, type SttOptions } from '../src/speech/stt.ts';
import { sarvamTranslate } from '../src/speech/translate.ts';
import { sarvamTts } from '../src/speech/tts.ts';
import { parseVoices } from '../src/speech/voices.ts';
import { extractFindings } from '../src/understand/findings.ts';
import { parseCustomerIntent } from '../src/understand/intent.ts';
import { loadSpeechConfig, scriptMismatch, SpeechService } from '../server/speech.ts';
import { SpendGuard } from '../server/spend.ts';

const key = (process.env['SARVAM_API_KEY'] ?? '').trim();
if (!key) {
  console.error('SARVAM_API_KEY is not set (.env). Nothing was called.');
  process.exit(2);
}

const card = loadRateCardFile();
const voices = parseVoices(JSON.parse(readFileSync('config/voices.json', 'utf8')));
const config = loadSpeechConfig();
const spend = new SpendGuard({ file: path.join(mkdtempSync(path.join(os.tmpdir(), 'gl-eval-')), 'usage.jsonl'), now: () => new Date(), dailyCapPaise: 500, totalCapPaise: 500 });
const stt = sarvamStt(key);
const tts = sarvamTts(key);
const speech = new SpeechService({ stt, translate: sarvamTranslate(key), spend, config, rateCard: card, now: () => Date.now() });
mkdirSync('out/b3', { recursive: true });
mkdirSync('results', { recursive: true });

interface Stage {
  stage: string;
  provider: string;
  model: string;
  mode: string | null;
  language: string | null;
  input: string;
  input_kind: 'real recording' | 'synthetic (Bulbul)' | 'text';
  output: string | null;
  latency_ms: number;
  est_paise: number;
  error: string | null;
}
const stages: Stage[] = [];
let totalPaise = 0;

function wavMs(buf: Uint8Array): number {
  const b = Buffer.from(buf);
  let off = 12;
  let byteRate = 0;
  while (off + 8 <= b.length) {
    const id = b.toString('ascii', off, off + 4);
    const size = b.readUInt32LE(off + 4);
    if (id === 'fmt ') byteRate = b.readUInt32LE(off + 16);
    if (id === 'data') return byteRate ? Math.round((Math.min(size, b.length - off - 8) / byteRate) * 1000) : 30_000;
    off += 8 + size + (size % 2);
  }
  return 30_000;
}

function m4aMs(file: string): number {
  try {
    const out = execFileSync('afinfo', [file], { encoding: 'utf8' });
    const m = /estimated duration: ([0-9.]+)/.exec(out);
    if (m) return Math.round(Number(m[1]) * 1000);
  } catch {
    /* not macOS: use the REST limit as a conservative estimate */
  }
  return 30_000;
}

async function reserveOrAbort(usage: { ms: number } | { chars: number }) {
  const r = await spend.reserve(usage);
  if (!r) {
    console.error('Spend guard refused the next call (cap ₹5). Aborting the evaluation.');
    writeResults(true);
    process.exit(3);
  }
  return r;
}

async function sttStage(stage: string, audio: Uint8Array, mime: string, ms: number, opts: SttOptions, kind: Stage['input_kind'], input: string) {
  const r = await reserveOrAbort({ ms });
  const t0 = performance.now();
  try {
    const out = await stt.transcribe(audio, mime, opts);
    await spend.commit(r, stt.label(opts));
    totalPaise += r.est_paise;
    stages.push({ stage, provider: 'sarvam', model: opts.model, mode: opts.mode, language: opts.language_code, input, input_kind: kind, output: out.transcript, latency_ms: Math.round(performance.now() - t0), est_paise: r.est_paise, error: null });
    return out;
  } catch (e) {
    spend.release(r);
    stages.push({ stage, provider: 'sarvam', model: opts.model, mode: opts.mode, language: opts.language_code, input, input_kind: kind, output: null, latency_ms: Math.round(performance.now() - t0), est_paise: 0, error: String(e) });
    return null;
  }
}

async function ttsStage(stage: string, text: string, lang: 'hi' | 'ta', file: string) {
  const voice = voices[lang]!;
  const r = await reserveOrAbort({ chars: text.length });
  const t0 = performance.now();
  try {
    const audio = await tts.synthesize(text, voice);
    await spend.commit(r, tts.label(voice));
    totalPaise += r.est_paise;
    writeFileSync(file, audio);
    stages.push({ stage, provider: 'sarvam', model: voice.model, mode: voice.speaker, language: voice.language_code, input: text, input_kind: 'text', output: `${file} (${audio.length} bytes, ${wavMs(audio)} ms)`, latency_ms: Math.round(performance.now() - t0), est_paise: r.est_paise, error: null });
    return audio;
  } catch (e) {
    spend.release(r);
    stages.push({ stage, provider: 'sarvam', model: voice.model, mode: voice.speaker, language: voice.language_code, input: text, input_kind: 'text', output: null, latency_ms: Math.round(performance.now() - t0), est_paise: 0, error: String(e) });
    return null;
  }
}

async function translateStage(stage: string, text: string, source: 'ta' | 'hi', target: 'ta' | 'hi') {
  const before = spend.totals().total_paise;
  const out = await speech.translate('eval', text, source, target);
  const est = spend.totals().total_paise - before;
  totalPaise += est;
  stages.push({
    stage,
    provider: 'sarvam',
    model: out.model,
    mode: out.mode,
    language: `${source}->${target}`,
    input: out.sent_text,
    input_kind: 'text',
    output: out.text ?? `(${out.status}: ${out.detail ?? ''})`,
    latency_ms: out.latency_ms,
    est_paise: est,
    error: out.status === 'failed' ? out.detail : null,
  });
  return out;
}

const results: Record<string, unknown> = {};
function writeResults(aborted = false) {
  const doc = {
    script: 'scripts/eval-b3.ts',
    run_at: new Date().toISOString(),
    aborted,
    config: { mechanic_stt: config.mechanic_stt, customer_stt: config.customer_stt, translate: config.translate, translation_source: config.translation_source, voices: { hi: voices.hi?.speaker, ta: voices.ta?.speaker } },
    spend: { estimated_total_paise: totalPaise, cap_paise: 500, method: 'Saaras 49 paise/minute rounded up per call; Mayura and Bulbul 2 paise per 10 characters (estimates)' },
    stages,
    ...results,
  };
  writeFileSync('results/b3-eval.json', `${JSON.stringify(doc, null, 2)}\n`);
}

// ---------------- --probes: follow-up probes merged into the existing results file ----------------
if (process.argv.includes('--probes')) {
  const a1File0 = 'samples/a1_mechanic_ta.m4a';
  const clip = new Uint8Array(readFileSync(a1File0));
  const ms = m4aMs(a1File0);
  const kt = speech.keyterms('mechanic');
  const probes: Record<string, unknown> = {};
  const p1 = await sttStage('probe: A1 codemix, NO keyterms', clip, 'audio/mp4', ms, { model: 'saaras:v4', mode: 'codemix', language_code: 'ta-IN' }, 'real recording', a1File0);
  const p2 = await sttStage('probe: A1 codemix with rate-card keyterms (repeat)', clip, 'audio/mp4', ms, { model: 'saaras:v4', mode: 'codemix', language_code: 'ta-IN', keyterms: kt }, 'real recording', a1File0);
  const p3 = await sttStage('probe: A1 transcribe with keyterms (repeat)', clip, 'audio/mp4', ms, { model: 'saaras:v4', mode: 'transcribe', language_code: 'ta-IN', keyterms: kt }, 'real recording', a1File0);
  const p4 = await sttStage('probe: A1 codemix auto-detect (no language_code)', clip, 'audio/mp4', ms, { model: 'saaras:v4', mode: 'codemix', language_code: null, keyterms: kt }, 'real recording', a1File0);
  for (const [k, v] of [['codemix_no_keyterms', p1], ['codemix_keyterms_repeat', p2], ['transcribe_keyterms_repeat', p3], ['mechanic_auto_detect', p4]] as const) {
    if (v) probes[k] = { transcript: v.transcript, detected: v.language_code, findings: extractFindings(v.transcript, card).findings.map((f) => `${f.key}/${f.urgency}`) };
  }
  for (const id of ['a2', 'a4', 'a5']) {
    const f = `out/b3/${id}_hi_synthetic.wav`;
    const audio = new Uint8Array(readFileSync(f));
    const out = await sttStage(`probe: ${id.toUpperCase()} customer auto-detect (no language_code)`, audio, 'audio/wav', wavMs(audio), { model: 'saaras:v4', mode: 'transcribe', language_code: null, keyterms: speech.keyterms('customer') }, 'synthetic (Bulbul)', f);
    if (out) probes[`${id}_customer_auto_detect`] = { transcript: out.transcript, detected: out.language_code, probability: out.language_probability, intent: parseCustomerIntent(out.transcript, card) };
  }
  const tamilAsCustomer = await sttStage('probe: Tamil clip as customer audio, auto-detect', clip, 'audio/mp4', ms, { model: 'saaras:v4', mode: 'transcribe', language_code: null }, 'real recording', a1File0);
  if (tamilAsCustomer) probes['tamil_clip_customer_auto_detect'] = { transcript: tamilAsCustomer.transcript, detected: tamilAsCustomer.language_code, probability: tamilAsCustomer.language_probability };
  const prev = JSON.parse(readFileSync('results/b3-eval.json', 'utf8')) as Record<string, unknown> & { stages: Stage[]; spend: { estimated_total_paise: number } };
  prev['probes'] = { run_at: new Date().toISOString(), estimated_paise: totalPaise, ...probes };
  prev.stages = [...prev.stages, ...stages];
  prev.spend.estimated_total_paise += totalPaise;
  writeFileSync('results/b3-eval.json', `${JSON.stringify(prev, null, 2)}\n`);
  for (const st of stages) console.log(`${st.stage} | ${st.model}/${st.mode ?? '-'} | ${st.language ?? 'auto'} | ${(st.output ?? st.error ?? '').replace(/\n/g, ' ')} | ${st.latency_ms} | ${st.est_paise}`);
  console.log(JSON.stringify(probes, null, 2));
  console.log(`Probe spend: ${totalPaise} paise; eval total now ${prev.spend.estimated_total_paise} paise.`);
  process.exit(0);
}

// ---------------- A1: the real mechanic clip ----------------
const a1File = 'samples/a1_mechanic_ta.m4a';
const a1 = new Uint8Array(readFileSync(a1File));
const a1Ms = m4aMs(a1File);
const mechOpts = (mode: 'codemix' | 'transcribe'): SttOptions => ({ model: 'saaras:v4', mode, language_code: 'ta-IN', keyterms: speech.keyterms('mechanic') });
const a1Codemix = await sttStage('A1 STT codemix', a1, 'audio/mp4', a1Ms, mechOpts('codemix'), 'real recording', a1File);
const a1Transcribe = await sttStage('A1 STT transcribe', a1, 'audio/mp4', a1Ms, mechOpts('transcribe'), 'real recording', a1File);

const a1Results: Record<string, unknown> = {};
for (const [label, out] of [['codemix', a1Codemix], ['transcribe', a1Transcribe]] as const) {
  if (!out) continue;
  const ex = extractFindings(out.transcript, card);
  const reasons = [];
  for (const f of ex.findings) {
    const tr = await translateStage(`A1 reason ta->hi (${label} source): ${f.key}`, f.source_phrase, 'ta', 'hi');
    reasons.push({ key: f.key, source_phrase: f.source_phrase, urgency: f.urgency, urgency_phrase: f.urgency_phrase, sent_text: tr.sent_text, hindi: tr.text, guard: tr.status, detail: tr.detail });
  }
  a1Results[label] = { transcript: out.transcript, findings: ex.findings.map((f) => ({ key: f.key, urgency: f.urgency, source_phrase: f.source_phrase, urgency_phrase: f.urgency_phrase })), needs_attention: ex.unmatched.map((u) => u.text), reasons };
}
results['a1'] = a1Results;

// ---------------- A2 / A4 / A5: customer Hindi speech (synthetic) ----------------
const customer = [
  ['A2', 'ब्रेक अभी बदलना ज़रूरी है क्या? और हॉर्न बाद में बदल सकते हैं?'],
  ['A4', 'मेरे पास सात सौ रुपये हैं।'],
  ['A5', 'ब्रेक और चेन कर दो, हॉर्न बाद में।'],
] as const;
const customerResults: Record<string, unknown> = {};
for (const [id, sentence] of customer) {
  const file = `out/b3/${id.toLowerCase()}_hi_synthetic.wav`;
  const audio = await ttsStage(`${id} synthesise Hindi (aparna)`, sentence, 'hi', file);
  if (!audio) continue;
  const ms = wavMs(audio);
  const per: Record<string, unknown> = { sentence, synthetic_audio: file };
  for (const mode of ['transcribe', 'codemix'] as const) {
    const out = await sttStage(`${id} STT hi-IN ${mode}`, audio, 'audio/wav', ms, { model: 'saaras:v4', mode, language_code: 'hi-IN', keyterms: speech.keyterms('customer') }, 'synthetic (Bulbul)', file);
    if (out) per[mode] = { transcript: out.transcript, intent: parseCustomerIntent(out.transcript, card) };
  }
  if (id === 'A2') {
    const tr = await translateStage('A2 question hi->ta', sentence, 'hi', 'ta');
    per['tamil'] = { text: tr.text, guard: tr.status };
  }
  customerResults[id] = per;
}
results['customer'] = customerResults;

// ---------------- A3: the mechanic's answer ----------------
const A3_TA = 'பிரேக்கை இப்பவே மாத்திடுங்க. ஹாரனை அப்புறம் பார்த்துக்கலாம்.';
const a3Real = 'samples/a3_mechanic_ta.m4a';
let a3Audio: Uint8Array | null = null;
let a3Kind: Stage['input_kind'] = 'synthetic (Bulbul)';
let a3Mime = 'audio/wav';
let a3Ms = 0;
try {
  a3Audio = new Uint8Array(readFileSync(a3Real));
  a3Kind = 'real recording';
  a3Mime = 'audio/mp4';
  a3Ms = m4aMs(a3Real);
} catch {
  a3Audio = await ttsStage('A3 synthesise Tamil (gokul)', A3_TA, 'ta', 'out/b3/a3_ta_synthetic.wav');
  a3Ms = a3Audio ? wavMs(a3Audio) : 0;
}
if (a3Audio) {
  const out = await sttStage('A3 STT ta-IN codemix', a3Audio, a3Mime, a3Ms, mechOpts('codemix'), a3Kind, a3Kind === 'real recording' ? a3Real : 'out/b3/a3_ta_synthetic.wav');
  if (out) {
    const tr = await translateStage('A3 answer ta->hi', out.transcript, 'ta', 'hi');
    const spoken = tr.text ? await ttsStage('A3 answer spoken in Hindi (aparna)', tr.text, 'hi', 'out/b3/a3_answer_hi.wav') : null;
    results['a3'] = { input: a3Kind, transcript: out.transcript, hindi: tr.text, guard: tr.status, audio: spoken ? 'out/b3/a3_answer_hi.wav' : null };
  }
}

// ---------------- GL-12 probe: the Tamil clip sent as customer (Hindi) audio ----------------
const probe = await sttStage('GL-12 probe: Tamil clip as hi-IN customer audio', a1, 'audio/mp4', a1Ms, { model: 'saaras:v4', mode: 'transcribe', language_code: 'hi-IN' }, 'real recording', a1File);
if (probe) results['gl12_probe'] = { transcript: probe.transcript, rejected_as_unsupported: scriptMismatch(probe.transcript, ['Devanagari', 'Latin']) };

writeResults();

// ---------------- print ----------------
console.log('\nstage | model/mode | language | output | ms | est paise');
for (const s of stages) console.log(`${s.stage} | ${s.model}/${s.mode ?? '-'} | ${s.language ?? '-'} | ${(s.output ?? s.error ?? '').replace(/\n/g, ' ')} | ${s.latency_ms} | ${s.est_paise}`);
console.log(`\nA1 extraction:\n${JSON.stringify(results['a1'], null, 2)}`);
console.log(`\ncustomer intents:\n${JSON.stringify(results['customer'], null, 2)}`);
console.log(`\nA3:\n${JSON.stringify(results['a3'], null, 2)}`);
console.log(`\nGL-12 probe:\n${JSON.stringify(results['gl12_probe'], null, 2)}`);
console.log(`\nEstimated spend: ${totalPaise} paise. Wrote results/b3-eval.json`);
