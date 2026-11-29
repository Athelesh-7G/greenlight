// B6 Task 2: RecordedProvider. Exact hash hits only; a miss is a typed NEEDS_KEY; audio is optional (gitignored);
// nothing here ever touches the network.
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { audioSha, emptyManifest, libraryFrom, NEEDS_KEY_MESSAGES, NeedsKeyError, recordedStt, recordedTranslate, recordedTts, sttKey, translateKey, ttsKey, type Manifest } from './recorded.ts';

const META = { captured_at: '2026-11-29T06:00:00.000Z', scenario_id: 'S1', step_id: 'test' };
const OPTS = { model: 'mayura:v1', mode: 'code-mixed', speaker_gender: 'Male' } as const;
const VOICE = { model: 'bulbul:v4-flash', speaker: 'aparna_hi_customer', pace: 1, language_code: 'hi-IN' } as const;
const CLIP = new TextEncoder().encode('fake m4a bytes of a maintainer clip');
const WAV = new TextEncoder().encode('RIFF fake wav bytes from bulbul');
const TAMIL = 'horn work ஆகல. அதை அப்புறம் பார்த்துக்கலாம்.';

function manifest(): Manifest {
  const m = emptyManifest();
  m.translate.push({ hash: translateKey({ model: OPTS.model, mode: OPTS.mode, source: 'ta-IN', target: 'hi-IN', text: TAMIL }), model: OPTS.model, mode: OPTS.mode, source: 'ta-IN', target: 'hi-IN', speaker_gender: 'Male', input: TAMIL, output: 'हॉर्न काम नहीं कर रहा। बाद में देख लेंगे।', purpose: 'reason', ...META });
  m.stt.push({ hash: sttKey(audioSha(CLIP), { model: 'saaras:v4', mode: 'codemix', language_code: 'ta-IN', keyterms: false }), audio_sha256: audioSha(CLIP), model: 'saaras:v4', mode: 'codemix', language_code: 'ta-IN', keyterms: false, keyterms_count: 0, transcript: TAMIL, detected_language: 'ta-IN', language_probability: 0.9, voice: 'maintainer', ...META });
  m.tts.push({ hash: ttsKey({ model: VOICE.model, language_code: VOICE.language_code, speaker: VOICE.speaker, text: 'नमस्ते' }), model: VOICE.model, language_code: VOICE.language_code, speaker: VOICE.speaker, pace: 1, text: 'नमस्ते', audio_file: 'tts-1.wav', audio_sha256: createHash('sha256').update(WAV).digest('hex'), bytes: WAV.length, chunks: 1, ...META });
  m.tts.push({ hash: ttsKey({ model: VOICE.model, language_code: VOICE.language_code, speaker: VOICE.speaker, text: 'फ़ाइल नहीं' }), model: VOICE.model, language_code: VOICE.language_code, speaker: VOICE.speaker, pace: 1, text: 'फ़ाइल नहीं', audio_file: 'missing.wav', audio_sha256: '0'.repeat(64), bytes: 1, chunks: 1, ...META });
  return m;
}

let dir: string;
beforeAll(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'gl-rec-'));
  writeFileSync(path.join(dir, 'tts-1.wav'), WAV);
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('B6 RecordedProvider: exact hits, typed misses (never a near hit)', () => {
  it('translation: an exact hit returns the recorded output with provenance; whitespace/NFC differences still hit', async () => {
    const tr = recordedTranslate(libraryFrom(manifest(), { audioDir: dir, samplesDir: dir }));
    expect(await tr.translate(TAMIL, 'ta-IN', 'hi-IN', OPTS)).toBe('हॉर्न काम नहीं कर रहा। बाद में देख लेंगे।');
    expect(await tr.translate(`  ${TAMIL.replace(' ', '   ')}\n`, 'ta-IN', 'hi-IN', OPTS)).toContain('हॉर्न');
    expect(tr.provenance!(TAMIL, 'ta-IN', 'hi-IN', OPTS)).toEqual({ stage: 'translation', source: 'recorded', provider: 'sarvam', model: 'mayura:v1', mode: 'code-mixed', ...META, match: null, voice: null });
  });

  it('translation: one changed character, another target, another mode or a missing full stop is a NEEDS_KEY miss', async () => {
    const tr = recordedTranslate(libraryFrom(manifest(), { audioDir: dir, samplesDir: dir }));
    for (const [text, target, mode] of [
      [TAMIL.replace('horn', 'Horn'), 'hi-IN', 'code-mixed'],
      [TAMIL.slice(0, -1), 'hi-IN', 'code-mixed'],
      [TAMIL, 'en-IN', 'code-mixed'],
      [TAMIL, 'hi-IN', 'formal'],
    ] as const) {
      const err = await tr.translate(text, 'ta-IN', target, { ...OPTS, mode: mode as 'code-mixed' }).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(NeedsKeyError);
      expect((err as NeedsKeyError).message).toBe('Translating new text needs a Sarvam key. Use a recorded clip or add a key to run this live.');
      expect(tr.provenance!(text, 'ta-IN', target, { ...OPTS, mode: mode as 'code-mixed' })).toBeNull();
    }
  });

  it('STT: keyed by the audio bytes plus the request options; by hash works without the bytes', async () => {
    const stt = recordedStt(libraryFrom(manifest(), { audioDir: dir, samplesDir: dir }));
    const opts = { model: 'saaras:v4', mode: 'codemix', language_code: 'ta-IN' } as const;
    const r = await stt.transcribe(CLIP, 'audio/mp4', opts);
    expect(r).toMatchObject({ transcript: TAMIL, provenance: { stage: 'stt', source: 'recorded', model: 'saaras:v4', mode: 'codemix', voice: 'maintainer' } });
    expect((await stt.transcribeSha(audioSha(CLIP), opts)).transcript).toBe(TAMIL);
    // The judge's own recording (other bytes), another mode, or keyterms: misses.
    await expect(stt.transcribe(new TextEncoder().encode('my own voice'), 'audio/webm', opts)).rejects.toThrow(NEEDS_KEY_MESSAGES.stt);
    await expect(stt.transcribe(CLIP, 'audio/mp4', { ...opts, mode: 'transcribe' })).rejects.toBeInstanceOf(NeedsKeyError);
    await expect(stt.transcribe(CLIP, 'audio/mp4', { ...opts, keyterms: ['brake'] })).rejects.toBeInstanceOf(NeedsKeyError);
  });

  it('TTS: audio is available only if its gitignored file exists with the recorded hash; GL_SAMPLE_AUDIO=off hides it', async () => {
    const lib = libraryFrom(manifest(), { audioDir: dir, samplesDir: dir });
    const tts = recordedTts(lib);
    expect(tts.available!('नमस्ते', VOICE)).toBe(true);
    expect(Buffer.from(await tts.synthesize('नमस्ते', VOICE)).toString()).toBe('RIFF fake wav bytes from bulbul');
    expect(tts.available!('फ़ाइल नहीं', VOICE)).toBe(false); // listed, file absent (fresh clone)
    await expect(tts.synthesize('फ़ाइल नहीं', VOICE)).rejects.toBeInstanceOf(NeedsKeyError);
    expect(tts.available!('कुछ और', VOICE)).toBe(false); // not recorded at all
    expect(tts.available!('नमस्ते', { ...VOICE, speaker: 'shubh_hi_customer' })).toBe(false);
    const off = recordedTts(libraryFrom(manifest(), { audioDir: dir, samplesDir: dir, audioMode: 'off' }));
    expect(off.available!('नमस्ते', VOICE)).toBe(false);
    // A file that differs from what Sarvam returned (altered) counts as absent.
    const alteredDir = mkdtempSync(path.join(os.tmpdir(), 'gl-rec-alt-'));
    writeFileSync(path.join(alteredDir, 'tts-1.wav'), 'RIFF changed');
    expect(recordedTts(libraryFrom(manifest(), { audioDir: alteredDir, samplesDir: dir })).available!('नमस्ते', VOICE)).toBe(false);
    rmSync(alteredDir, { recursive: true, force: true });
  });

  it('never uses the network (fetch is blocked for every call)', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => {
      throw new Error('network blocked in Sample mode test');
    });
    const lib = libraryFrom(manifest(), { audioDir: dir, samplesDir: dir });
    await recordedTranslate(lib).translate(TAMIL, 'ta-IN', 'hi-IN', OPTS);
    await recordedTranslate(lib).translate('new text', 'ta-IN', 'hi-IN', OPTS).catch(() => null);
    await recordedStt(lib).transcribe(CLIP, 'audio/mp4', { model: 'saaras:v4', mode: 'codemix', language_code: 'ta-IN' });
    await recordedTts(lib).synthesize('नमस्ते', VOICE);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});
