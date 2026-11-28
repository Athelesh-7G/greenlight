// Speech service (B3): STT and translation with the spend guard, a per-case provider-call limit, the
// translation guards (DEC-56) and in-memory transcript drafts. Audio is never written to disk or logged (GL-13).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import type { RateCard } from '../src/engine/rate-card.ts';
import { ProviderError } from '../src/speech/http.ts';
import type { SttProvider } from '../src/speech/stt.ts';
import type { LangCode, TranslateProvider } from '../src/speech/translate.ts';
import { guardNumbers, normaliseItemNames, stripVocative } from '../src/understand/translation.ts';
import { RateLimiter } from './security.ts';
import type { SpendGuard } from './spend.ts';

/** language_code "auto" omits it so Saaras detects the language (needed for GL-12). */
const SttConfig = z.strictObject({ model: z.literal('saaras:v4'), mode: z.enum(['transcribe', 'codemix']), language_code: z.string(), keyterms: z.boolean() });
const SpeechConfigSchema = z.strictObject({
  note: z.string(),
  mechanic_stt: SttConfig,
  translation_stt: SttConfig,
  customer_stt: SttConfig,
  translate: z.strictObject({ model: z.literal('mayura:v1'), mode: z.literal('code-mixed'), speaker_gender: z.enum(['Male', 'Female']) }),
  translation_source: z.enum(['codemix', 'transcribe']),
  max_record_ms: z.number().int().positive(),
  max_upload_bytes: z.number().int().positive(),
});
export type SpeechConfig = z.infer<typeof SpeechConfigSchema>;

export function loadSpeechConfig(file = path.resolve('config/speech.json')): SpeechConfig {
  return SpeechConfigSchema.parse(JSON.parse(readFileSync(file, 'utf8')));
}

export type Lang2 = 'hi' | 'ta' | 'en';
const CODE: Record<Lang2, LangCode> = { hi: 'hi-IN', ta: 'ta-IN', en: 'en-IN' };

export type SpeechError = { readonly ok: false; readonly status: number; readonly code: string; readonly message: string; readonly providerFault: boolean };

export interface Draft {
  readonly case_id: string;
  readonly role: 'mechanic' | 'customer';
  readonly transcript: string;
  /** The parallel transcribe-mode transcript, when translation_source is "transcribe" (DEC-57). */
  readonly translation_source_text: string | null;
  readonly stt: { readonly model: string; readonly mode: string; readonly latency_ms: number; readonly detected_language: string | null };
  readonly at: number;
}

export interface TranslationOutcome {
  readonly status: 'ok' | 'rejected' | 'failed';
  readonly text: string | null;
  readonly sent_text: string;
  readonly detail: string | null;
  readonly latency_ms: number;
  readonly model: string;
  readonly mode: string;
  readonly providerFault: boolean;
}

const LETTERS = /[\p{L}]/gu;
/** GL-12: a transcript mostly in a script outside the supported pair is "not this language". */
export function scriptMismatch(text: string, allowed: readonly ('Latin' | 'Devanagari' | 'Tamil')[]): boolean {
  const letters = text.match(LETTERS) ?? [];
  if (letters.length < 3) return false;
  const ok = letters.filter((ch) => allowed.some((s) => new RegExp(`\\p{Script=${s}}`, 'u').test(ch))).length;
  return ok / letters.length < 0.7;
}

const SCRIPTS: Record<Lang2, ('Latin' | 'Devanagari' | 'Tamil')[]> = { hi: ['Devanagari', 'Latin'], ta: ['Tamil', 'Latin'], en: ['Latin', 'Devanagari'] };

export class SpeechService {
  readonly config: SpeechConfig;
  private readonly stt: SttProvider | null;
  private readonly tr: TranslateProvider | null;
  private readonly spend: SpendGuard;
  private readonly card: RateCard;
  private readonly limiter: RateLimiter;
  private readonly now: () => number;
  private readonly drafts = new Map<string, Draft>();
  private readonly previews = new Map<string, { case_id: string; text: string; target: Lang2; translated: string; back: string | null; at: number }>();

  constructor(opts: { stt: SttProvider | null; translate: TranslateProvider | null; spend: SpendGuard; config: SpeechConfig; rateCard: RateCard; now: () => number }) {
    this.stt = opts.stt;
    this.tr = opts.translate;
    this.spend = opts.spend;
    this.config = opts.config;
    this.card = opts.rateCard;
    this.now = opts.now;
    this.limiter = new RateLimiter(40, 60_000, opts.now);
  }

  get sttAvailable(): boolean {
    return this.stt !== null;
  }

  /** Mechanic keyterms: English, Tamil and Tanglish forms of every rate-card item (DEC-55), max 50 x 64 chars. */
  keyterms(role: 'mechanic' | 'customer'): string[] {
    const forms = role === 'mechanic' ? this.card.items.flatMap((i) => [i.labels.ta, ...i.aliases]) : this.card.items.flatMap((i) => [i.labels.hi, ...(i.aliases_hi ?? [])]);
    return [...new Set(forms.filter((f) => f.length <= 64))].slice(0, 50);
  }

  private draftKey(caseId: string, commandId: string): string {
    return `${caseId}:${commandId}`;
  }

  draft(caseId: string, commandId: string): Draft | undefined {
    const d = this.drafts.get(this.draftKey(caseId, commandId));
    if (d && this.now() - d.at > 3_600_000) {
      this.drafts.delete(this.draftKey(caseId, commandId));
      return undefined;
    }
    return d;
  }

  dropCase(caseId: string): void {
    for (const k of [...this.drafts.keys()]) if (k.startsWith(`${caseId}:`)) this.drafts.delete(k);
    for (const [k, p] of this.previews) if (p.case_id === caseId) this.previews.delete(k);
  }

  /**
   * FR-M10 back-translation preview for an answer: translate his corrected Tamil, then translate that result back
   * to Tamil so he can check the meaning before anything is sent. Kept in memory so Send uses exactly this text.
   */
  async previewAnswer(caseId: string, text: string, target: Lang2): Promise<{ ok: true; preview_id: string; translated: string; back: string | null } | { ok: false; outcome: TranslationOutcome }> {
    const fwd = await this.translate(caseId, text, 'ta', target);
    if (fwd.status !== 'ok' || !fwd.text) return { ok: false, outcome: fwd };
    const back = target === 'ta' ? { status: 'ok' as const, text: fwd.text } : await this.translate(caseId, fwd.text, target, 'ta');
    const id = `p${Math.random().toString(36).slice(2, 12)}${this.now().toString(36)}`;
    this.previews.set(id, { case_id: caseId, text: text.trim(), target, translated: fwd.text, back: back.status === 'ok' ? back.text : null, at: this.now() });
    if (this.previews.size > 500) this.previews.delete(this.previews.keys().next().value!);
    return { ok: true, preview_id: id, translated: fwd.text, back: back.status === 'ok' ? back.text : null };
  }

  /** The previewed translation, only if it belongs to this case and to exactly this Tamil text. */
  previewFor(caseId: string, previewId: string, text: string): string | null {
    const p = this.previews.get(previewId);
    if (!p || p.case_id !== caseId || p.text !== text.trim() || this.now() - p.at > 3_600_000) return null;
    return p.translated;
  }

  private fail(status: number, code: string, message: string, providerFault = false): SpeechError {
    return { ok: false, status, code, message, providerFault };
  }

  private mapError(e: unknown): SpeechError {
    if (e instanceof ProviderError) {
      if (e.kind === 'balance_exhausted') return this.fail(503, 'PROVIDER_BALANCE', 'Speech service balance used up', true);
      if (e.kind === 'auth') return this.fail(503, 'PROVIDER_AUTH', 'Speech service key problem', true);
      return this.fail(503, 'PROVIDER_ERROR', `Speech service problem (${e.kind})`, true);
    }
    return this.fail(503, 'PROVIDER_ERROR', 'Speech service problem', true);
  }

  /**
   * Transcribes one recorded turn (memory only) and keeps the result as a draft under its command id, so a repeated
   * upload with the same command id returns the same transcript without a second paid call.
   */
  async transcribe(caseId: string, commandId: string, role: 'mechanic' | 'customer', lang: Lang2, audio: Uint8Array, mime: string, durationMs: number): Promise<({ ok: true } & Draft) | SpeechError> {
    const existing = this.draft(caseId, commandId);
    if (existing) return { ok: true, ...existing };
    if (!this.stt) return this.fail(503, 'KEY_NOT_SET', 'Speech provider key not set');
    if (audio.length === 0) return this.fail(400, 'EMPTY_AUDIO', 'No audio was received');
    if (audio.length > this.config.max_upload_bytes) return this.fail(413, 'AUDIO_TOO_LARGE', 'The recording is too large');
    if (!Number.isFinite(durationMs) || durationMs <= 0 || durationMs > this.config.max_record_ms + 2000) return this.fail(400, 'BAD_DURATION', 'Recordings can be up to 25 seconds');
    const cfg = role === 'mechanic' ? this.config.mechanic_stt : this.config.customer_stt;
    const languageCode = cfg.language_code === 'auto' ? null : role === 'mechanic' ? cfg.language_code : CODE[lang];
    const parallel = role === 'mechanic' && this.config.translation_source === 'transcribe';
    const calls = parallel ? 2 : 1;
    if (!this.limiter.hit(caseId) || (parallel && !this.limiter.hit(caseId))) return this.fail(429, 'RATE_LIMITED', 'Too many requests; try again in a minute');
    const reservations = [];
    for (let i = 0; i < calls; i += 1) {
      const r = await this.spend.reserve({ ms: durationMs });
      if (!r) {
        for (const x of reservations) this.spend.release(x);
        return this.fail(503, 'PROVIDER_CAP', 'Live speech paused');
      }
      reservations.push(r);
    }
    const t0 = this.now();
    const opts = { model: cfg.model, mode: cfg.mode, language_code: languageCode, ...(cfg.keyterms ? { keyterms: this.keyterms(role) } : {}) } as const;
    const t = this.config.translation_stt;
    const altOpts = { model: t.model, mode: t.mode, language_code: t.language_code === 'auto' ? null : t.language_code, ...(t.keyterms ? { keyterms: this.keyterms('mechanic') } : {}) } as const;
    try {
      const [main, alt] = await Promise.all([this.stt.transcribe(audio, mime, opts), parallel ? this.stt.transcribe(audio, mime, altOpts) : Promise.resolve(null)]);
      for (const r of reservations) await this.spend.commit(r, this.stt.label(opts));
      const transcript = main.transcript.trim();
      if (!transcript) return this.fail(422, 'NOTHING_HEARD', 'I could not hear anything. Please try again.');
      const detected = main.language_code;
      const allowedCodes = role === 'mechanic' ? ['ta-IN', 'en-IN'] : [CODE[lang], 'en-IN'];
      if ((detected && !allowedCodes.includes(detected)) || scriptMismatch(transcript, role === 'mechanic' ? SCRIPTS.ta : SCRIPTS[lang])) {
        return this.fail(422, 'UNSUPPORTED_LANGUAGE', role === 'mechanic' ? 'I could not understand this language. Please speak Tamil.' : 'I could not understand this language. Please speak Hindi.');
      }
      const d: Draft = { case_id: caseId, role, transcript, translation_source_text: alt?.transcript.trim() || null, stt: { model: cfg.model, mode: cfg.mode, latency_ms: this.now() - t0, detected_language: detected }, at: this.now() };
      this.drafts.set(this.draftKey(caseId, commandId), d);
      if (this.drafts.size > 500) this.drafts.delete(this.drafts.keys().next().value!);
      return { ok: true, ...d };
    } catch (e) {
      for (const r of reservations) this.spend.release(r);
      return this.mapError(e);
    }
  }

  /**
   * Guarded translation (DEC-56): strip a leading vocative, translate with Mayura code-mixed, normalise item names to
   * the rate-card form, and reject output that carries a number the speaker did not say.
   */
  async translate(caseId: string, text: string, source: Lang2, target: Lang2): Promise<TranslationOutcome> {
    const { model, mode, speaker_gender } = this.config.translate;
    const sent = stripVocative(text).trim() || text.trim();
    const base = { sent_text: sent, model, mode };
    if (!this.tr) return { ...base, status: 'failed', text: null, detail: 'Speech provider key not set', latency_ms: 0, providerFault: false };
    if (source === target) return { ...base, status: 'ok', text: sent, detail: null, latency_ms: 0, providerFault: false };
    if (!this.limiter.hit(caseId)) return { ...base, status: 'failed', text: null, detail: 'RATE_LIMITED', latency_ms: 0, providerFault: false };
    const reservation = await this.spend.reserve({ chars: sent.length });
    if (!reservation) return { ...base, status: 'failed', text: null, detail: 'PROVIDER_CAP', latency_ms: 0, providerFault: false };
    const t0 = this.now();
    try {
      const raw = await this.tr.translate(sent, CODE[source], CODE[target], { model, mode, speaker_gender });
      await this.spend.commit(reservation, this.tr.label({ model, mode, speaker_gender }));
      const latency_ms = this.now() - t0;
      const out = normaliseItemNames(raw.trim(), this.card);
      const guard = guardNumbers(sent, out);
      if (!guard.ok) return { ...base, status: 'rejected', text: null, detail: `number not in the source: ${guard.extra.join(', ')}`, latency_ms, providerFault: false };
      if (!out) return { ...base, status: 'failed', text: null, detail: 'empty translation', latency_ms, providerFault: false };
      return { ...base, status: 'ok', text: out, detail: null, latency_ms, providerFault: false };
    } catch (e) {
      this.spend.release(reservation);
      return { ...base, status: 'failed', text: null, detail: e instanceof ProviderError ? `provider ${e.kind}` : 'provider error', latency_ms: this.now() - t0, providerFault: true };
    }
  }
}
