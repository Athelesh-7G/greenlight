// Spoken read-back audio. Memory only (LRU of 50 entries keyed by sha256(text + voice)); never written to disk.
// Every provider call reserves spend first and is rate limited per case (10 provider calls per minute;
// cache hits, such as iOS range requests, are free). Failures never block the text flow.
import { createHash } from 'node:crypto';
import { ProviderError } from '../src/speech/http.ts';
import { NeedsKeyError } from '../src/speech/recorded.ts';
import type { TtsProvider } from '../src/speech/tts.ts';
import type { Voice, Voices } from '../src/speech/voices.ts';
import { RateLimiter } from './security.ts';
import type { SpendGuard } from './spend.ts';
import type { CustomerLanguage, SpeechStatus } from './view-types.ts';

export const AUDIO_CACHE_SIZE = 50;
export const TTS_CALLS_PER_MINUTE = 10;

export type AudioResult =
  | { readonly ok: true; readonly audio: Uint8Array; readonly cached: boolean }
  | { readonly ok: false; readonly status: number; readonly code: string; readonly message: string; readonly providerFault: boolean };

interface Entry {
  readonly audio: Uint8Array;
  readonly cases: Set<string>;
}

export class ReadbackAudio {
  private readonly provider: TtsProvider | null;
  private readonly voices: Voices;
  private readonly spend: SpendGuard;
  private readonly limiter: RateLimiter;
  private readonly cache = new Map<string, Entry>();
  /** DEC-371: Telugu voice follows the Telugu review gate (DEC-367), read at call time; absent = no Telugu voice. */
  private readonly teluguVoice: () => boolean;

  constructor(opts: { provider: TtsProvider | null; voices: Voices; spend: SpendGuard; now: () => number; teluguVoice?: () => boolean }) {
    this.provider = opts.provider;
    this.teluguVoice = opts.teluguVoice ?? (() => false);
    this.voices = opts.voices;
    this.spend = opts.spend;
    this.limiter = new RateLimiter(TTS_CALLS_PER_MINUTE, 60_000, opts.now);
  }

  voiceFor(lang: CustomerLanguage): Voice | undefined {
    // DEC-371 (stage 2, supersedes DEC-364): a Telugu voice only while the Telugu review gate is open; otherwise a
    // Telugu case reports 'no_voice' (read and confirm by tap) and no Telugu TTS call is made.
    if (lang === 'te') return this.teluguVoice() ? this.voices.te : undefined;
    return this.voices[lang];
  }

  /** B6: recorded (Sample mode) audio is replayed from files; it is never metered and never falls back to a call. */
  get recorded(): boolean {
    return this.provider !== null && 'recorded' in this.provider;
  }

  status(lang: CustomerLanguage): SpeechStatus {
    if (!this.provider) return 'key_not_set';
    if (!this.voiceFor(lang)) return 'no_voice';
    if (!this.recorded && this.spend.totals().paused) return 'paused';
    return 'available';
  }

  /** Whether this exact text can be spoken here: live when available; recorded only if its audio file exists. */
  has(lang: CustomerLanguage, text: string): boolean {
    const voice = this.voiceFor(lang);
    if (!voice || this.status(lang) !== 'available') return false;
    return this.provider?.available ? this.provider.available(text, voice) : true;
  }

  private key(text: string, voice: Voice): string {
    return createHash('sha256').update(`${text}\u0000${JSON.stringify(voice)}`, 'utf8').digest('hex');
  }

  async get(caseId: string, lang: CustomerLanguage, text: string): Promise<AudioResult> {
    const voice = this.voiceFor(lang);
    if (!this.provider) return { ok: false, status: 503, code: 'KEY_NOT_SET', message: 'Speech provider key not set', providerFault: false };
    if (!voice) return { ok: false, status: 503, code: 'NO_VOICE', message: 'No voice configured for this language', providerFault: false };

    const key = this.key(text, voice);
    const hit = this.cache.get(key);
    if (hit) {
      this.cache.delete(key);
      this.cache.set(key, hit); // most recently used
      hit.cases.add(caseId);
      return { ok: true, audio: hit.audio, cached: true };
    }
    if (this.recorded) {
      try {
        return { ok: true, audio: await this.provider.synthesize(text, voice), cached: false };
      } catch (e) {
        if (e instanceof NeedsKeyError) return { ok: false, status: 404, code: 'NEEDS_KEY', message: e.message, providerFault: false };
        return { ok: false, status: 503, code: 'PROVIDER_ERROR', message: 'Audio unavailable', providerFault: false };
      }
    }
    if (!this.limiter.hit(caseId)) return { ok: false, status: 429, code: 'RATE_LIMITED', message: 'Too many audio requests; try again in a minute', providerFault: false };
    const reservation = await this.spend.reserve({ chars: text.length });
    if (!reservation) return { ok: false, status: 503, code: 'PROVIDER_CAP', message: 'Live speech is paused on this server', providerFault: false };
    try {
      const audio = await this.provider.synthesize(text, voice);
      await this.spend.commit(reservation, this.provider.label(voice));
      this.cache.set(key, { audio, cases: new Set([caseId]) });
      while (this.cache.size > AUDIO_CACHE_SIZE) {
        const oldest = this.cache.keys().next().value;
        if (oldest === undefined) break;
        this.cache.delete(oldest);
      }
      return { ok: true, audio, cached: false };
    } catch (e) {
      this.spend.release(reservation);
      const kind = e instanceof ProviderError ? e.kind : 'error';
      return { ok: false, status: 503, code: 'PROVIDER_ERROR', message: `Audio unavailable (${kind})`, providerFault: true };
    }
  }

  cachedFor(caseId: string): number {
    let n = 0;
    for (const e of this.cache.values()) if (e.cases.has(caseId)) n += 1;
    return n;
  }

  /** Case deletion: drop every cached clip that was produced for or served to this case. */
  dropCase(caseId: string): void {
    for (const [k, e] of this.cache) if (e.cases.has(caseId)) this.cache.delete(k);
  }

  clearCache(): void {
    this.cache.clear();
  }
}
