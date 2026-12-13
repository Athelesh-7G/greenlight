// Speech service (B3): STT and translation with the spend guard, a per-case provider-call limit, the
// translation guards (DEC-56) and in-memory transcript drafts. Audio is never written to disk or logged (GL-13).
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import type { Provenance } from '../src/engine/provenance.ts';
import type { RateCard } from '../src/engine/rate-card.ts';
import { NeedsKeyError, normaliseText, type RecordedSttProvider } from '../src/speech/recorded.ts';
import { ProviderError } from '../src/speech/http.ts';
import { speechFailureOf, type SpeechFailure } from '../src/speech/stt-errors.ts';
import { STT_OPERATION_DEADLINE_MS, type SttProvider } from '../src/speech/stt.ts';
import type { LangCode, TranslateProvider } from '../src/speech/translate.ts';
import { checkTranslation, checkTranslationFromEnglish, checkTranslationFromHindi, checkTranslationTe, type TranslationCheck } from '../src/understand/answer-meaning.ts';
import { mechanicKeyterms, profileOf, type MechLang } from '../src/understand/mechanic-language.ts';
import { TELUGU_MODE, TELUGU_MODEL, type TeluguTranslator } from '../src/speech/translate-telugu.ts';
import { compareAnchors, crossCheckNotice, type CrossCheckNotice } from '../src/understand/cross-check.ts';
import { CROSS_CHECK_TIMEOUT_MS, SECOND_MAX_CHARS, type SecondTranslator } from '../src/speech/translate-second.ts';
import { keytermsFor } from '../src/understand/keyterms.ts';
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
  /** DEC-390: a customer's voice-command clip only. language_code "customer" = the case's customer language (hi-IN, te-IN). */
  customer_command_stt: SttConfig.optional(),
  translate: z.strictObject({ model: z.literal('mayura:v1'), mode: z.literal('code-mixed'), speaker_gender: z.enum(['Male', 'Female']) }),
  translation_source: z.enum(['codemix', 'transcribe']),
  max_record_ms: z.number().int().positive(),
  max_upload_bytes: z.number().int().positive(),
});
export type SpeechConfig = z.infer<typeof SpeechConfigSchema>;

export function loadSpeechConfig(file = path.resolve('config/speech.json')): SpeechConfig {
  return SpeechConfigSchema.parse(JSON.parse(readFileSync(file, 'utf8')));
}

export type Lang2 = 'hi' | 'ta' | 'en' | 'te';
const CODE: Record<Lang2, LangCode> = { hi: 'hi-IN', ta: 'ta-IN', en: 'en-IN', te: 'te-IN' };

export type SpeechError = { readonly ok: false; readonly status: number; readonly code: string; readonly message: string; readonly providerFault: boolean; readonly category: SpeechFailure };

export interface Draft {
  readonly case_id: string;
  readonly role: 'mechanic' | 'customer';
  readonly transcript: string;
  /** The parallel transcribe-mode transcript, when translation_source is "transcribe" (DEC-57). */
  readonly translation_source_text: string | null;
  readonly stt: { readonly model: string; readonly mode: string; readonly latency_ms: number; readonly detected_language: string | null };
  /** B6: where the transcript(s) came from (recorded in Sample mode, live otherwise); recorded on the turn event. */
  readonly provenance: readonly Provenance[];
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
  /** B6: origin of an ok result (recorded with its match kind, or live); null when nothing was translated. */
  readonly provenance: Provenance | null;
}

const LETTERS = /[\p{L}]/gu;
/** GL-12: a transcript mostly in a script outside the supported pair is "not this language". */
export function scriptMismatch(text: string, allowed: readonly ('Latin' | 'Devanagari' | 'Tamil' | 'Telugu')[]): boolean {
  const letters = text.match(LETTERS) ?? [];
  if (letters.length < 3) return false;
  const ok = letters.filter((ch) => allowed.some((s) => new RegExp(`\\p{Script=${s}}`, 'u').test(ch))).length;
  return ok / letters.length < 0.7;
}

const SCRIPTS: Record<Lang2, ('Latin' | 'Devanagari' | 'Tamil' | 'Telugu')[]> = { hi: ['Devanagari', 'Latin'], ta: ['Tamil', 'Latin'], en: ['Latin', 'Devanagari'], te: ['Telugu', 'Latin'] };

/** B5: an answer preview lives 5 minutes and belongs to exactly one Tamil text (by hash). */
export const PREVIEW_TTL_MS = 5 * 60_000;
/** Finale Phase 4 D6 (DEC-184): EVERY reason's Tamil check runs automatically up to this many Hindi characters (about
 * 100 paise at the DEC-67 estimate; the longest real reason so far is 73). Above it, or on a failure, the garage shows
 * "Tamil check unavailable · Retry"; it never blocks Send (the check runs after Send has answered). Was 12 paise. */
export const REASON_CHECK_MAX_CHARS = 500;

export interface AnswerPreview {
  readonly id: string;
  readonly case_id: string;
  readonly text_hash: string;
  readonly target: Lang2;
  readonly translated: string;
  readonly back: string | null;
  readonly check: TranslationCheck;
  readonly provenance: Provenance | null;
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

export const liveProvenance = (stage: Provenance['stage'], model: string, mode: string | null): Provenance => ({ stage, source: 'live', provider: 'sarvam', model, mode, captured_at: null, scenario_id: null, step_id: null, match: null, voice: null });

/** The anchor cross-check, when it produced a notice, joins the check's non-blocking notices (never its issues). */
const withCross = (check: TranslationCheck, cross: CrossCheckNotice | null): TranslationCheck => (cross ? { ...check, notices: [...(check.notices ?? []), cross] } : check);

const textHash = (caseId: string, text: string) => createHash('sha256').update(`${caseId}\n${text.trim()}`, 'utf8').digest('hex');
const newPreviewId = () => `p${createHash('sha256').update(`${Math.random()}:${process.hrtime.bigint()}`).digest('hex').slice(0, 20)}`;

/** Options for SpeechService.transcribe. */
export interface TranscribeInput {
  /** Finale Phase 1 (fix 7): the committed clip this audio is. */
  readonly recordedClip?: string;
  /** Voice command (DEC-209): transcript only, never translated, so no parallel translation-source call. */
  readonly commandOnly?: boolean;
}

export class SpeechService {
  readonly config: SpeechConfig;
  private readonly stt: SttProvider | null;
  private readonly tr: TranslateProvider | null;
  /** Optional second translator for the anchor cross-check (GL_SECOND_TRANSLATOR=1); null = off, no second call. */
  private readonly second: SecondTranslator | null;
  /** Lane T (DEC-360): Sarvam-Translate for every translation to or from Telugu; null = Telugu translation unavailable. */
  private readonly te: TeluguTranslator | null;
  /** DEC-371: a Telugu customer's spoken question is transcribed only while the Telugu review gate is open. */
  private readonly teluguSpeech: () => boolean;
  private readonly crossCheckTimeoutMs: number;
  /** Second-translator calls started (tests prove the flag off never makes one). */
  crossCheckCalls = 0;
  private readonly spend: SpendGuard;
  private readonly card: RateCard;
  /** DEC-230: the rate card of a case's domain (keyterms, meaning gate); default: the one card. */
  private readonly cardFor: ((caseId: string) => RateCard) | null;
  private readonly limiter: RateLimiter;
  private readonly now: () => number;
  private readonly drafts = new Map<string, Draft>();
  /** Finale Phase 1: transcriptions in flight by draft key, so a Cancel then Retry with the same command id joins the
   * running call instead of paying for a second one (the upstream call is never cancelled; its result is kept). */
  private readonly inflight = new Map<string, Promise<({ ok: true } & Draft) | SpeechError>>();
  private readonly previews = new Map<string, AnswerPreview>();
  private readonly reasonPreviews = new Map<string, ReasonPreview>();
  private readonly reasonChecks = new Map<string, ReasonCheck>();
  /** B6: per case, normalised texts that came out of recorded results here (decides scenario-step vs exact-text-match). */
  private readonly flow = new Map<string, Set<string>>();
  private readonly log: (line: string) => void;
  /** B6: recorded providers are replayed from files: no spend reservation, no usage line. */
  readonly recorded: boolean;

  constructor(opts: { stt: SttProvider | null; translate: TranslateProvider | null; second?: SecondTranslator | null; telugu?: TeluguTranslator | null; teluguSpeech?: () => boolean; crossCheckTimeoutMs?: number; spend: SpendGuard; config: SpeechConfig; rateCard: RateCard; cardFor?: (caseId: string) => RateCard; now: () => number; log?: (line: string) => void }) {
    this.log = opts.log ?? (() => {});
    this.recorded = (opts.stt !== null && 'recorded' in opts.stt) || (opts.translate !== null && 'recorded' in opts.translate);
    this.stt = opts.stt;
    this.tr = opts.translate;
    this.second = opts.second ?? null;
    this.te = opts.telugu ?? null;
    this.teluguSpeech = opts.teluguSpeech ?? (() => false);
    this.crossCheckTimeoutMs = opts.crossCheckTimeoutMs ?? CROSS_CHECK_TIMEOUT_MS;
    this.spend = opts.spend;
    this.config = opts.config;
    this.card = opts.rateCard;
    this.cardFor = opts.cardFor ?? null;
    this.now = opts.now;
    this.limiter = new RateLimiter(40, 60_000, opts.now);
  }

  get sttAvailable(): boolean {
    return this.stt !== null;
  }

  /** Rate-card speech hints within the provider limit of 50 x 64 chars: round-robin over items, native script first (DEC-178). */
  keyterms(role: 'mechanic' | 'customer', caseId?: string, mech: MechLang = 'ta'): string[] {
    const card = caseId === undefined ? this.card : this.cardOf(caseId);
    // DEC-386: a Hindi-speaking mechanic's calls get the Hindi forms; a Tamil mechanic's exactly the DEC-178 list.
    return role === 'mechanic' && mech !== 'ta' ? mechanicKeyterms(card, mech) : keytermsFor(card, role);
  }

  private cardOf(caseId: string): RateCard {
    return this.cardFor ? this.cardFor(caseId) : this.card;
  }

  /** The meaning gate for a target language: Telugu is screened through its Tamil read-back (DEC-362). */
  private check(caseId: string, target: Lang2, input: { source: string; out: string; back: string | null; reviewed: string | null }, mech: MechLang = 'ta'): TranslationCheck {
    const card = this.cardOf(caseId);
    // DEC-386: a Hindi-speaking mechanic's words are judged by the Hindi-source gate (fails closed where it cannot judge).
    if (mech === 'hi') return checkTranslationFromHindi({ source: input.source, out: input.out, back: input.back, target, card, reviewed: input.reviewed });
    // DEC-397: an English-speaking mechanic's words: the English-source gate (English read-back; fails closed for Telugu).
    if (mech === 'en') return checkTranslationFromEnglish({ source: input.source, out: input.out, back: input.back, target, card, reviewed: input.reviewed });
    if (target === 'te') return checkTranslationTe({ source: input.source, telugu: input.out, back: input.back, card, reviewed: input.reviewed });
    return checkTranslation({ source: input.source, hindi: input.out, back: input.back, card, reviewed: input.reviewed });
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

  /** B6: a text handed out by a sample step (a recorded transcript or a scenario text) belongs to this case's flow. */
  addFlow(caseId: string, text: string | null | undefined): void {
    if (!text) return;
    const set = this.flow.get(caseId) ?? new Set<string>();
    set.add(normaliseText(text));
    this.flow.set(caseId, set);
  }

  private matchKind(caseId: string, text: string): 'scenario-step' | 'exact-text-match' {
    const t = normaliseText(text);
    for (const f of this.flow.get(caseId) ?? []) if (f.includes(t)) return 'scenario-step';
    return 'exact-text-match';
  }

  private async reserve(usage: { chars: number } | { ms: number }) {
    if (this.recorded) return { free: true as const };
    const r = await this.spend.reserve(usage);
    return r ? { free: false as const, r } : null;
  }
  private async commitR(x: { free: true } | { free: false; r: import('./spend.ts').Reservation }, label: string) {
    if (!x.free) await this.spend.commit(x.r, label);
  }
  private releaseR(x: { free: true } | { free: false; r: import('./spend.ts').Reservation }) {
    if (!x.free) this.spend.release(x.r);
  }

  dropCase(caseId: string): void {
    this.flow.delete(caseId);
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
  async previewAnswer(caseId: string, text: string, target: Lang2, mech: MechLang = 'ta'): Promise<{ ok: true; preview: AnswerPreview } | { ok: false; outcome: TranslationOutcome }> {
    // The optional second translation starts with the main one (same Tamil) and runs alongside the back-translation.
    const second = this.secondTranslation(caseId, text, target, mech);
    const fwd = await this.translate(caseId, text, mech, target);
    if (fwd.status !== 'ok' || !fwd.text) return { ok: false, outcome: fwd };
    const [back, cross] = await Promise.all([target === mech ? { status: 'ok' as const, text: fwd.text } : this.translate(caseId, fwd.text, target, mech), this.crossCheck(caseId, fwd.text, second)]);
    const backText = back.status === 'ok' ? back.text : null;
    const check = withCross(this.check(caseId, target, { source: fwd.sent_text, out: fwd.text, back: backText, reviewed: text }, mech), cross);
    const preview: AnswerPreview = { id: newPreviewId(), case_id: caseId, text_hash: textHash(caseId, text), target, translated: fwd.text, back: backText, check, provenance: fwd.provenance, at: this.now() };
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
  async previewReason(caseId: string, item: { item_id: string; version: number }, sourceText: string, target: Lang2, reviewed: string | null = null, mech: MechLang = 'ta'): Promise<ReasonPreview> {
    const second = this.secondTranslation(caseId, sourceText, target, mech);
    const outcome = await this.translate(caseId, sourceText, mech, target);
    let back: string | null = null;
    let cross: CrossCheckNotice | null = null;
    if (outcome.status === 'ok' && outcome.text) {
      const [b, c] = await Promise.all([target !== mech ? this.translate(caseId, outcome.text, target, mech) : null, this.crossCheck(caseId, outcome.text, second)]);
      back = b && b.status === 'ok' ? b.text : null;
      cross = c;
    }
    const check = outcome.status === 'ok' && outcome.text ? withCross(this.check(caseId, target, { source: outcome.sent_text, out: outcome.text, back, reviewed }, mech), cross) : { ok: true, issues: [] };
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
   * B5: back-translate a reason the customer sees and run the meaning gate. Never blocks sending. Automatic for every
   * reason up to REASON_CHECK_MAX_CHARS (Phase 4 D6); a longer one is checked only when Selvam taps Retry (force).
   */
  async checkReason(caseId: string, itemId: string, source: string, hindi: string, lang: Lang2, force = false, reviewed: string | null = null, mech: MechLang = 'ta'): Promise<ReasonCheck> {
    const key = this.reasonKey(caseId, itemId, hindi);
    const cached = this.reasonChecks.get(key);
    if (cached && cached.status === 'ok') return cached;
    const est = estimatePaise(hindi.trim().length);
    if (!force && hindi.trim().length > REASON_CHECK_MAX_CHARS) {
      const r: ReasonCheck = { status: 'skipped_cost', est_paise: est };
      this.reasonChecks.set(key, r);
      return r;
    }
    const [b, cross] = await Promise.all([this.translate(caseId, hindi, lang, mech), this.crossCheck(caseId, hindi, this.secondTranslation(caseId, source, lang, mech))]);
    const r: ReasonCheck = b.status === 'ok' && b.text ? { status: 'ok', back: b.text, check: withCross(this.check(caseId, lang, { source, out: hindi, back: b.text, reviewed }, mech), cross) } : { status: 'failed', message: translationMessage(b.category) };
    this.reasonChecks.set(key, r);
    if (this.reasonChecks.size > 2000) this.reasonChecks.delete(this.reasonChecks.keys().next().value!);
    return r;
  }

  /**
   * Anchor cross-check, second half: the second translator's Hindi for the same Tamil source, or null. Only for a
   * mechanic message into Hindi, only with GL_SECOND_TRANSLATOR=1 (this.second set) and never for recorded (Sample)
   * providers. Fails open: a timeout (2.5 s), an error, the rate limit or the spend cap all give null (no notice).
   * Through the spend guard like every paid call. Never throws.
   */
  private async secondTranslation(caseId: string, tamil: string, target: Lang2, mech: MechLang = 'ta'): Promise<string | null> {
    // DEC-386: Tamil -> Hindi only (a Hindi-speaking mechanic's case never has a Hindi customer).
    if (!this.second || this.recorded || target !== 'hi' || mech !== 'ta') return null;
    const sent = stripVocative(tamil).trim() || tamil.trim();
    if (!sent || sent.length > SECOND_MAX_CHARS) return null;
    if (!this.limiter.hit(caseId)) return null;
    const reservation = await this.reserve({ chars: sent.length });
    if (!reservation) return null;
    this.crossCheckCalls += 1;
    const ctl = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        ctl.abort();
        reject(new Error('cross-check timeout'));
      }, this.crossCheckTimeoutMs);
    });
    const t0 = this.now();
    try {
      const raw = await Promise.race([this.second.translate(sent, CODE.ta, CODE[target], ctl.signal), deadline]);
      await this.commitR(reservation, this.second.label);
      return normaliseItemNames(raw.trim(), this.cardOf(caseId)) || null;
    } catch (e) {
      this.releaseR(reservation);
      const kind = e instanceof ProviderError ? e.kind : ctl.signal.aborted ? 'timeout' : 'unknown';
      this.log(`cross-check skipped: kind=${kind} latency_ms=${this.now() - t0}`);
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  /** Anchor cross-check, comparison: the notice when the two Hindi outputs differ on an anchor, else null. */
  private async crossCheck(caseId: string, primaryHindi: string, second: Promise<string | null>): Promise<CrossCheckNotice | null> {
    const other = await second;
    return other ? crossCheckNotice(compareAnchors(primaryHindi, other, this.cardOf(caseId))) : null;
  }

  private fail(status: number, code: string, message: string, providerFault = false, category: SpeechFailure = speechFailureOf({ code }, status)): SpeechError {
    return { ok: false, status, code, message, providerFault, category };
  }

  /** Plain messages only (never provider text); each with its machine-readable category (finale Phase 1, bugs 1 and 4). */
  private mapError(e: unknown): SpeechError {
    if (e instanceof ProviderError) {
      // B11 Phase 8: plain messages for a judge running Live with their own key (never provider text).
      if (e.kind === 'balance_exhausted') return this.fail(503, 'PROVIDER_BALANCE', 'The speech service cannot process requests from this account right now. Type instead, or use the Guided demo.', true, 'no_credits');
      if (e.kind === 'auth') return this.fail(503, 'PROVIDER_AUTH', 'The speech provider rejected the API key. Check the key, or use the Guided demo (no key).', true, 'key_rejected');
      if (e.kind === 'rate_limited' && e.status === 429) return this.fail(503, 'PROVIDER_ERROR', 'The speech provider is busy or did not respond. Wait a few seconds and try again.', true, 'rate_limited');
      if (e.kind === 'rate_limited' || e.kind === 'server' || e.kind === 'timeout' || e.kind === 'network' || e.kind === 'bad_response' || e.kind === 'aborted') return this.fail(503, 'PROVIDER_ERROR', 'The speech provider is busy or did not respond. Wait a few seconds and try again.', true, 'unavailable');
      // HTTP 400/422: the provider could not use this recording (for example over its 30 s limit, or a format it cannot read).
      return this.fail(422, 'PROVIDER_REJECTED_AUDIO', 'The speech service could not use this recording. Record a shorter, clear clip, or type instead.', true, 'audio_rejected');
    }
    return this.fail(503, 'PROVIDER_ERROR', 'The speech provider is busy or did not respond. Wait a few seconds and try again.', true, 'unavailable');
  }

  /**
   * Transcribes one recorded turn (memory only) and keeps the result as a draft under its command id, so a repeated
   * upload with the same command id returns the same transcript without a second paid call.
   */
  async transcribe(caseId: string, commandId: string, role: 'mechanic' | 'customer', lang: Lang2, audio: Uint8Array | { readonly sha256: string }, mime: string, durationMs: number, input: TranscribeInput = {}): Promise<({ ok: true } & Draft) | SpeechError> {
    const existing = this.draft(caseId, commandId);
    if (existing) return { ok: true, ...existing };
    const key = this.draftKey(caseId, commandId);
    const running = this.inflight.get(key);
    if (running) return running;
    const p = this.transcribeOnce(caseId, commandId, role, lang, audio, mime, durationMs, input);
    this.inflight.set(key, p);
    try {
      return await p;
    } finally {
      this.inflight.delete(key);
    }
  }

  private async transcribeOnce(caseId: string, commandId: string, role: 'mechanic' | 'customer', lang: Lang2, audio: Uint8Array | { readonly sha256: string }, mime: string, durationMs: number, input: TranscribeInput): Promise<({ ok: true } & Draft) | SpeechError> {
    if (!this.stt) return this.fail(503, 'KEY_NOT_SET', 'Speech provider key not set');
    const byHash = !(audio instanceof Uint8Array);
    // B6: a recorded clip whose audio file is not in this checkout is looked up by its audio hash (Sample mode only).
    if (byHash && !('transcribeSha' in this.stt)) return this.fail(400, 'EMPTY_AUDIO', 'No audio was received');
    if (!byHash && audio.length === 0) return this.fail(400, 'EMPTY_AUDIO', 'No audio was received');
    if (!byHash && audio.length > this.config.max_upload_bytes) return this.fail(413, 'AUDIO_TOO_LARGE', 'The recording is too large');
    if (!Number.isFinite(durationMs) || durationMs <= 0) return this.fail(400, 'BAD_DURATION', 'The recording did not arrive correctly. Record again, or type instead.');
    if (durationMs > this.config.max_record_ms + 2000) return this.fail(400, 'TOO_LONG', `Recordings can be up to ${Math.round(this.config.max_record_ms / 1000)} seconds. Record a shorter clip, or type instead.`);
    // DEC-371: Telugu speech only behind the Telugu review gate; refused before any spend or provider call.
    const teCustomer = role === 'customer' && lang === 'te';
    if (teCustomer && !this.teluguSpeech()) return this.fail(503, 'NO_VOICE', 'Telugu speech is not available on this server. Please type instead.', false, 'key_not_set');
    // DEC-390: a customer's command clip (never a question) uses its own settings when configured: codemix keeps English
    // command words in Latin script, with the customer's language set (no auto-detect, no keyterms).
    const commandCfg = role === 'customer' && input.commandOnly ? this.config.customer_command_stt : undefined;
    const cfg = commandCfg ?? (role === 'mechanic' ? this.config.mechanic_stt : this.config.customer_stt);
    // DEC-386: for the mechanic, `lang` is the case's mechanic language. Tamil: exactly the configured calls. Hindi: the
    // same models, modes and keyterm switches with language_code hi-IN and the Hindi speech hints.
    // DEC-397: English the same way: the configured models and modes with language_code en-IN and English hints.
    const mech: MechLang = role === 'mechanic' && (lang === 'hi' || lang === 'en') ? lang : 'ta';
    const profile = profileOf(mech);
    // A Telugu customer: the same Saaras model and mode, language_code te-IN (no auto-detect) and no keyterms (the
    // customer keyterms are Hindi forms, DEC-178). Every other call is unchanged.
    const languageCode = commandCfg ? (commandCfg.language_code === 'auto' ? null : CODE[lang]) : teCustomer ? CODE.te : cfg.language_code === 'auto' ? null : role === 'mechanic' ? (mech !== 'ta' ? profile.sttCode : cfg.language_code) : CODE[lang];
    // A voice-command clip (commandOnly) is never translated, so it skips the parallel transcribe-mode call: ONE call.
    const parallel = role === 'mechanic' && this.config.translation_source === 'transcribe' && !input.commandOnly;
    const calls = parallel ? 2 : 1;
    if (!this.limiter.hit(caseId) || (parallel && !this.limiter.hit(caseId))) return this.fail(429, 'RATE_LIMITED', 'Too many requests; try again in a minute');
    const reservations = [];
    for (let i = 0; i < calls; i += 1) {
      const r = await this.reserve({ ms: durationMs });
      if (!r) {
        for (const x of reservations) this.releaseR(x);
        return this.fail(503, 'PROVIDER_CAP', 'Live speech is paused on this server');
      }
      reservations.push(r);
    }
    const t0 = this.now();
    const opts = { model: cfg.model, mode: cfg.mode, language_code: languageCode, ...(cfg.keyterms && !teCustomer ? { keyterms: this.keyterms(role, caseId, mech) } : {}) } as const;
    const t = this.config.translation_stt;
    const altOpts = { model: t.model, mode: t.mode, language_code: t.language_code === 'auto' ? null : mech !== 'ta' ? profile.sttCode : t.language_code, ...(t.keyterms ? { keyterms: this.keyterms('mechanic', caseId, mech) } : {}) } as const;
    const stt = this.stt;
    // Phase 1.1: the one or two sibling calls share one operation state. The first terminal failure (or the operation
    // deadline) ends the operation: the sibling makes no further attempt and its in-flight request is aborted locally;
    // its late result is ignored (Promise.all has already settled). A browser Cancel or disconnect does NOT end it, so a
    // Retry with the same command id still joins this call.
    const op = new AbortController();
    const deadline = setTimeout(() => op.abort(), STT_OPERATION_DEADLINE_MS);
    const call = (o: typeof opts | typeof altOpts) =>
      (byHash ? (stt as RecordedSttProvider).transcribeSha(audio.sha256, o) : stt.transcribe(audio, mime, o, op.signal)).catch((e: unknown) => {
        op.abort();
        throw e;
      });
    try {
      const [main, alt] = await Promise.all([call(opts), parallel ? call(altOpts) : Promise.resolve(null)]);
      for (const r of reservations) await this.commitR(r, this.stt.label(opts));
      const transcript = main.transcript.trim();
      if (!transcript) return this.fail(422, 'NOTHING_HEARD', 'I could not hear anything. Please try again.');
      const detected = main.language_code;
      const allowedCodes = role === 'mechanic' ? profile.allowedCodes : [CODE[lang], 'en-IN'];
      if ((detected && !allowedCodes.includes(detected)) || scriptMismatch(transcript, role === 'mechanic' ? profile.scripts : SCRIPTS[lang])) {
        return this.fail(422, 'UNSUPPORTED_LANGUAGE', role === 'mechanic' ? profile.wrongLanguage : teCustomer ? 'I could not understand this language. Please speak Telugu.' : 'I could not understand this language. Please speak Hindi.');
      }
      // Finale Phase 1 (fix 7): a live transcription of the maintainer's committed clip says so (voice + step id).
      const live = (stage: Provenance['stage'], model: string, mode: string | null): Provenance => ({ ...liveProvenance(stage, model, mode), ...(input.recordedClip ? { voice: 'maintainer' as const, step_id: `recorded-clip:${input.recordedClip}` } : {}) });
      const provenance: Provenance[] = [main.provenance ? { ...main.provenance, match: 'scenario-step' } : live('stt', cfg.model, cfg.mode)];
      if (alt) provenance.push(alt.provenance ? { ...alt.provenance, stage: 'stt_translation_source', match: 'scenario-step' } : live('stt_translation_source', t.model, t.mode));
      if (main.provenance) {
        this.addFlow(caseId, transcript);
        this.addFlow(caseId, alt?.transcript);
      }
      const d: Draft = { case_id: caseId, role, transcript, translation_source_text: alt?.transcript.trim() || null, stt: { model: cfg.model, mode: cfg.mode, latency_ms: main.provenance ? 0 : this.now() - t0, detected_language: detected }, provenance, at: this.now() };
      this.drafts.set(this.draftKey(caseId, commandId), d);
      if (this.drafts.size > 500) this.drafts.delete(this.drafts.keys().next().value!);
      return { ok: true, ...d };
    } catch (e) {
      for (const r of reservations) this.releaseR(r);
      if (e instanceof NeedsKeyError) return this.fail(422, 'NEEDS_KEY', e.message);
      return this.mapError(e);
    } finally {
      clearTimeout(deadline);
    }
  }

  /**
   * Guarded translation (DEC-56): strip a leading vocative, translate with Mayura code-mixed, normalise item names to
   * the rate-card form, and reject output that carries a number the speaker did not say.
   */
  async translate(caseId: string, text: string, source: Lang2, target: Lang2): Promise<TranslationOutcome> {
    if ((source === 'te' || target === 'te') && source !== target) return this.translateTelugu(caseId, text, source, target);
    const { model, mode, speaker_gender } = this.config.translate;
    const sent = stripVocative(text).trim() || text.trim();
    const base = { sent_text: sent, model, mode, http_status: null, providerFault: false, latency_ms: 0, provenance: null };
    const failed = (category: TranslationCategory, extra: Partial<TranslationOutcome> = {}): TranslationOutcome => ({ ...base, status: category === 'guard_number' ? 'rejected' : 'failed', text: null, category, detail: formatDetail(category, extra.http_status ?? null, null), ...extra });
    if (!sent) return failed('no_source');
    if (!this.tr) return failed('not_configured');
    if (source === target) return { ...base, status: 'ok', text: sent, detail: null, category: 'ok' };
    if (!this.limiter.hit(caseId)) return failed('rate_limited');
    const reservation = await this.reserve({ chars: sent.length });
    if (!reservation) return failed('spend_cap');
    const t0 = this.now();
    const opts = { model, mode, speaker_gender } as const;
    try {
      const raw = await this.tr.translate(sent, CODE[source], CODE[target], opts);
      await this.commitR(reservation, this.tr.label(opts));
      const recorded = this.tr.provenance?.(sent, CODE[source], CODE[target], opts) ?? null;
      // A replayed result has no latency of its own (never show the historical provider latency as this request's).
      const latency_ms = recorded ? 0 : this.now() - t0;
      const out = normaliseItemNames(raw.trim(), this.cardOf(caseId));
      const guard = guardNumbers(sent, out);
      if (!guard.ok) return { ...failed('guard_number', { latency_ms }), detail: formatDetail('guard_number', null, guard.extra.join(', ')) };
      if (!out) return failed('empty', { latency_ms });
      const provenance: Provenance = recorded ? { ...recorded, match: this.matchKind(caseId, sent) } : liveProvenance('translation', model, mode);
      if (recorded) this.addFlow(caseId, out);
      return { ...base, status: 'ok', text: out, detail: null, category: 'ok', latency_ms, provenance };
    } catch (e) {
      this.releaseR(reservation);
      if (e instanceof NeedsKeyError) return failed('needs_key');
      const latency_ms = this.now() - t0;
      const kind = e instanceof ProviderError ? e.kind : 'unknown';
      const http = e instanceof ProviderError ? e.status : null;
      const category: TranslationCategory = kind === 'rate_limited' ? 'rate_limited' : kind === 'balance_exhausted' || kind === 'auth' ? 'service_account' : kind === 'request' ? 'service_refused' : 'no_response';
      // Logged for diagnosis: category, kind, HTTP status, attempts and the fetch cause code. Never a body or the key.
      this.log(`translate failed: category=${category} kind=${kind} http=${http ?? '-'} attempts=${e instanceof ProviderError ? e.attempts : '-'} ${e instanceof ProviderError && kind === 'network' ? e.message.replace(/^.*network error: /, 'cause=') : ''} latency_ms=${latency_ms}`.trim());
      return { ...failed(category, { http_status: http, latency_ms }), providerFault: true };
    }
  }

  /**
   * Lane T (DEC-360): the Telugu path, a mirror of translate() with Sarvam-Translate (formal) instead of Mayura: the same
   * vocative strip, per-case limit, spend reservation (committed on success, released on failure), item-name
   * normalisation, number guard (now reading Telugu digits and number words) and fail-closed outcomes. No recorded
   * provider exists for Telugu, so Sample mode has no Telugu (not_configured).
   */
  private async translateTelugu(caseId: string, text: string, source: Lang2, target: Lang2): Promise<TranslationOutcome> {
    const model = TELUGU_MODEL;
    const mode = TELUGU_MODE;
    const sent = stripVocative(text).trim() || text.trim();
    const base = { sent_text: sent, model, mode, http_status: null, providerFault: false, latency_ms: 0, provenance: null };
    const failed = (category: TranslationCategory, extra: Partial<TranslationOutcome> = {}): TranslationOutcome => ({ ...base, status: category === 'guard_number' ? 'rejected' : 'failed', text: null, category, detail: formatDetail(category, extra.http_status ?? null, null), ...extra });
    if (!sent) return failed('no_source');
    if (!this.te || this.recorded) return failed('not_configured');
    if (!this.limiter.hit(caseId)) return failed('rate_limited');
    const reservation = await this.reserve({ chars: sent.length });
    if (!reservation) return failed('spend_cap');
    const t0 = this.now();
    try {
      const raw = await this.te.translate(sent, CODE[source], CODE[target]);
      await this.commitR(reservation, this.te.label);
      const latency_ms = this.now() - t0;
      const out = normaliseItemNames(raw.trim(), this.cardOf(caseId));
      const guard = guardNumbers(sent, out);
      if (!guard.ok) return { ...failed('guard_number', { latency_ms }), detail: formatDetail('guard_number', null, guard.extra.join(', ')) };
      if (!out) return failed('empty', { latency_ms });
      return { ...base, status: 'ok', text: out, detail: null, category: 'ok', latency_ms, provenance: liveProvenance('translation', model, mode) };
    } catch (e) {
      this.releaseR(reservation);
      if (e instanceof NeedsKeyError) return failed('needs_key');
      const latency_ms = this.now() - t0;
      const kind = e instanceof ProviderError ? e.kind : 'unknown';
      const http = e instanceof ProviderError ? e.status : null;
      const category: TranslationCategory = kind === 'rate_limited' ? 'rate_limited' : kind === 'balance_exhausted' || kind === 'auth' ? 'service_account' : kind === 'request' ? 'service_refused' : 'no_response';
      this.log(`translate (te) failed: category=${category} kind=${kind} http=${http ?? '-'} latency_ms=${latency_ms}`);
      return { ...failed(category, { http_status: http, latency_ms }), providerFault: true };
    }
  }
}
