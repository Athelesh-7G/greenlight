// Speech service (B3): STT and translation with the spend guard, a per-case provider-call limit, the
// translation guards (DEC-56) and in-memory transcript drafts. Audio is never written to disk or logged (GL-13).
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import type { RateCard } from '../src/engine/rate-card.ts';
import { ProviderError } from '../src/speech/http.ts';
import type { SttProvider } from '../src/speech/stt.ts';
import type { LangCode, TranslateProvider } from '../src/speech/translate.ts';
import { checkTranslation, type TranslationCheck } from '../src/understand/answer-meaning.ts';
import { guardNumbers, normaliseItemNames, stripVocative } from '../src/understand/translation.ts';
import { formatDetail, translationMessage, type TranslationCategory } from '../src/render/translation-status.ts';
import { estimatePaise } from './spend.ts';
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
  /** Ledger form: "category[@http][: info]" (src/render/translation-status.ts). */
  readonly detail: string | null;
  readonly category: TranslationCategory;
  readonly http_status: number | null;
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

/** B5: an answer preview lives 5 minutes and belongs to exactly one Tamil text (by hash). */
export const PREVIEW_TTL_MS = 5 * 60_000;
/** B5: the automatic Tamil check of a reason costs at most this much (estimate, DEC-67); longer ones run on a tap. */
export const REASON_CHECK_MAX_PAISE = 12;

export interface AnswerPreview {
  readonly id: string;
  readonly case_id: string;
  readonly text_hash: string;
  readonly target: Lang2;
  readonly translated: string;
  readonly back: string | null;
  readonly check: TranslationCheck;
  readonly at: number;
}
export interface ReasonPreview {
  readonly id: string;
  readonly case_id: string;
  readonly item_id: string;
  readonly item_version: number;
  readonly source_text: string;
  readonly outcome: TranslationOutcome;
  readonly back: string | null;
  readonly check: TranslationCheck;
  readonly at: number;
}
export type ReasonCheck =
  | { readonly status: 'ok'; readonly back: string; readonly check: TranslationCheck }
  | { readonly status: 'skipped_cost'; readonly est_paise: number }
  | { readonly status: 'failed'; readonly message: string };

const textHash = (caseId: string, text: string) => createHash('sha256').update(`${caseId}\n${text.trim()}`, 'utf8').digest('hex');
const newPreviewId = () => `p${createHash('sha256').update(`${Math.random()}:${process.hrtime.bigint()}`).digest('hex').slice(0, 20)}`;

export class SpeechService {
  readonly config: SpeechConfig;
  private readonly stt: SttProvider | null;
  private readonly tr: TranslateProvider | null;
  private readonly spend: SpendGuard;
  private readonly card: RateCard;
  private readonly limiter: RateLimiter;
  private readonly now: () => number;
  private readonly drafts = new Map<string, Draft>();
  private readonly previews = new Map<string, AnswerPreview>();
  private readonly reasonPreviews = new Map<string, ReasonPreview>();
  private readonly reasonChecks = new Map<string, ReasonCheck>();
  private readonly log: (line: string) => void;

  constructor(opts: { stt: SttProvider | null; translate: TranslateProvider | null; spend: SpendGuard; config: SpeechConfig; rateCard: RateCard; now: () => number; log?: (line: string) => void }) {
    this.log = opts.log ?? (() => {});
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
    for (const [k, p] of this.reasonPreviews) if (p.case_id === caseId) this.reasonPreviews.delete(k);
    for (const k of [...this.reasonChecks.keys()]) if (k.startsWith(`${caseId}:`)) this.reasonChecks.delete(k);
  }

  /**
   * FR-M10 + B5: preview for an answer. Translate his corrected Tamil, translate the result back to Tamil, run the
   * meaning gate. Stored by a hash of the exact Tamil text; Send must present the same text within 5 minutes and then
   * delivers exactly this Hindi (no second translation reaches the customer).
   */
  async previewAnswer(caseId: string, text: string, target: Lang2): Promise<{ ok: true; preview: AnswerPreview } | { ok: false; outcome: TranslationOutcome }> {
    const fwd = await this.translate(caseId, text, 'ta', target);
    if (fwd.status !== 'ok' || !fwd.text) return { ok: false, outcome: fwd };
    const back = target === 'ta' ? { status: 'ok' as const, text: fwd.text } : await this.translate(caseId, fwd.text, target, 'ta');
    const backText = back.status === 'ok' ? back.text : null;
    const preview: AnswerPreview = { id: newPreviewId(), case_id: caseId, text_hash: textHash(caseId, text), target, translated: fwd.text, back: backText, check: checkTranslation({ source: fwd.sent_text, hindi: fwd.text, back: backText, card: this.card }), at: this.now() };
    this.previews.set(preview.id, preview);
    if (this.previews.size > 500) this.previews.delete(this.previews.keys().next().value!);
    return { ok: true, preview };
  }

  /** The stored preview for exactly this Tamil text, if it is younger than 5 minutes. */
  answerPreview(caseId: string, previewId: string, text: string): { ok: true; preview: AnswerPreview } | { ok: false; reason: 'missing' | 'changed' | 'expired' } {
    const p = this.previews.get(previewId);
    if (!p || p.case_id !== caseId) return { ok: false, reason: 'missing' };
    if (p.text_hash !== textHash(caseId, text)) return { ok: false, reason: 'changed' };
    if (this.now() - p.at > PREVIEW_TTL_MS) return { ok: false, reason: 'expired' };
    return { ok: true, preview: p };
  }

  /** B4 fix 5: a new translation of an item's reason, shown to Selvam (Hindi + Tamil check) before it replaces anything. */
  async previewReason(caseId: string, item: { item_id: string; version: number }, sourceText: string, target: Lang2): Promise<ReasonPreview> {
    const outcome = await this.translate(caseId, sourceText, 'ta', target);
    let back: string | null = null;
    if (outcome.status === 'ok' && outcome.text && target !== 'ta') {
      const b = await this.translate(caseId, outcome.text, target, 'ta');
      back = b.status === 'ok' ? b.text : null;
    }
    const check = outcome.status === 'ok' && outcome.text ? checkTranslation({ source: outcome.sent_text, hindi: outcome.text, back, card: this.card }) : { ok: true, issues: [] };
    const p: ReasonPreview = { id: newPreviewId(), case_id: caseId, item_id: item.item_id, item_version: item.version, source_text: sourceText, outcome, back, check, at: this.now() };
    this.reasonPreviews.set(p.id, p);
    if (this.reasonPreviews.size > 500) this.reasonPreviews.delete(this.reasonPreviews.keys().next().value!);
    if (back !== null) this.reasonChecks.set(this.reasonKey(caseId, item.item_id, outcome.text ?? ''), { status: 'ok', back, check });
    return p;
  }

  reasonPreview(caseId: string, previewId: string, itemId: string): ReasonPreview | null {
    const p = this.reasonPreviews.get(previewId);
    if (!p || p.case_id !== caseId || p.item_id !== itemId || this.now() - p.at > PREVIEW_TTL_MS) return null;
    return p;
  }

  private reasonKey(caseId: string, itemId: string, hindi: string): string {
    return `${caseId}:${itemId}:${createHash('sha256').update(hindi, 'utf8').digest('hex').slice(0, 16)}`;
  }

  /** B5: the Tamil check of a sent reason, if one was made (for the mechanic view). */
  reasonCheck(caseId: string, itemId: string, hindi: string): ReasonCheck | null {
    return this.reasonChecks.get(this.reasonKey(caseId, itemId, hindi)) ?? null;
  }

  /**
   * B5: back-translate a reason the customer sees and run the meaning gate. Never blocks sending. Automatic runs cost at
   * most REASON_CHECK_MAX_PAISE (estimate); a longer reason is checked only when Selvam taps (force).
   */
  async checkReason(caseId: string, itemId: string, source: string, hindi: string, lang: Lang2, force = false): Promise<ReasonCheck> {
    const key = this.reasonKey(caseId, itemId, hindi);
    const cached = this.reasonChecks.get(key);
    if (cached && cached.status === 'ok') return cached;
    const est = estimatePaise(hindi.trim().length);
    if (!force && est > REASON_CHECK_MAX_PAISE) {
      const r: ReasonCheck = { status: 'skipped_cost', est_paise: est };
      this.reasonChecks.set(key, r);
      return r;
    }
    const b = await this.translate(caseId, hindi, lang, 'ta');
    const r: ReasonCheck = b.status === 'ok' && b.text ? { status: 'ok', back: b.text, check: checkTranslation({ source, hindi, back: b.text, card: this.card }) } : { status: 'failed', message: translationMessage(b.category) };
    this.reasonChecks.set(key, r);
    if (this.reasonChecks.size > 2000) this.reasonChecks.delete(this.reasonChecks.keys().next().value!);
    return r;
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
        return this.fail(503, 'PROVIDER_CAP', 'Live speech is paused on this server');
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
    const base = { sent_text: sent, model, mode, http_status: null, providerFault: false, latency_ms: 0 };
    const failed = (category: TranslationCategory, extra: Partial<TranslationOutcome> = {}): TranslationOutcome => ({ ...base, status: category === 'guard_number' ? 'rejected' : 'failed', text: null, category, detail: formatDetail(category, extra.http_status ?? null, null), ...extra });
    if (!sent) return failed('no_source');
    if (!this.tr) return failed('not_configured');
    if (source === target) return { ...base, status: 'ok', text: sent, detail: null, category: 'ok' };
    if (!this.limiter.hit(caseId)) return failed('rate_limited');
    const reservation = await this.spend.reserve({ chars: sent.length });
    if (!reservation) return failed('spend_cap');
    const t0 = this.now();
    try {
      const raw = await this.tr.translate(sent, CODE[source], CODE[target], { model, mode, speaker_gender });
      await this.spend.commit(reservation, this.tr.label({ model, mode, speaker_gender }));
      const latency_ms = this.now() - t0;
      const out = normaliseItemNames(raw.trim(), this.card);
      const guard = guardNumbers(sent, out);
      if (!guard.ok) return { ...failed('guard_number', { latency_ms }), detail: formatDetail('guard_number', null, guard.extra.join(', ')) };
      if (!out) return failed('empty', { latency_ms });
      return { ...base, status: 'ok', text: out, detail: null, category: 'ok', latency_ms };
    } catch (e) {
      this.spend.release(reservation);
      const latency_ms = this.now() - t0;
      const kind = e instanceof ProviderError ? e.kind : 'unknown';
      const http = e instanceof ProviderError ? e.status : null;
      const category: TranslationCategory = kind === 'rate_limited' ? 'rate_limited' : kind === 'balance_exhausted' || kind === 'auth' ? 'service_account' : kind === 'request' ? 'service_refused' : 'no_response';
      // Logged for diagnosis: category, kind, HTTP status, attempts and the fetch cause code. Never a body or the key.
      this.log(`translate failed: category=${category} kind=${kind} http=${http ?? '-'} attempts=${e instanceof ProviderError ? e.attempts : '-'} ${e instanceof ProviderError && kind === 'network' ? e.message.replace(/^.*network error: /, 'cause=') : ''} latency_ms=${latency_ms}`.trim());
      return { ...failed(category, { http_status: http, latency_ms }), providerFault: true };
    }
  }
}
