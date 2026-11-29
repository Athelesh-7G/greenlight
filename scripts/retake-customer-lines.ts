// B8 (amendment A3): recorded customer lines and their takes, with precise provenance.
// The customer Hindi lines are SYNTHETIC speech (Sarvam Bulbul), never a real customer recording. For each line this
// compares the recorded Saaras transcript with the scripted line by an objective rule; where they differ materially
// it re-runs Saaras on the SAME synthetic audio (stt_attempt; the recorded transcript is attempt 1), up to 6 attempts
// in total, with exactly the app's customer STT request (saaras:v4, transcribe, language auto-detect, the customer
// keyterms). Nothing is edited by hand. The selected attempt, the attempt count, the rule and the timestamps go to
// samples/recorded/takes.json (customer_lines) and to the manifest's STT entry (take_kind, take_count, selected_of,
// selection). Audio stays gitignored and unaltered.
//   node --env-file=.env scripts/retake-customer-lines.ts [--max 6] [--dry]
// Then: npm run record:samples -- --scenario S1 (and GATE) to record the downstream translations of a new transcript.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { loadRateCardFile } from '../src/ledger/rate-card-file.ts';
import { rupeesToWords } from '../src/render/numbers.ts';
import { audioSha, ManifestSchema, sttKey, type Manifest } from '../src/speech/recorded.ts';
import { sarvamStt, type SttOptions } from '../src/speech/stt.ts';
import { sarvamTts } from '../src/speech/tts.ts';
import { parseVoices } from '../src/speech/voices.ts';
import { numbersIn } from '../src/understand/numbers.ts';

const args = process.argv.slice(2);
const MAX = args.includes('--max') ? Number(args[args.indexOf('--max') + 1]) : 6;
const DRY = args.includes('--dry');
const KEY = (process.env['SARVAM_API_KEY'] ?? '').trim();
if (!KEY && !DRY && !args.includes('--rebuild')) throw new Error('needs SARVAM_API_KEY (node --env-file=.env ...); use --dry to only compare');

const MANIFEST = path.resolve('samples/recorded/manifest.json');
const TAKES = path.resolve('samples/recorded/takes.json');
const AUDIO = path.resolve('samples/recorded-audio');
const m: Manifest = ManifestSchema.parse(JSON.parse(readFileSync(MANIFEST, 'utf8')));
const card = loadRateCardFile(path.resolve('config/rate-card.json'));
const speech = JSON.parse(readFileSync('config/speech.json', 'utf8')) as { customer_stt: { model: string; mode: string; language_code: string; keyterms: boolean } };

// Exactly the app's customer keyterms (server/speech.ts keyterms('customer')).
const keyterms = [...new Set(card.items.flatMap((i) => [i.labels.hi, ...(i.aliases_hi ?? [])]).filter((f) => f.length <= 64))].slice(0, 50);
const opts: SttOptions = { model: speech.customer_stt.model as SttOptions['model'], mode: speech.customer_stt.mode as SttOptions['mode'], language_code: speech.customer_stt.language_code === 'auto' ? null : speech.customer_stt.language_code, ...(speech.customer_stt.keyterms ? { keyterms } : {}) };

// ---------------- the objective rule ----------------
// Normalise: NFC, no punctuation or ₹, whitespace collapsed. Words compared with number words and the rupee word set
// aside; numbers compared by value (digits and Hindi number words are the same number). "Faithful" = same words and
// same numbers. Ranking: faithful first, then the smallest word edit distance, then the earliest attempt.
const NUMBER_WORDS = new Set<string>(['रुपये', 'रुपए', 'रुपया', 'एक', 'दो', 'तीन', 'चार', 'पाँच', 'पांच', 'छह', 'सात', 'आठ', 'नौ', 'दस']);
for (let n = 1; n <= 5000; n += 1) for (const w of rupeesToWords(n, 'hi').split(/\s+/)) NUMBER_WORDS.add(w.replace(/[,.।]/g, ''));
const SMALL: Record<string, number> = { एक: 1, दो: 2, तीन: 3, चार: 4, पाँच: 5, पांच: 5, छह: 6, सात: 7, आठ: 8, नौ: 9, दस: 10 };
const norm = (s: string) => s.normalize('NFC').replace(/[₹?।.,!"'“”‘’:;]/g, ' ').replace(/\s+/g, ' ').trim();
const words = (s: string) => norm(s).split(' ').filter((w) => w && !/^\d+$/.test(w) && !NUMBER_WORDS.has(w));
const nums = (s: string) => {
  const set = new Set(numbersIn(s));
  // A lone small number word (एक महीना) that the amount reader leaves alone counts as its value.
  if (set.size === 0) for (const w of norm(s).split(' ')) if (SMALL[w] !== undefined) set.add(SMALL[w]!);
  return [...set].sort((a, b) => a - b).join(',');
};
function editDistance(a: readonly string[], b: readonly string[]): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j += 1) d[0]![j] = j;
  for (let i = 1; i <= a.length; i += 1) for (let j = 1; j <= b.length; j += 1) d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length]![b.length]!;
}
export const RULE = 'stt_attempt selection: normalise (NFC, punctuation and ₹ removed); words compared with number words set aside, numbers compared by value; keep the first attempt whose words and numbers both match the scripted line; if none, the smallest word edit distance (earliest on a tie)';
function judge(scripted: string, heard: string) {
  const w = editDistance(words(scripted), words(heard));
  const numbersMatch = nums(scripted) === nums(heard);
  return { faithful: w === 0 && numbersMatch, word_distance: w, numbers_match: numbersMatch };
}

interface Attempt {
  readonly n: number;
  readonly transcript: string;
  readonly captured_at: string;
  readonly faithful: boolean;
  readonly word_distance: number;
  readonly numbers_match: boolean;
  readonly source: 'recorded library (B6)' | 'B8 retake';
}
/** The selection text for a speech-generation set (also used by --rebuild, so stored provenance is reproducible). */
export function generationSelection(scripted: string, gens: ReadonlyArray<{ n: number; faithful: boolean; word_distance: number; transcript: string }>, selected: number, attemptsOnFirst: number): string {
  const g = gens.find((x) => x.n === selected)!;
  const first = gens[0]!;
  const heardAs = first.transcript.split(' ').find((w, i) => w !== scripted.split(' ')[i]) ?? '?';
  return g.faithful
    ? `speech generation ${g.n} of ${gens.length}: its transcript matches the scripted line (words and numbers); generation 1 was heard as "${heardAs}" in ${attemptsOnFirst} of ${attemptsOnFirst} Saaras attempts`
    : `speech generation ${g.n} of ${gens.length}: closest (word distance ${g.word_distance}); still imperfect after ${gens.length} generations, disclosed`;
}

const takesFile = existsSync(TAKES) ? (JSON.parse(readFileSync(TAKES, 'utf8')) as Record<string, unknown>) : {};
const lineTakes = (takesFile['customer_lines'] as Record<string, unknown> | undefined) ?? {};

// B9 0.1: --rebuild re-derives every stored selection field from takes.json (no provider calls), so the committed
// provenance is exactly what this script produces.
if (args.includes('--rebuild')) {
  for (const [clipId, raw] of Object.entries(lineTakes)) {
    const t = raw as { kind: string; scripted: string; generations?: Array<{ n: number; faithful: boolean; word_distance: number; transcript: string; audio_sha256: string; duration_ms: number; captured_at: string }>; stt_attempts_on_previous_audio?: { attempts: unknown[] }; selected: number; selection: string };
    if (t.kind !== 'tts_generation' || !t.generations) continue;
    const pick = t.generations.reduce((b, a) => (a.faithful && !b.faithful ? a : a.faithful === b.faithful && a.word_distance < b.word_distance ? a : b), t.generations[0]!);
    const selection = generationSelection(t.scripted, t.generations, pick.n, t.stt_attempts_on_previous_audio?.attempts.length ?? 1);
    t.selected = pick.n;
    t.selection = selection;
    const ci = m.clips.findIndex((c) => c.clip_id === clipId);
    m.clips[ci] = { ...m.clips[ci]!, audio_sha256: pick.audio_sha256, take_kind: 'tts_generation', take_count: t.generations.length, selected_of: pick.n, selection };
    const si = m.stt.findIndex((e) => e.audio_sha256 === pick.audio_sha256);
    m.stt[si] = { ...m.stt[si]!, take_kind: 'tts_generation', take_count: t.generations.length, selected_of: pick.n, selection };
  }
  writeFileSync(MANIFEST, `${JSON.stringify(ManifestSchema.parse(m), null, 1)}\n`);
  writeFileSync(TAKES, `${JSON.stringify({ ...takesFile, customer_lines: lineTakes }, null, 1)}\n`);
  console.log('rebuilt customer-line selection fields from takes.json (no provider calls)');
  process.exit(0);
}

const stt = KEY ? sarvamStt(KEY) : null;
let calls = 0;
let ttsChars = 0;
let audioMs = 0;
const report: Array<Record<string, unknown>> = [];
for (const clip of m.clips.filter((c) => c.voice === 'synthetic_customer')) {
  const key = sttKey(clip.audio_sha256, { model: opts.model, mode: opts.mode, language_code: opts.language_code, keyterms: !!opts.keyterms });
  const entry = m.stt.find((e) => e.hash === key);
  if (!entry || !clip.text) {
    report.push({ clip: clip.clip_id, status: 'no recorded transcript with the app options' });
    continue;
  }
  const first = judge(clip.text, entry.transcript);
  const row: Record<string, unknown> = { clip: clip.clip_id, scripted: clip.text, recorded: entry.transcript, ...first };
  if (first.faithful) {
    row['status'] = 'faithful (no retake needed)';
    report.push(row);
    continue;
  }
  const prior = lineTakes[clip.clip_id] as { attempts?: Attempt[] } | undefined;
  const attempts: Attempt[] = prior?.attempts?.length ? [...prior.attempts] : [{ n: 1, transcript: entry.transcript, captured_at: entry.captured_at, ...first, source: 'recorded library (B6)' }];
  const file = path.join(AUDIO, clip.file.replace(/^recorded-audio\//, ''));
  if (!DRY) {
    if (!existsSync(file)) throw new Error(`${clip.clip_id}: its synthetic audio is not in this checkout (${clip.file}); retakes need the same audio`);
    const bytes = readFileSync(file);
    if (audioSha(bytes) !== clip.audio_sha256) throw new Error(`${clip.clip_id}: audio hash mismatch; refusing to mix audio files`);
    while (attempts.length < MAX && !attempts.some((a) => a.faithful)) {
      calls += 1;
      audioMs += clip.duration_ms;
      const r = await stt!.transcribe(new Uint8Array(bytes), clip.mime, opts);
      const j = judge(clip.text, r.transcript);
      attempts.push({ n: attempts.length + 1, transcript: r.transcript.trim(), captured_at: new Date().toISOString(), ...j, source: 'B8 retake' });
      console.log(`  ${clip.clip_id} attempt ${attempts.length}: ${j.faithful ? 'faithful' : `distance ${j.word_distance}${j.numbers_match ? '' : ', numbers differ'}`} | ${r.transcript.trim()}`);
    }
  }
  const pick = <T extends { faithful: boolean; word_distance: number }>(xs: T[]) => xs.reduce((b, a) => (a.faithful && !b.faithful ? a : a.faithful === b.faithful && a.word_distance < b.word_distance ? a : b), xs[0]!);
  const best = pick(attempts);
  // (a) Saaras gives the same reading of this audio every time: try new synthetic speech generations of the scripted
  // line (Bulbul, the same voice and settings as the library), each transcribed once with the app's request.
  if (!DRY && !best.faithful && args.includes('--tts')) {
    const voice = parseVoices(JSON.parse(readFileSync('config/voices.json', 'utf8')))['hi']!;
    const tts = sarvamTts(KEY);
    const gens: Array<{ n: number; audio_sha256: string; file: string; bytes?: number; duration_ms: number; transcript: string; captured_at: string; faithful: boolean; word_distance: number; numbers_match: boolean; stt_attempts?: number }> = [];
    // Generation 1 is the library's existing synthetic clip, with its (repeated) transcription result.
    gens.push({ n: 1, audio_sha256: clip.audio_sha256, file: `${clip.file} (replaced locally if another generation is selected)`, duration_ms: clip.duration_ms, transcript: best.transcript, captured_at: clip.captured_at, faithful: best.faithful, word_distance: best.word_distance, numbers_match: best.numbers_match, stt_attempts: attempts.length });
    while (gens.length < MAX && !gens.some((x) => x.faithful)) {
      const audio = Buffer.from(await tts.synthesize(clip.text, voice));
      ttsChars += clip.text.length;
      const sha = audioSha(audio);
      const name = `clip-${clip.clip_id}-gen${gens.length + 1}.wav`;
      writeFileSync(path.join(AUDIO, name), audio); // exactly as returned; gitignored
      const ms = Math.max(1, Math.round(((audio.length - 44) / audio.readUInt32LE(28)) * 1000));
      calls += 1;
      audioMs += ms;
      const r = await stt!.transcribe(new Uint8Array(audio), 'audio/wav', opts);
      const j = judge(clip.text, r.transcript);
      gens.push({ n: gens.length + 1, audio_sha256: sha, file: `recorded-audio/${name}`, bytes: audio.length, duration_ms: ms, transcript: r.transcript.trim(), captured_at: new Date().toISOString(), ...j });
      console.log(`  ${clip.clip_id} speech generation ${gens.length}: ${j.faithful ? 'faithful' : `distance ${j.word_distance}`} | ${r.transcript.trim()}`);
    }
    const g = pick(gens);
    const genSelection = generationSelection(clip.text, gens, g.n, attempts.length);
    lineTakes[clip.clip_id] = { kind: 'tts_generation', scripted: clip.text, voice: 'synthetic_customer (Sarvam Bulbul)', tts: { model: voice.model, speaker: voice.speaker, language_code: voice.language_code }, request: { model: opts.model, mode: opts.mode, language_code: opts.language_code, keyterms: opts.keyterms?.length ?? 0 }, rule: RULE.replace('stt_attempt selection', 'tts_generation selection (each generation transcribed once)'), stt_attempts_on_previous_audio: { audio_sha256: clip.audio_sha256, attempts, note: 'Saaras returned the same reading on every attempt for this audio, so new speech generations were made (A3 a).' }, generations: gens, selected: g.n, selection: genSelection };
    // The selected generation becomes the clip (its file name stays the library's), the others stay local only.
    const fileName = clip.file.replace(/^recorded-audio\//, '');
    writeFileSync(path.join(AUDIO, fileName), readFileSync(path.join(AUDIO, g.file.replace(/^recorded-audio\//, ''))));
    const ci = m.clips.findIndex((c) => c.clip_id === clip.clip_id);
    m.clips[ci] = { ...clip, audio_sha256: g.audio_sha256, duration_ms: g.duration_ms, captured_at: g.captured_at, take_kind: 'tts_generation', take_count: gens.length, selected_of: g.n, selection: genSelection };
    const newKey = sttKey(g.audio_sha256, { model: opts.model, mode: opts.mode, language_code: opts.language_code, keyterms: !!opts.keyterms });
    m.stt = m.stt.filter((e) => e.hash !== key);
    m.stt.push({ ...entry, hash: newKey, audio_sha256: g.audio_sha256, transcript: g.transcript, detected_language: entry.detected_language, captured_at: g.captured_at, take_kind: 'tts_generation', take_count: gens.length, selected_of: g.n, selection: genSelection });
    m.stt.sort((a, b) => a.hash.localeCompare(b.hash));
    report.push({ ...row, status: g.faithful ? 'new speech generation selected: faithful' : 'new speech generations: still imperfect (disclosed)', stt_attempts: attempts.length, generations: gens.length, selected: g.n, transcript: g.transcript });
    continue;
  }
  const selection = best.faithful ? `attempt ${best.n} of ${attempts.length}: matches the scripted line (words and numbers)` : `attempt ${best.n} of ${attempts.length}: closest to the scripted line (word distance ${best.word_distance}); still imperfect after ${attempts.length} attempts, disclosed`;
  lineTakes[clip.clip_id] = { kind: 'stt_attempt', scripted: clip.text, audio_sha256: clip.audio_sha256, voice: 'synthetic_customer (Sarvam Bulbul)', request: { model: opts.model, mode: opts.mode, language_code: opts.language_code, keyterms: opts.keyterms?.length ?? 0 }, rule: RULE, attempts, selected: best.n, selection };
  if (!DRY && attempts.length > 1) {
    const i = m.stt.findIndex((e) => e.hash === key);
    m.stt[i] = { ...entry, transcript: best.transcript, captured_at: best.captured_at, take_kind: 'stt_attempt', take_count: attempts.length, selected_of: best.n, selection };
  }
  report.push({ ...row, status: best.faithful ? 'retaken: faithful attempt selected' : 'retaken: still imperfect (disclosed)', attempts: attempts.length, selected: best.n, transcript: best.transcript });
}

if (!DRY) {
  writeFileSync(MANIFEST, `${JSON.stringify(ManifestSchema.parse(m), null, 1)}\n`);
  writeFileSync(TAKES, `${JSON.stringify({ ...takesFile, customer_lines: lineTakes }, null, 1)}\n`);
}
const est = Math.ceil((audioMs / 60_000) * 49) + Math.ceil(ttsChars / 10) * 2;
writeFileSync('results/b8-customer-lines.json', `${JSON.stringify({ at: new Date().toISOString(), dry: DRY, rule: RULE, request: { ...opts, keyterms: opts.keyterms?.length ?? 0 }, real_stt_calls: calls, tts_chars: ttsChars, est_paise: est, lines: report }, null, 2)}\n`);
for (const r of report) console.log(`${String(r['clip']).padEnd(14)} ${r['status']}${r['word_distance'] !== undefined ? ` (recorded: distance ${r['word_distance']}, numbers ${r['numbers_match'] ? 'match' : 'differ'})` : ''}`);
console.log(`real Saaras calls: ${calls} (~${est} paise estimated); results/b8-customer-lines.json`);
