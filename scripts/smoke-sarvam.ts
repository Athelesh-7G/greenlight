// B0 smoke test against the real Sarvam REST APIs (no SDK).
// Run: node --env-file=.env --import tsx scripts/smoke-sarvam.ts samples/a1_mechanic_ta.m4a   (npm run smoke)
// Parameters verified against docs.sarvam.ai on 2026-11-28 (see docs/PLATFORM_FACTS.md).
// Writes results/smoke-b0.json (no keys) and audio to out/ (git-ignored).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { ProviderError, sarvamRequest } from '../src/speech/http.ts';
import { SttResponse, TranslateResponse, TtsResponse } from '../src/speech/sarvam-schemas.ts';

const STT_MODEL = 'saaras:v4';
const MAYURA_MODEL = 'mayura:v1';
const TTS_MODEL = 'bulbul:v4-flash';
const MAYURA_MAX_CHARS = 1000;
const STT_TIMEOUT_MS = 60_000;
const TEXT_TIMEOUT_MS = 30_000;

const KEYTERMS = [
  'front brake pad',
  'brake pad set',
  'brake pad',
  'front brake',
  'chain set',
  'chain',
  'horn',
  'clutch cable',
  'spark plug',
  'headlight',
  'tyre',
  'battery',
  'brake',
  'பிரேக் பேட்',
  'பிரேக் பேட் செட்',
  'பிரேக்',
  'செயின்',
  'செயின் செட்',
  'ஹாரன்',
];

const A2_HI = 'ब्रेक अभी बदलना ज़रूरी है क्या? और हॉर्न बाद में बदल सकते हैं?';
const A3_TA = 'பிரேக்கை இப்பவே மாத்திடுங்க. ஹாரனை அப்புறம் பார்த்துக்கலாம்.';
const A3_HI_EXPECTED_DRAFT = 'ब्रेक अभी बदल दीजिए। हॉर्न बाद में देख सकते हैं।';
const READBACK_HI =
  'आपने ये काम चुने हैं: ब्रेक पैड सेट चार सौ पचास रुपये और चेन सेट एक सौ बीस रुपये। कुल पाँच सौ सत्तर रुपये। पक्का करने के लिए हरा बटन दबाइए।';
const READBACK_TA =
  'நீங்கள் தேர்ந்தெடுத்த வேலைகள்: பிரேக் பேட் செட் நானூற்று ஐம்பது ரூபாய், செயின் செட் நூற்று இருபது ரூபாய். மொத்தம் ஐநூற்று எழுபது ரூபாய்.';
const HINDI_SPEAKERS = ['shubh_hi_customer', 'ritu_hi_customer', 'aparna_hi_customer'] as const;
// Provisional, used only for out/answer_hi.wav and the pace test; the user picks the final voice by listening.
const PROVISIONAL_HI_SPEAKER = 'ritu_hi_customer';
const TAMIL_SPEAKER = 'gokul_ta_narration';
const PACE_TEST = 0.8;

interface StageRecord {
  stage: string;
  ok: boolean;
  ms: number;
  attempts: number | null;
  params: Record<string, unknown>;
  output?: Record<string, unknown>;
  error?: { kind: string; status: number | null; message: string; body: string | null };
}

const stages: StageRecord[] = [];
let haltReason: string | null = null;

function mimeFor(file: string): string {
  const ext = path.extname(file).toLowerCase();
  if (ext === '.m4a' || ext === '.mp4') return 'audio/mp4';
  if (ext === '.wav') return 'audio/wav';
  if (ext === '.mp3') return 'audio/mpeg';
  if (ext === '.webm') return 'audio/webm';
  if (ext === '.ogg' || ext === '.opus') return 'audio/ogg';
  return 'application/octet-stream';
}

/** Duration of a PCM WAV from its header (fmt byte rate and data chunk size). */
function wavDurationSec(buf: Buffer): number | null {
  if (buf.length < 12 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') return null;
  let offset = 12;
  let byteRate: number | null = null;
  while (offset + 8 <= buf.length) {
    const id = buf.toString('ascii', offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    if (id === 'fmt ' && offset + 16 <= buf.length) byteRate = buf.readUInt32LE(offset + 8 + 8);
    if (id === 'data') {
      if (!byteRate) return null;
      // Some encoders write 0 or 0xFFFFFFFF for streaming; fall back to the bytes actually present.
      const dataBytes = size === 0 || size === 0xffffffff ? buf.length - offset - 8 : Math.min(size, buf.length - offset - 8);
      return Math.round((dataBytes / byteRate) * 1000) / 1000;
    }
    offset += 8 + size + (size % 2);
  }
  return null;
}

async function stage<T extends Record<string, unknown>>(
  name: string,
  params: Record<string, unknown>,
  run: () => Promise<{ output: T; attempts: number }>,
): Promise<T | null> {
  if (haltReason) {
    stages.push({ stage: name, ok: false, ms: 0, attempts: 0, params, error: { kind: 'skipped', status: null, message: haltReason, body: null } });
    console.log(`\n[${name}] SKIPPED: ${haltReason}`);
    return null;
  }
  console.log(`\n[${name}] ${JSON.stringify(params)}`);
  const t0 = performance.now();
  try {
    const { output, attempts } = await run();
    const ms = Math.round(performance.now() - t0);
    stages.push({ stage: name, ok: true, ms, attempts, params, output });
    console.log(`  ok in ${ms} ms (attempts: ${attempts})`);
    return output;
  } catch (err) {
    const ms = Math.round(performance.now() - t0);
    const pe = err instanceof ProviderError ? err : null;
    const error = {
      kind: pe?.kind ?? 'client_error',
      status: pe?.status ?? null,
      message: err instanceof Error ? err.message : String(err),
      body: pe?.body ?? null,
    };
    stages.push({ stage: name, ok: false, ms, attempts: pe?.attempts ?? null, params, error });
    console.log(`  FAILED in ${ms} ms: ${error.message}`);
    if (error.body) console.log(`  error body: ${error.body}`);
    if (pe?.kind === 'balance_exhausted') haltReason = 'HTTP 402: Sarvam balance exhausted (not retried); remaining calls skipped';
    if (pe?.kind === 'auth') haltReason = 'HTTP 403: key invalid or unauthorised; remaining calls skipped';
    return null;
  }
}

async function main(): Promise<void> {
  const apiKey = (process.env['SARVAM_API_KEY'] ?? '').trim();
  const clipPath = process.argv[2];
  if (!apiKey) {
    console.error('SARVAM_API_KEY is not set (paste it into .env). Nothing was called.');
    process.exit(2);
  }
  if (!clipPath) {
    console.error('Usage: node --env-file=.env --import tsx scripts/smoke-sarvam.ts <clip>');
    process.exit(2);
  }
  const clip = readFileSync(clipPath);
  const clipName = path.basename(clipPath);
  const clipMime = mimeFor(clipPath);
  mkdirSync('out', { recursive: true });
  mkdirSync('results', { recursive: true });
  console.log(`Clip: ${clipPath} (${clip.length} bytes, sent as ${clipMime})`);
  console.log(`Key: set (${apiKey.length} chars, value masked)`);

  // ---------------- (a)/(b) Speech-to-text ----------------
  const sttForm = (mode: string, languageCode: string | null): FormData => {
    const form = new FormData();
    form.append('file', new Blob([clip], { type: clipMime }), clipName);
    form.append('model', STT_MODEL);
    form.append('mode', mode);
    if (languageCode) form.append('language_code', languageCode);
    form.append('keyterms', JSON.stringify(KEYTERMS));
    return form;
  };

  const stt = async (name: string, mode: string, languageCode: string | null) => {
    const fieldNames = [...sttForm(mode, languageCode).keys()];
    console.log(`\n[${name}] outgoing multipart field names: ${fieldNames.join(', ')} (header api-subscription-key: ***masked***)`);
    return stage(
      name,
      { endpoint: 'POST /speech-to-text', model: STT_MODEL, mode, language_code: languageCode ?? '(omitted: auto-detect)', keyterms_count: KEYTERMS.length, multipart_fields: fieldNames },
      async () => {
        const res = await sarvamRequest({ path: '/speech-to-text', apiKey, body: () => sttForm(mode, languageCode), timeoutMs: STT_TIMEOUT_MS });
        const parsed = SttResponse.parse(res.json);
        console.log(`  transcript: ${parsed.transcript}`);
        console.log(`  language_code: ${parsed.language_code ?? 'null'}  language_probability: ${parsed.language_probability ?? 'null'}`);
        return { output: { ...parsed }, attempts: res.attempts };
      },
    );
  };

  const sttTranscribe = await stt('stt_ta_transcribe', 'transcribe', 'ta-IN');
  const sttCodemix = await stt('stt_ta_codemix', 'codemix', 'ta-IN');
  const sttAuto = await stt('stt_autodetect_transcribe', 'transcribe', null);

  console.log('\n================ Saaras transcripts side by side ================');
  console.log(`transcribe | ${sttTranscribe?.['transcript'] ?? '(failed)'}`);
  console.log(`codemix    | ${sttCodemix?.['transcript'] ?? '(failed)'}`);
  console.log(`auto       | ${sttAuto?.['transcript'] ?? '(failed)'}  [detected: ${sttAuto?.['language_code'] ?? 'n/a'}, p=${sttAuto?.['language_probability'] ?? 'n/a'}]`);

  // ---------------- (c) Translation ----------------
  const translate = (name: string, input: string, source: string, target: string, mode: string) =>
    stage(
      name,
      { endpoint: 'POST /translate', model: MAYURA_MODEL, mode, source_language_code: source, target_language_code: target, speaker_gender: 'Male', input_chars: input.length },
      async () => {
        if (input.length > MAYURA_MAX_CHARS) throw new Error(`input is ${input.length} chars; Mayura cap is ${MAYURA_MAX_CHARS}`);
        const res = await sarvamRequest({
          path: '/translate',
          apiKey,
          timeoutMs: TEXT_TIMEOUT_MS,
          body: () => ({ input, source_language_code: source, target_language_code: target, model: MAYURA_MODEL, mode, speaker_gender: 'Male' }),
        });
        const parsed = TranslateResponse.parse(res.json);
        console.log(`  in : ${input}`);
        console.log(`  out: ${parsed.translated_text}`);
        return { output: { input, ...parsed }, attempts: res.attempts };
      },
    );

  const translations: Record<string, string | null> = {};
  for (const [label, rec] of [['transcribe', sttTranscribe], ['codemix', sttCodemix]] as const) {
    const text = typeof rec?.['transcript'] === 'string' ? rec['transcript'] : '';
    for (const mode of ['modern-colloquial', 'code-mixed']) {
      const name = `mt_a1_${label}_ta_hi_${mode}`;
      if (!text) {
        stages.push({ stage: name, ok: false, ms: 0, attempts: 0, params: { mode }, error: { kind: 'skipped', status: null, message: `no ${label} transcript`, body: null } });
        translations[name] = null;
        continue;
      }
      const out = await translate(name, text, 'ta-IN', 'hi-IN', mode);
      translations[name] = (out?.['translated_text'] as string | undefined) ?? null;
    }
  }
  for (const mode of ['modern-colloquial', 'code-mixed']) {
    const a2 = await translate(`mt_a2_hi_ta_${mode}`, A2_HI, 'hi-IN', 'ta-IN', mode);
    translations[`mt_a2_hi_ta_${mode}`] = (a2?.['translated_text'] as string | undefined) ?? null;
    const a3 = await translate(`mt_a3_ta_hi_${mode}`, A3_TA, 'ta-IN', 'hi-IN', mode);
    translations[`mt_a3_ta_hi_${mode}`] = (a3?.['translated_text'] as string | undefined) ?? null;
  }

  // ---------------- (d) Text-to-speech ----------------
  const outputs: Array<{ file: string; bytes: number; duration_s: number | null; speaker: string; pace: number }> = [];
  const tts = (name: string, text: string, languageCode: string, speaker: string, outFile: string, pace = 1.0) =>
    stage(
      name,
      { endpoint: 'POST /text-to-speech', model: TTS_MODEL, speaker, language_code: languageCode, pace, text_chars: text.length, out: outFile },
      async () => {
        const res = await sarvamRequest({
          path: '/text-to-speech',
          apiKey,
          timeoutMs: TEXT_TIMEOUT_MS,
          body: () => ({ text, language_code: languageCode, speaker, model: TTS_MODEL, pace }),
        });
        const parsed = TtsResponse.parse(res.json);
        const audio = Buffer.concat(parsed.audios.map((a) => Buffer.from(a, 'base64')));
        writeFileSync(outFile, audio);
        const duration = wavDurationSec(audio);
        outputs.push({ file: outFile, bytes: audio.length, duration_s: duration, speaker, pace });
        console.log(`  wrote ${outFile}: ${audio.length} bytes, ${duration ?? '?'} s of audio`);
        return { output: { request_id: parsed.request_id ?? null, file: outFile, bytes: audio.length, duration_s: duration, audios_count: parsed.audios.length }, attempts: res.attempts };
      },
    );

  for (const speaker of HINDI_SPEAKERS) {
    await tts(`tts_hi_readback_${speaker}`, READBACK_HI, 'hi-IN', speaker, `out/tts_hi_${speaker}.wav`);
  }
  await tts(`tts_hi_readback_${PROVISIONAL_HI_SPEAKER}_pace${PACE_TEST}`, READBACK_HI, 'hi-IN', PROVISIONAL_HI_SPEAKER, `out/tts_hi_${PROVISIONAL_HI_SPEAKER}_pace${PACE_TEST}.wav`, PACE_TEST);
  // code-mixed is used for the spoken answer: in the first B0 run modern-colloquial mistranslated A3 (see PLATFORM_FACTS).
  const A3_SOURCE = 'mt_a3_ta_hi_code-mixed';
  const a3Hindi = translations[A3_SOURCE] ?? null;
  const answerText = a3Hindi ?? A3_HI_EXPECTED_DRAFT;
  await tts('tts_hi_answer_a3', answerText, 'hi-IN', PROVISIONAL_HI_SPEAKER, 'out/answer_hi.wav');
  await tts('tts_ta_readback', READBACK_TA, 'ta-IN', TAMIL_SPEAKER, 'out/tts_ta.wav');

  // ---------------- (e) Results file ----------------
  const pace1 = outputs.find((o) => o.file === `out/tts_hi_${PROVISIONAL_HI_SPEAKER}.wav`);
  const paceSlow = outputs.find((o) => o.pace === PACE_TEST);
  const translateChars = stages.filter((s) => s.ok && s.stage.startsWith('mt_')).reduce((n, s) => n + Number(s.params['input_chars'] ?? 0), 0);
  const ttsChars = stages.filter((s) => s.ok && s.stage.startsWith('tts_')).reduce((n, s) => n + Number(s.params['text_chars'] ?? 0), 0);

  const results = {
    script: 'scripts/smoke-sarvam.ts',
    run_at: new Date().toISOString(),
    node: process.version,
    clip: { path: clipPath, bytes: clip.length, mime_sent: clipMime },
    models: { stt: STT_MODEL, translate: MAYURA_MODEL, tts: TTS_MODEL },
    keyterms: KEYTERMS,
    transcripts: {
      transcribe_ta_IN: sttTranscribe?.['transcript'] ?? null,
      codemix_ta_IN: sttCodemix?.['transcript'] ?? null,
      autodetect: {
        transcript: sttAuto?.['transcript'] ?? null,
        language_code: sttAuto?.['language_code'] ?? null,
        language_probability: sttAuto?.['language_probability'] ?? null,
      },
    },
    translations,
    answer_hi_source: a3Hindi ? A3_SOURCE : 'A3 expected draft (translation failed)',
    tts_outputs: outputs,
    pace_test: {
      speaker: PROVISIONAL_HI_SPEAKER,
      pace_1_0_duration_s: pace1?.duration_s ?? null,
      pace_0_8_duration_s: paceSlow?.duration_s ?? null,
      slower_audio_is_longer: pace1?.duration_s != null && paceSlow?.duration_s != null ? paceSlow.duration_s > pace1.duration_s : null,
    },
    usage: { stt_calls: stages.filter((s) => s.stage.startsWith('stt_') && s.ok).length, translate_input_chars: translateChars, tts_input_chars: ttsChars },
    latencies_ms: Object.fromEntries(stages.map((s) => [s.stage, s.ms])),
    stages,
    halted: haltReason,
  };
  writeFileSync('results/smoke-b0.json', `${JSON.stringify(results, null, 2)}\n`);

  console.log('\n================ Latencies (ms) ================');
  for (const s of stages) console.log(`${s.ok ? 'ok  ' : 'FAIL'} ${String(s.ms).padStart(6)}  ${s.stage}`);
  console.log('\n================ out/ files ================');
  for (const o of outputs) console.log(`${o.file}  ${o.bytes} bytes  ${o.duration_s ?? '?'} s  speaker=${o.speaker} pace=${o.pace}`);
  console.log('\nWrote results/smoke-b0.json');
  const failed = stages.filter((s) => !s.ok).length;
  if (failed > 0) {
    console.log(`${failed} stage(s) failed or were skipped.`);
    process.exitCode = 1;
  }
}

await main();
