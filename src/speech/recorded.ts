// B6 Sample mode: RecordedProvider. Real Sarvam outputs captured once by `npm run record:samples` are replayed behind
// the SAME interfaces as the live providers (SttProvider, TranslateProvider, TtsProvider). Lookup is by content hash
// only: an exact key hits, anything else is a typed NEEDS_KEY miss. No fuzzy matching, no near hits, no network.
//   STT       key = sha256(audio bytes) + model + mode + language + whether keyterms were sent (the app calls Saaras
//               twice per mechanic clip, codemix and transcribe, so the audio hash alone would collide; DEC-112)
//   translate key = (provider, model, mode, source language, target language, normalised source text)
//   TTS       key = (provider, model, language, voice, text)
// Audio files (Bulbul output) live in samples/recorded-audio/ which is gitignored (licensing, docs/ASSETS.md); an
// entry's audio is "available" only if its file exists at runtime and GL_SAMPLE_AUDIO is not "off".
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import type { Provenance } from '../engine/provenance.ts';
import type { SttOptions, SttProvider, SttResult } from './stt.ts';
import type { LangCode, TranslateOptions, TranslateProvider } from './translate.ts';
import type { TtsProvider } from './tts.ts';
import type { Voice } from './voices.ts';

export const NEEDS_KEY_MESSAGES = {
  translate: 'Translating new text needs a Sarvam key. Use a recorded clip or add a key to run this live.',
  stt: 'Transcribing a new recording needs a Sarvam key. Use a recorded clip or add a key to run this live.',
  tts: 'Hindi voice from Sarvam plays in Live mode and in the demo video.',
} as const;

/** A recorded-library miss. Never a fallback: the caller shows the plain message and keeps everything else usable. */
export class NeedsKeyError extends Error {
  readonly code = 'NEEDS_KEY';
  readonly kind: keyof typeof NEEDS_KEY_MESSAGES;
  constructor(kind: keyof typeof NEEDS_KEY_MESSAGES) {
    super(NEEDS_KEY_MESSAGES[kind]);
    this.name = 'NeedsKeyError';
    this.kind = kind;
  }
}

/** NFC, whitespace runs collapsed to one space, trimmed. Case and punctuation are kept (Mayura sees them). */
export const normaliseText = (s: string): string => s.normalize('NFC').replace(/\s+/gu, ' ').trim();
const sha256 = (s: string | Uint8Array): string => createHash('sha256').update(s).digest('hex');
const canonical = (o: Record<string, string | boolean | null>): string => JSON.stringify(Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b))));

export const sttKey = (audioSha: string, o: { model: string; mode: string; language_code: string | null; keyterms: boolean }): string =>
  sha256(canonical({ kind: 'stt', audio_sha256: audioSha, model: o.model, mode: o.mode, language_code: o.language_code, keyterms: o.keyterms }));
export const translateKey = (o: { model: string; mode: string; source: string; target: string; text: string }): string =>
  sha256(canonical({ kind: 'translate', provider: 'sarvam', model: o.model, mode: o.mode, source: o.source, target: o.target, text: normaliseText(o.text) }));
export const ttsKey = (o: { model: string; language_code: string; speaker: string; text: string }): string =>
  sha256(canonical({ kind: 'tts', provider: 'sarvam', model: o.model, language_code: o.language_code, speaker: o.speaker, text: o.text }));
export const audioSha = (bytes: Uint8Array): string => sha256(bytes);

const Meta = { captured_at: z.string(), scenario_id: z.string().max(20), step_id: z.string().max(80) };
const Voice = z.enum(['maintainer', 'synthetic_mechanic', 'synthetic_customer']);
export const SttEntry = z.strictObject({
  hash: z.string(),
  audio_sha256: z.string().regex(/^[0-9a-f]{64}$/),
  model: z.string(),
  mode: z.string(),
  language_code: z.string().nullable(),
  keyterms: z.boolean(),
  keyterms_count: z.number().int().nonnegative(),
  transcript: z.string(),
  detected_language: z.string().nullable(),
  language_probability: z.number().nullable(),
  voice: Voice,
  /** B8 (A3): this transcript was selected from several recorded Saaras attempts on the same audio (stt_attempt), or
   * its audio was selected from several recorded synthetic speech generations of the scripted line (tts_generation). */
  take_kind: z.enum(['stt_attempt', 'tts_generation']).optional(),
  take_count: z.number().int().min(1).optional(),
  selected_of: z.number().int().min(1).optional(),
  selection: z.string().max(400).optional(),
  ...Meta,
});
export const TranslateEntry = z.strictObject({
  hash: z.string(),
  model: z.string(),
  mode: z.string(),
  source: z.string(),
  target: z.string(),
  speaker_gender: z.string(),
  input: z.string(),
  output: z.string(),
  purpose: z.string().max(40),
  /** B6b: best-of-N disclosure. The output is take `selected_of` of `take_count` recorded takes (samples/recorded/takes.json). */
  take_count: z.number().int().min(1).optional(),
  selected_of: z.number().int().min(1).optional(),
  selection: z.string().max(400).optional(),
  ...Meta,
});
export const TtsEntry = z.strictObject({
  hash: z.string(),
  model: z.string(),
  language_code: z.string(),
  speaker: z.string(),
  pace: z.number(),
  text: z.string(),
  /** File name inside samples/recorded-audio/ (gitignored). Stored exactly as Sarvam returned it. */
  audio_file: z.string().regex(/^[A-Za-z0-9_.-]+$/),
  audio_sha256: z.string().regex(/^[0-9a-f]{64}$/),
  bytes: z.number().int().positive(),
  chunks: z.number().int().positive(),
  ...Meta,
});
/** A mechanic or customer audio clip: the maintainer's own recording (committed) or a synthetic Bulbul one (not). */
export const ClipEntry = z.strictObject({
  clip_id: z.string().regex(/^[A-Za-z0-9_-]+$/),
  audio_sha256: z.string().regex(/^[0-9a-f]{64}$/),
  mime: z.string(),
  duration_ms: z.number().int().positive(),
  voice: Voice,
  /** samples/<name>.m4a (committed) or recorded-audio/<name>.wav (gitignored, synthetic). */
  file: z.string(),
  committed: z.boolean(),
  text: z.string().nullable(),
  /** B8 (A3): a synthetic clip selected from several recorded speech generations (samples/recorded/takes.json). */
  take_kind: z.literal('tts_generation').optional(),
  take_count: z.number().int().min(1).optional(),
  selected_of: z.number().int().min(1).optional(),
  selection: z.string().max(400).optional(),
  ...Meta,
});
export const ManifestSchema = z.strictObject({
  format: z.literal('greenlight-recorded/1'),
  note: z.string(),
  generated_at: z.string(),
  stt: z.array(SttEntry),
  translate: z.array(TranslateEntry),
  tts: z.array(TtsEntry),
  clips: z.array(ClipEntry),
  checks: z.array(z.record(z.string(), z.unknown())),
  runs: z.array(z.record(z.string(), z.unknown())),
});
export type Manifest = z.infer<typeof ManifestSchema>;
export type SttEntry = z.infer<typeof SttEntry>;
export type TranslateEntry = z.infer<typeof TranslateEntry>;
export type TtsEntry = z.infer<typeof TtsEntry>;
export type ClipEntry = z.infer<typeof ClipEntry>;

export const emptyManifest = (): Manifest => ({ format: 'greenlight-recorded/1', note: '', generated_at: '', stt: [], translate: [], tts: [], clips: [], checks: [], runs: [] });

export interface RecordedLibrary {
  readonly manifest: Manifest;
  readonly audioDir: string;
  readonly audioMode: 'auto' | 'off';
  stt(key: string): SttEntry | undefined;
  translation(key: string): TranslateEntry | undefined;
  tts(key: string): TtsEntry | undefined;
  clip(clipId: string): ClipEntry | undefined;
  /** Path to a clip's audio if it exists at runtime (committed maintainer clips always; synthetic only if present). */
  clipPath(clip: ClipEntry): string | null;
  /** Audio bytes of a TTS entry, or null when absent (gitignored files are not in a fresh clone) or audio is off. */
  ttsAudio(entry: TtsEntry): Uint8Array | null;
}

export function libraryFrom(manifest: Manifest, opts: { audioDir: string; samplesDir: string; audioMode?: 'auto' | 'off' }): RecordedLibrary {
  const stt = new Map(manifest.stt.map((e) => [e.hash, e]));
  const tr = new Map(manifest.translate.map((e) => [e.hash, e]));
  const tts = new Map(manifest.tts.map((e) => [e.hash, e]));
  const clips = new Map(manifest.clips.map((c) => [c.clip_id, c]));
  const audioMode = opts.audioMode ?? 'auto';
  // Files are read once and checked against the recorded hash (a missing or different file counts as absent).
  const audioCache = new Map<string, Uint8Array | null>();
  const resolveClip = (c: ClipEntry) => (c.file.startsWith('recorded-audio/') ? path.join(opts.audioDir, c.file.slice('recorded-audio/'.length)) : path.join(opts.samplesDir, c.file.replace(/^samples\//, '')));
  return {
    manifest,
    audioDir: opts.audioDir,
    audioMode,
    stt: (k) => stt.get(k),
    translation: (k) => tr.get(k),
    tts: (k) => tts.get(k),
    clip: (id) => clips.get(id),
    clipPath(c) {
      if (!c.committed && audioMode === 'off') return null;
      const p = resolveClip(c);
      if (!existsSync(p)) return null;
      return audioSha(readFileSync(p)) === c.audio_sha256 ? p : null;
    },
    ttsAudio(e) {
      if (audioMode === 'off') return null;
      if (audioCache.has(e.hash)) return audioCache.get(e.hash) ?? null;
      const p = path.join(opts.audioDir, e.audio_file);
      const bytes = existsSync(p) ? new Uint8Array(readFileSync(p)) : null;
      const ok = bytes && audioSha(bytes) === e.audio_sha256 ? bytes : null;
      audioCache.set(e.hash, ok);
      return ok;
    },
  };
}

export function loadLibrary(opts: { manifest: string; audioDir: string; samplesDir: string; audioMode?: 'auto' | 'off' }): RecordedLibrary {
  const manifest = existsSync(opts.manifest) ? ManifestSchema.parse(JSON.parse(readFileSync(opts.manifest, 'utf8'))) : emptyManifest();
  return libraryFrom(manifest, opts);
}

const base = (e: { model: string; captured_at: string; scenario_id: string; step_id: string }, stage: Provenance['stage'], mode: string | null, voice: Provenance['voice']): Provenance => ({
  stage,
  source: 'recorded',
  provider: 'sarvam',
  model: e.model,
  mode,
  captured_at: e.captured_at,
  scenario_id: e.scenario_id,
  step_id: e.step_id,
  match: null,
  voice,
});

export interface RecordedSttProvider extends SttProvider {
  readonly recorded: true;
  /** The same lookup without the bytes (a clip whose audio file is not in this checkout); keyed by its audio hash. */
  transcribeSha(sha: string, opts: SttOptions): Promise<SttResult>;
}

export function recordedStt(lib: RecordedLibrary): RecordedSttProvider {
  const find = (sha: string, opts: SttOptions): SttResult => {
    const e = lib.stt(sttKey(sha, { model: opts.model, mode: opts.mode, language_code: opts.language_code, keyterms: (opts.keyterms?.length ?? 0) > 0 }));
    if (!e) throw new NeedsKeyError('stt');
    // B8 (A3): a transcript chosen from several Saaras attempts on the same audio says so (provenance `takes`).
    const takes = e.take_kind === 'stt_attempt' && e.take_count && e.take_count > 1 ? { takes: e.take_count } : {};
    return { transcript: e.transcript, language_code: e.detected_language, language_probability: e.language_probability, provenance: { ...base(e, 'stt', e.mode, e.voice), ...takes } };
  };
  return {
    recorded: true,
    label: (o) => `recorded/sarvam/${o.model}`,
    transcribe: async (audio, _mime, opts) => find(audioSha(audio), opts),
    transcribeSha: async (sha, opts) => find(sha, opts),
  };
}

export interface RecordedTranslateProvider extends TranslateProvider {
  readonly recorded: true;
}

export function recordedTranslate(lib: RecordedLibrary): RecordedTranslateProvider {
  const entry = (text: string, source: LangCode, target: LangCode, opts: TranslateOptions) => lib.translation(translateKey({ model: opts.model, mode: opts.mode, source, target, text }));
  return {
    recorded: true,
    label: (o) => `recorded/sarvam/${o.model}`,
    async translate(text, source, target, opts) {
      const e = entry(text, source, target, opts);
      if (!e) throw new NeedsKeyError('translate');
      return e.output;
    },
    provenance(text, source, target, opts) {
      const e = entry(text, source, target, opts);
      return e ? { ...base(e, 'translation', e.mode, null), ...(e.take_count && e.take_count > 1 ? { takes: e.take_count } : {}) } : null;
    },
  };
}

export interface RecordedTtsProvider extends TtsProvider {
  readonly recorded: true;
}

export function recordedTts(lib: RecordedLibrary): RecordedTtsProvider {
  const entry = (text: string, voice: Voice) => lib.tts(ttsKey({ model: voice.model, language_code: voice.language_code, speaker: voice.speaker, text }));
  return {
    recorded: true,
    label: (v) => `recorded/sarvam/${v.model}`,
    async synthesize(text, voice) {
      const e = entry(text, voice);
      const audio = e ? lib.ttsAudio(e) : null;
      if (!audio) throw new NeedsKeyError('tts');
      return audio;
    },
    available: (text, voice) => {
      const e = entry(text, voice);
      return e !== undefined && lib.ttsAudio(e) !== null;
    },
  };
}
