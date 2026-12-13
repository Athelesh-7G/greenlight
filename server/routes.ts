// HTTP API (B2). Every state-changing endpoint needs a client-generated command_id (400 MISSING_COMMAND_ID)
// and goes through Services.exec -> CaseStore (single writer, fsync before success). Bodies are strict:
// unknown fields such as a state or an approval are rejected. Errors are {code, message}.
import { createHash } from 'node:crypto';
import express, { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import type { Command } from '../src/engine/commands.ts';
import type { Provenance } from '../src/engine/provenance.ts';
import type { ExecuteResult } from '../src/ledger/case-store.ts';
import type { RateCard } from '../src/engine/rate-card.ts';
import { DOMAINS, type Domain } from '../src/understand/domain-pack.ts';
import type { CaseState } from '../src/engine/state.ts';
import { formatRupees } from '../src/render/numbers.ts';
import { labelIn, teluguReviewState } from '../src/render/telugu.ts';
import { buildExport, buildReceipt, ReceiptError } from '../src/render/receipt.ts';
import { caseStats } from '../src/render/case-stats.ts';
import { formatDetail, parseDetail, translationMessage } from '../src/render/translation-status.ts';
import { spokenUrgency } from '../src/understand/commands.ts';
import { customerLanguageAllowed, extractFindingsIn, MECHANIC_LANGUAGES, profileOf, type MechLang } from '../src/understand/mechanic-language.ts';
import { isRecordedKind } from '../src/understand/answer-meaning.ts';
import { parseCustomerIntent } from '../src/understand/intent.ts';
import { sourceDivergence } from '../src/understand/translation-risk.ts';
import { garageAccess, teluguOffer } from './config.ts';
import { clearSessionCookie, parseCookies, RateLimiter, safeEqual, setSessionCookie } from './security.ts';
import { hashSecret } from './sessions.ts';
import { newId, type Services } from './services.ts';
import { PREVIEW_TTL_MS, type Lang2 } from './speech.ts';
import { guidedDemoUrl, linkBaseFor } from './link-base.ts';
import { LIVE_CLIP, liveClipAudio } from './live-clip.ts';
import type { CaseListEntry, RateCardEntry } from './view-types.ts';
import { findingsFor } from './views.ts';
import { itemSpeech, readbackSpeech } from './spoken.ts';
import { sampleRoutes, scenarioIdOf } from './sample.ts';
import { type CommandEntry, VOICE_COMMAND_UNKNOWN, VOICE_COMMAND_UNKNOWN_MESSAGE, type VoiceRole } from './command-registry.ts';
import { registerVoiceRoutes, voiceSessionKey } from './voice-routes.ts';
import { CUSTOMER_COOKIE, GARAGE_COOKIE, makeGuards } from './guards.ts';

export { CUSTOMER_COOKIE, GARAGE_COOKIE } from './guards.ts';
const GARAGE_TTL_MS = 12 * 3_600_000;

const CommandIdField = z.string().regex(/^[A-Za-z0-9_:-]{1,128}$/);
const Paise = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);

function fail(res: Response, status: number, code: string, message: string, extra: Record<string, string> = {}): void {
  res.status(status).json({ code, message, ...extra });
}

const STATUS: Record<string, number> = {
  INVALID_COMMAND: 400,
  INVALID_MONEY: 400,
  INVALID_QTY: 400,
  UNKNOWN_KEY: 400,
  NO_CHANGE: 409,
  NOTHING_TO_SEND: 409,
  EMPTY_SELECTION: 400,
  DUPLICATE_ITEM: 400,
  UNKNOWN_ITEM: 404,
  CASE_NOT_FOUND: 404,
  RATE_CARD_UNAVAILABLE: 503,
  CASE_NOT_OPEN: 404,
  WRONG_CASE: 404,
  INVALID_CASE_ID: 404,
  STALE_VIEW: 409,
  SELECTION_NOT_ACTIVE: 409,
  VERSION_MISMATCH: 409,
  ITEM_STATE_INVALID: 409,
  NO_ACTIVE_LINK: 409,
  NEEDS_ATTENTION: 409,
  LEDGER_BROKEN: 423,
  LEDGER_WRITE_FAILED: 500,
  INTERNAL: 500,
};

function failExec(res: Response, r: Extract<ExecuteResult, { ok: false }>): void {
  fail(res, STATUS[r.code] ?? 400, r.code, r.message);
}

/** Validates a body: command_id first (MISSING_COMMAND_ID), then the strict shape (INVALID_REQUEST). */
/** DEC-303: tap-only routes (method, path below /api). Customer Decline has no route yet (D4); it stays tap-only. */
const TAP_ONLY_ROUTES: ReadonlyArray<readonly [string, RegExp]> = [
  ['POST', /^\/garage\/login$/],
  ['POST', /^\/garage\/logout$/],
  ['POST', /^\/cases\/[^/]+\/send$/],
  ['POST', /^\/cases\/[^/]+\/answers$/],
  ['POST', /^\/cases\/[^/]+\/link$/],
  ['DELETE', /^\/cases\/[^/]+\/link$/],
  ['DELETE', /^\/cases\/[^/]+$/],
  ['POST', /^\/me\/logout$/],
  ['POST', /^\/me\/confirm$/],
  ['POST', /^\/me\/selection$/],
  ['POST', /^\/me\/questions$/],
];

function body<T extends z.ZodRawShape>(req: Request, res: Response, shape: T, { needsCommand = true } = {}): (z.infer<z.ZodObject<T>> & { command_id: string }) | null {
  const raw: unknown = req.body ?? {};
  if (needsCommand && (typeof raw !== 'object' || raw === null || !('command_id' in raw))) {
    fail(res, 400, 'MISSING_COMMAND_ID', 'Every change needs a client-generated command_id');
    return null;
  }
  const schema = z.strictObject({ ...shape, command_id: needsCommand ? CommandIdField : CommandIdField.optional() });
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    fail(res, 400, 'INVALID_REQUEST', parsed.error.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; '));
    return null;
  }
  return parsed.data as z.infer<z.ZodObject<T>> & { command_id: string };
}

/**
 * Text to translate for an item's reason. DEC-57: with translation_source "transcribe", use the same item's phrase
 * from the parallel transcribe-mode transcript, matched by rate-card key, but only if the mechanic did not edit the
 * transcript (otherwise his corrections would be lost); otherwise his corrected codemix phrase.
 */
function reasonSource(state: CaseState, card: RateCard, item: { key: string; source_phrase: string | null; turn_id?: string | undefined }, mech: MechLang = 'ta'): { text: string; note: string | null } {
  const own = { text: item.source_phrase ?? '', note: null };
  const turn = item.turn_id ? state.turns[item.turn_id] : undefined;
  // B4 fix 2: a typed turn (or any turn without a transcribe result) translates his corrected text directly.
  if (turn && !turn.translation_source_text) return { ...own, note: turn.input === 'typed' ? 'typed turn: corrected text' : 'no transcribe text: corrected text' };
  if (!turn?.translation_source_text) return own;
  if (turn.original_transcript !== turn.corrected_transcript) return { ...own, note: 'codemix used: transcript was corrected' };
  const alt = extractFindingsIn(turn.translation_source_text, card, mech).findings.find((f) => f.key === item.key);
  if (!alt) return { ...own, note: 'codemix used: item not found in transcribe-mode text' };
  // Finale Phase 2 (A3a, DEC-172): the hidden transcribe-mode phrase is used only while it agrees with the phrase Selvam
  // reviewed (word count and numbers); otherwise his reviewed words are what gets translated.
  const div = sourceDivergence(own.text, alt.source_phrase);
  return div ? { ...own, note: `codemix used: transcribe-mode text diverged (${div})` } : { text: alt.source_phrase, note: 'from transcribe-mode transcript' };
}
/** Runs fn over items with at most `limit` in flight, keeping the order of results (B4 fix 4). */
export async function mapLimit<T, R>(items: readonly T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

const REASON_CONCURRENCY = 3;

function caseIdFor(commandId: string, domain: Domain = 'garage'): string {
  const hex = createHash('sha256').update(`case:${commandId}`).digest('hex').slice(0, 15);
  return domain === 'ro' ? `ro-${hex}` : `c${hex}`;
}

export function apiRoutes(s: Services): Router {
  const r = Router();
  // DEC-203 (D4): the optional `source` a voice-run request may carry. Only 'stt', only on the seven routes that use
  // it, and only with GL_VOICE=1; with the flag off any `source` is rejected (byte-identical to before).
  const voiceSource = s.config.voice ? z.literal('stt').optional() : z.undefined().optional();
  // DEC-304: a voice-sourced action cites the commandId its command clip was registered under (flag off: refused).
  const voiceCommandId = s.config.voice ? z.string().min(1).max(64).optional() : z.undefined().optional();
  const guards = makeGuards(s);
  if (s.config.voice) {
    // DEC-303 (tap-only policy v2): these never act by voice. Any `source` on them is refused up front with one clear
    // code; the routes still work for taps. Flag off: the strict bodies reject it exactly as before.
    r.use((req, res, next) => {
      const b: unknown = req.body;
      const hasSource = typeof b === 'object' && b !== null && Object.hasOwn(b, 'source');
      if (hasSource && TAP_ONLY_ROUTES.some(([m, re]) => m === req.method && re.test(req.path))) {
        return fail(res, 400, 'VOICE_TAP_ONLY', 'This is a tap, not a voice action. Voice can point at it; your tap does it.');
      }
      next();
    });
    registerVoiceRoutes(r, s, guards);
  }
  const nowMs = () => s.now().getTime();
  // DEC-231: POST /api/cases takes `domain` only with GL_DOMAIN_RO=1 (strict body: without the flag it is rejected,
  // so the route is unchanged); 'garage' is the default.
  const domainField = s.config.domainRo ? { domain: z.enum(DOMAINS).optional() } : {};
  /** DEC-230: a case whose domain card cannot be loaded fails visibly (503), never with another domain's card. */
  const cardReady = (res: Response, caseId: string): boolean => {
    try {
      s.cardFor(caseId);
      return true;
    } catch (e) {
      fail(res, 503, 'RATE_CARD_UNAVAILABLE', e instanceof Error ? e.message : 'This case\'s rate card could not be loaded');
      return false;
    }
  };
  const loginLimiter = new RateLimiter(5, 60_000, nowMs);
  const customerWrites = new RateLimiter(30, 60_000, nowMs);
  const receiptReads = new RateLimiter(30, 60_000, nowMs);

  /** B4: the Decision Receipt, recomputed from the ledger on every request (never cached, never stored). */
  const sendReceipt = (res: Response, caseId: string, limitKey: string, download: boolean): void => {
    if (!receiptReads.hit(limitKey)) return fail(res, 429, 'RATE_LIMITED', 'Too many requests. Wait a moment and try again.');
    res.setHeader('Cache-Control', 'no-store');
    const v = s.store.get(caseId)!;
    if (v.integrity !== 'OK') return fail(res, 423, 'LEDGER_BROKEN', 'This case is in read-only recovery; no receipt can be made.');
    try {
      const now = s.now().toISOString();
      if (!download) {
        const receipt = buildReceipt(v.lines, s.cardFor(caseId), now);
        // DEC-321: additive; the signed-head status of this case (origin only), never the key itself.
        void s.signer.status(caseId, v.lines).then((signature) => res.json({ receipt, signature }), () => res.json({ receipt }));
        return;
      }
      const file = buildExport(v.lines, s.cardFor(caseId), now);
      res.setHeader('Content-Disposition', `attachment; filename="greenlight-record-${file.receipt.case_short_id.replace(/[^A-Za-z0-9_-]/g, '')}.json"`);
      res.type('application/json').send(`${JSON.stringify(file, null, 2)}\n`);
    } catch (err) {
      if (err instanceof ReceiptError && err.code === 'NO_CONFIRMATION') return fail(res, 409, 'NO_CONFIRMATION', 'Nothing has been confirmed yet. The receipt appears after the customer taps Confirm.');
      throw err;
    }
  };

  const cookies = (req: Request) => parseCookies(req.headers.cookie);
  // Shared with voice-routes.ts (server/guards.ts): one definition of each guard.
  const { customerSession, requireGarage } = guards;

  /**
   * DEC-304: a voice-sourced request (source 'stt') must cite a commandId that the command-audio route registered for
   * this session and role. Returns null when the request is not voice-sourced, false when it was refused (response sent).
   */
  const voiceCommand = (req: Request, res: Response, b: { source?: 'stt' | undefined; commandId?: string | undefined }, role: VoiceRole, caseId: string): { id: string; entry: CommandEntry } | null | false => {
    if (!b.source) {
      if (b.commandId === undefined) return null;
      fail(res, 400, 'VOICE_SOURCE_REQUIRED', 'A commandId comes only with a voice action (source stt).');
      return false;
    }
    const entry = s.commands.lookup(b.commandId, voiceSessionKey(req, role, caseId, guards), role);
    if (!entry) {
      fail(res, 409, VOICE_COMMAND_UNKNOWN, VOICE_COMMAND_UNKNOWN_MESSAGE);
      return false;
    }
    return { id: b.commandId!, entry };
  };

  /**
   * DEC-300: urgency by voice. The urgency word is taken from the REGISTERED transcript (never from the request body),
   * must match the urgency asked for, and the transcript is recorded first as an ordinary mechanic turn (MECHANIC_TURN,
   * source stt, turn_id vc-<commandId>; once per command). The engine then checks the word against that turn (GL-10).
   */
  const commandUrgency = async (res: Response, caseId: string, vc: { id: string; entry: CommandEntry }, urgency: 'urgent' | 'can_wait'): Promise<{ urgency_source_phrase: string; urgency_turn_id: string } | false> => {
    const spoken = spokenUrgency(vc.entry.transcript);
    const mech = s.mechLangOf(caseId);
    if (!spoken || spoken.urgency !== urgency) {
      fail(res, 409, 'VOICE_URGENCY_NOT_SAID', mech === 'hi' ? 'Say the urgency in the same command (for example "तुरंत" or "बाद में"), or tap it.' : mech === 'en' ? 'Say the urgency in the same command (for example "urgent" or "later"), or tap it.' : 'Say the urgency in the same command (for example "அவசரம்" or "அப்புறம்"), or tap it.');
      return false;
    }
    const turnId = `vc-${vc.id}`;
    if (!s.store.get(caseId)!.state.turns[turnId]) {
      // DEC-386: the command turn carries the case's mechanic language (Tamil: no field, the same command as before).
      // DEC-397: the engine's turn language is 'ta' | 'hi' only, so an English turn also carries no field; the server
      // reads every turn of an English case as English (views.ts findingsFor).
      const r = await s.exec(caseId, { command_id: `vc-turn-${vc.id}`, case_id: caseId, type: 'record_turn', actor: 'mechanic', source: 'stt', turn_id: turnId, ...(mech === 'hi' ? { language: mech } : {}), original_transcript: vc.entry.transcript, corrected_transcript: vc.entry.transcript, provider: 'stt' });
      if (!r.ok) {
        failExec(res, r);
        return false;
      }
    }
    return { urgency_source_phrase: spoken.phrase, urgency_turn_id: turnId };
  };

  r.get('/garage/status', (req, res) => {
    const access = garageAccess(s.config);
    const sess = s.sessions.lookup(cookies(req)[GARAGE_COOKIE], 'garage');
    const sample = sess?.case_id && s.isSampleCase(sess.case_id) ? sess.case_id : null;
    // Finale Phase 1: the Live garage screen's options (fix 7 recorded clip, fix 10 Guided shortcut); flags only.
    res.json({ login_required: access !== 'open' && !sample, logged_in: access === 'open' || sess !== null, configured: access !== 'misconfigured', sample_case: sample, live_clip: s.config.liveClip && s.config.mode === 'live', sample_enabled: s.config.sampleEnabled, guided_url: s.config.mode === 'live' && s.config.sampleEnabled ? guidedDemoUrl(req.protocol, req.get('host'), s.config.port) : null });
  });

  r.use('/sample', sampleRoutes(s, { garage: GARAGE_COOKIE, customer: CUSTOMER_COOKIE }));

  r.post('/garage/login', async (req, res) => {
    if (!loginLimiter.hit(req.ip ?? 'unknown')) return fail(res, 429, 'RATE_LIMITED', 'Too many attempts. Wait a minute and try again.');
    const access = garageAccess(s.config);
    if (access === 'misconfigured') return fail(res, 503, 'PASSCODE_NOT_CONFIGURED', 'GARAGE_PASSCODE is not set on the server.');
    const b = body(req, res, { passcode: z.string().max(200) }, { needsCommand: false });
    if (!b) return;
    if (access === 'passcode' && !safeEqual(b.passcode, s.config.garagePasscode)) return fail(res, 401, 'BAD_PASSCODE', 'That passcode is not right.');
    const raw = await s.sessions.create('garage', GARAGE_TTL_MS);
    setSessionCookie(req, res, GARAGE_COOKIE, raw, GARAGE_TTL_MS);
    res.json({ ok: true });
  });

  r.post('/garage/logout', async (req, res) => {
    const raw = cookies(req)[GARAGE_COOKIE];
    if (raw) await s.sessions.revoke(raw);
    clearSessionCookie(req, res, GARAGE_COOKIE);
    res.json({ ok: true });
  });

  // ---------------- customer ----------------
  const c = Router();
  c.use((req, res, next) => {
    const sess = customerSession(req);
    if (!sess) return fail(res, 401, 'NO_SESSION', 'This link is no longer valid. Please ask the garage for a new link.');
    res.locals['caseId'] = sess.case_id;
    if (!cardReady(res, sess.case_id)) return;
    res.locals['sessionHash'] = hashSecret(sess.raw);
    next();
  });
  const caseOf = (res: Response) => String(res.locals['caseId']);
  const writeLimit = (res: Response): boolean => {
    if (customerWrites.hit(String(res.locals['sessionHash']))) return true;
    fail(res, 429, 'RATE_LIMITED', 'Too many requests. Wait a moment and try again.');
    return false;
  };
  const runC = async (res: Response, command: Command) => {
    const id = caseOf(res);
    const result = await s.exec(id, command);
    if (!result.ok) return failExec(res, result);
    res.json({ ok: true, duplicate: result.duplicate, view: s.customerViewFor(id) });
  };

  c.get('/', (_req, res) => {
    res.json({ view: s.customerViewFor(caseOf(res)) });
  });

  c.post('/budget', async (req, res) => {
    if (!writeLimit(res)) return;
    const b = body(req, res, { amount_paise: z.number(), source: voiceSource, commandId: voiceCommandId });
    if (!b) return;
    if (voiceCommand(req, res, b, 'customer', caseOf(res)) === false) return;
    // B3 fix 2: the same amount again (for example a repeated tap) is a no-op: current view, no ledger line.
    const st = s.store.get(caseOf(res))?.state;
    if (st?.commands[b.command_id]) return res.json({ ok: true, duplicate: true, view: s.customerViewFor(caseOf(res)) });
    if (st?.budget_paise === b.amount_paise) return res.json({ ok: true, duplicate: false, unchanged: true, view: s.customerViewFor(caseOf(res)) });
    await runC(res, { command_id: b.command_id, case_id: caseOf(res), type: 'set_budget', actor: 'customer', source: b.source ?? 'tap', budget_paise: b.amount_paise });
  });

  c.post('/selection', async (req, res) => {
    if (!writeLimit(res)) return;
    const b = body(req, res, { item_ids: z.array(z.string().min(1).max(128)).max(20), deferred_item_ids: z.array(z.string().min(1).max(128)).max(20), basis: z.enum(['taps', 'speech']).optional() });
    if (!b) return;
    await runC(res, { command_id: b.command_id, case_id: caseOf(res), type: 'propose_selection', actor: 'customer', source: 'tap', item_ids: b.item_ids, deferred_item_ids: b.deferred_item_ids, ...(b.basis ? { basis: b.basis } : {}) });
  });

  c.post('/confirm', async (req, res) => {
    if (!writeLimit(res)) return;
    const b = body(req, res, { selection_id: z.string().min(1).max(128), expected_total_paise: Paise });
    if (!b) return;
    await runC(res, { command_id: b.command_id, case_id: caseOf(res), type: 'customer_confirm', actor: 'customer', source: 'tap', expected_selection_id: b.selection_id, expected_total_paise: b.expected_total_paise });
  });

  c.post('/logout', async (req, res) => {
    const raw = cookies(req)[CUSTOMER_COOKIE];
    if (raw) await s.sessions.revoke(raw);
    clearSessionCookie(req, res, CUSTOMER_COOKIE);
    res.json({ ok: true });
  });

  c.get('/stream', (req, res) => {
    const id = caseOf(res);
    const sessionHash = String(res.locals['sessionHash']);
    s.hub.open(req, res, {
      caseId: id,
      role: 'customer',
      sessionHash,
      render: () => (s.sessions.lookup(cookies(req)[CUSTOMER_COOKIE], 'customer') ? s.customerViewFor(id) : null),
    });
  });

  c.get('/selection/:selection_id/audio', async (req, res) => {
    const id = caseOf(res);
    const v = s.store.get(id)!;
    const sel = v.state.selections[String(req.params['selection_id'])];
    if (!sel) return fail(res, 404, 'NOT_FOUND', 'No such selection');
    if (sel.status !== 'ACTIVE') return fail(res, 409, 'SELECTION_NOT_ACTIVE', 'This selection is no longer current');
    const lang = v.state.customer_language;
    const text = readbackSpeech(v.state, sel, s.cardFor(id));
    const out = await s.audioFor(id).get(id, lang, text);
    if (!out.ok) {
      if (out.providerFault) {
        // GL-8: journal the fault; it changes no item or selection.
        await s.exec(id, { command_id: `fault-${newId()}`, type: 'provider_fault', actor: 'system', source: 'system', provider: 'tts', stage: 'readback_tts', status: out.status, message: out.code });
      }
      return fail(res, out.status, out.code, out.message);
    }
    sendAudio(req, res, out.audio);
  });

  // ---- B3: customer speech. Nothing here changes state except the explicit tap routes above. ----
  const raw = express.raw({ type: () => true, limit: s.speech.config.max_upload_bytes });
  const audioHeaders = (req: Request, res: Response): { commandId: string; durationMs: number; mime: string } | null => {
    const commandId = String(req.get('x-command-id') ?? '');
    if (!commandId) {
      fail(res, 400, 'MISSING_COMMAND_ID', 'Every upload needs an X-Command-Id header', { category: 'invalid_upload' });
      return null;
    }
    if (!CommandIdField.safeParse(commandId).success) {
      fail(res, 400, 'INVALID_REQUEST', 'Bad X-Command-Id', { category: 'invalid_upload' });
      return null;
    }
    const durationMs = Number(req.get('x-duration-ms') ?? '0');
    const mime = String(req.get('content-type') ?? 'application/octet-stream');
    if (!/^audio\//.test(mime)) {
      fail(res, 415, 'UNSUPPORTED_MEDIA', 'This recording format is not supported. Use a current browser, or type instead.', { category: 'unsupported_format' });
      return null;
    }
    return { commandId, durationMs, mime };
  };

  const describeIntent = (state: CaseState, text: string) => {
    const card = s.cardFor(state.case_id ?? '');
    const intent = parseCustomerIntent(text, card);
    if (intent.kind === 'budget') return { kind: 'budget' as const, amount_paise: intent.amount_paise, amount_display: formatRupees(intent.amount_paise) };
    if (intent.kind === 'selection') {
      const byKey = (k: string) => state.item_order.map((id) => state.items[id]!).find((i) => i.key === k && (i.state === 'SENT' || i.state === 'REAUTH_REQUIRED'));
      const pick = (keys: readonly string[]) => keys.map(byKey).filter((i): i is NonNullable<typeof i> => i !== undefined);
      const chosen = pick(intent.keys);
      const later = pick(intent.deferred_keys).filter((i) => !chosen.includes(i));
      if (chosen.length === 0) return { kind: 'unclear' as const, reason: 'no_selectable_items' };
      const lang = state.customer_language;
      return {
        kind: 'selection' as const,
        item_ids: chosen.map((i) => i.item_id),
        deferred_item_ids: later.map((i) => i.item_id),
        labels: chosen.map((i) => labelOf(card, i.key, lang)),
        labels_en: chosen.map((i) => labelOf(card, i.key, 'en')),
        deferred_labels: later.map((i) => labelOf(card, i.key, lang)),
        deferred_labels_en: later.map((i) => labelOf(card, i.key, 'en')),
      };
    }
    return intent;
  };
  const labelOf = (card: RateCard, key: string, lang: CaseState['customer_language']) => labelIn(card, key, lang).replace(/\s*\(.*\)$/, '');

  c.post('/turns/audio', raw, async (req, res) => {
    if (!writeLimit(res)) return;
    const h = audioHeaders(req, res);
    if (!h) return;
    const id = caseOf(res);
    const state = s.store.get(id)!.state;
    const lang = (state.customer_language === 'ta' ? 'hi' : state.customer_language) as Lang2;
    const audio = Buffer.isBuffer(req.body) ? new Uint8Array(req.body) : new Uint8Array();
    const out = await s.speechFor(id).transcribe(id, h.commandId, 'customer', lang, audio, h.mime, h.durationMs);
    if (!out.ok) {
      if (out.providerFault) await s.exec(id, { command_id: `fault-${newId()}`, type: 'provider_fault', actor: 'system', source: 'system', provider: 'stt', stage: 'customer_stt', status: out.status, message: out.code });
      return fail(res, out.status, out.code, out.message, { category: out.category });
    }
    const intent = describeIntent(state, out.transcript);
    if (intent.kind === 'confirm_like') {
      // GL-2: a spoken yes/no is journalled as evidence only; it never confirms anything.
      const no = /नहीं|नही|\bno\b/i.test(out.transcript);
      await s.exec(id, { command_id: `hint-${h.commandId}`, type: 'spoken_hint', actor: 'customer', source: 'stt', provider: 'stt', language: lang, transcript: out.transcript, hint: no ? 'no' : 'yes' });
    }
    res.json({ ok: true, draft_id: h.commandId, transcript: out.transcript, intent, provenance: out.provenance });
  });

  c.post('/understand', (req, res) => {
    if (!writeLimit(res)) return;
    const b = body(req, res, { text: z.string().max(2000) }, { needsCommand: false });
    if (!b) return;
    res.json({ ok: true, intent: describeIntent(s.store.get(caseOf(res))!.state, b.text) });
  });

  c.post('/questions', async (req, res) => {
    if (!writeLimit(res)) return;
    const b = body(req, res, { text: z.string().trim().min(1).max(2000), draft_id: CommandIdField.optional(), source: voiceSource });
    if (!b) return;
    // DEC-303: sending a question is a tap (the ASK_QUESTION source still says whether its text was a speech draft).
    if (b.source) return fail(res, 400, 'VOICE_TAP_ONLY', 'This is a tap, not a voice action. Voice can point at it; your tap does it.');
    const id = caseOf(res);
    const state = s.store.get(id)!.state;
    if (state.commands[b.command_id]) return res.json({ ok: true, duplicate: true, view: s.customerViewFor(id) });
    const lang = (state.customer_language === 'ta' ? 'hi' : state.customer_language) as Lang2;
    const draft = b.draft_id ? s.speechFor(id).draft(id, b.draft_id) : undefined;
    const mech = s.mechLangOf(id);
    const tr = await s.speechFor(id).translate(id, b.text, lang, mech);
    const provenance = [...(draft?.provenance.filter((p) => p.stage === 'stt') ?? []), ...(tr.provenance ? [tr.provenance] : [])];
    if (tr.providerFault) await s.exec(id, { command_id: `fault-${newId()}`, type: 'provider_fault', actor: 'system', source: 'system', provider: 'translate', stage: 'question_translate', status: null, message: tr.detail ?? 'failed' });
    await runC(res, {
      command_id: b.command_id,
      case_id: id,
      type: 'ask_question',
      actor: 'customer',
      source: draft ? 'stt' : 'typed',
      language: lang,
      text: b.text,
      ...(draft ? { original_transcript: draft.transcript } : {}),
      translated_text: tr.text,
      target_language: mech,
      translation_status: tr.status,
      ...(provenance.length > 0 ? { provenance } : {}),
    });
  });

  const sendSpeech = async (req: Request, res: Response, caseId: string, text: string) => {
    const lang = s.store.get(caseId)!.state.customer_language;
    const out = await s.audioFor(caseId).get(caseId, lang, text);
    if (!out.ok) {
      if (out.providerFault) await s.exec(caseId, { command_id: `fault-${newId()}`, type: 'provider_fault', actor: 'system', source: 'system', provider: 'tts', stage: 'tts', status: out.status, message: out.code });
      return fail(res, out.status, out.code, out.message);
    }
    sendAudio(req, res, out.audio);
  };

  c.get('/audio/item/:item_id', async (req, res) => {
    const id = caseOf(res);
    const state = s.store.get(id)!.state;
    const item = state.items[String(req.params['item_id'])];
    if (!item || item.state === 'PROPOSED' || item.state === 'REMOVED') return fail(res, 404, 'NOT_FOUND', 'No such item');
    await sendSpeech(req, res, id, itemSpeech(state, item, s.cardFor(id)));
  });

  c.get('/audio/answer/:answer_id', async (req, res) => {
    const id = caseOf(res);
    // GL-18: only an ANSWER_SENT (sent by the mechanic after correcting the Tamil) can be spoken.
    const answer = s.store.get(id)!.state.evidence.qa.find((q) => q.kind === 'answer' && q.event_id === String(req.params['answer_id']));
    if (!answer?.translated_text) return fail(res, 404, 'NOT_FOUND', 'No such answer');
    await sendSpeech(req, res, id, answer.translated_text);
  });

  /** B6: a recorded customer line (synthetic customer voice) through the same transcription and intent path. */
  c.post('/sample/line', async (req, res) => {
    if (!writeLimit(res)) return;
    const id = caseOf(res);
    if (!s.isSampleCase(id) || !s.library) return fail(res, 404, 'NOT_FOUND', 'No such API route');
    const b = body(req, res, { line_id: z.enum(['question', 'budget', 'selection']) });
    if (!b) return;
    const sc = s.scenarios.find((x) => x.id === scenarioIdOf(id));
    const line = sc?.customer_lines.find((l) => l.line_id === b.line_id);
    const clip = line ? s.library.clip(line.clip_id) : undefined;
    if (!line || !clip) return fail(res, 404, 'NO_CLIP', 'No such recorded line');
    const state = s.store.get(id)!.state;
    const lang = (state.customer_language === 'ta' ? 'hi' : state.customer_language) as Lang2;
    const out = await s.speechFor(id).transcribe(id, b.command_id, 'customer', lang, { sha256: clip.audio_sha256 }, clip.mime, clip.duration_ms);
    if (!out.ok) return fail(res, out.status, out.code, out.message);
    res.json({ ok: true, draft_id: b.command_id, transcript: out.transcript, intent: describeIntent(state, out.transcript), provenance: out.provenance });
  });

  /** B7: retry a failed English gloss (display aid only: no ledger event, no effect on any decision). */
  c.post('/gloss/retry', (req, res) => {
    if (!writeLimit(res)) return;
    const b = body(req, res, { hash: z.string().regex(/^[0-9a-f]{32}$/) }, { needsCommand: false });
    if (!b) return;
    if (!s.gloss || !s.gloss.retry(caseOf(res), b.hash)) return fail(res, 404, 'NOT_FOUND', 'No such English gloss');
    res.json({ ok: true });
  });

  c.get('/receipt', (_req, res) => sendReceipt(res, caseOf(res), String(res.locals['sessionHash']), false));
  c.get('/receipt.json', (_req, res) => sendReceipt(res, caseOf(res), String(res.locals['sessionHash']), true));

  r.use('/me', c);

  // ---------------- mechanic ----------------
  const g = Router();
  g.use(requireGarage);

  g.get('/rate-card', (req, res) => {
    // DEC-230: ?case_id= gives that case's domain card ("ro-" = RO); without it, the garage card (as before).
    const caseId = typeof req.query['case_id'] === 'string' ? req.query['case_id'] : '';
    if (caseId && !cardReady(res, caseId)) return;
    const card = caseId ? s.cardFor(caseId) : s.rateCard;
    // DEC-387: a Hindi-speaking mechanic's case also gets the Hindi labels and aliases (for its Hindi workspace).
    const hi = caseId !== '' && s.mechLangOf(caseId) === 'hi';
    const entries: RateCardEntry[] = card.items.map((i) => ({ key: i.key, label_en: i.labels.en, label_ta: i.labels.ta, ...(hi ? { label_hi: i.labels.hi, aliases_hi: i.aliases_hi ?? [] } : {}), unit_price_paise: i.unit_price_paise, price_display: formatRupees(i.unit_price_paise), aliases: i.aliases }));
    res.json({ label: card.label, items: entries });
  });

  g.get('/cases', (_req, res) => {
    const scopedCase = res.locals['scopedCase'] as string | undefined;
    const cases: CaseListEntry[] = s.store
      .caseIds()
      .filter((id) => !scopedCase || id === scopedCase)
      .map((id) => {
        const v = s.store.get(id)!;
        return { case_id: id, vehicle_label: v.state.vehicle_label, opened_at: v.state.opened_at ?? v.lines[0]?.event.at ?? null, items: v.state.item_order.filter((i) => v.state.items[i]?.state !== 'REMOVED').length, integrity: v.integrity };
      })
      .sort((a, b) => (b.opened_at ?? '').localeCompare(a.opened_at ?? ''));
    res.json({ cases });
  });

  g.post('/cases', async (req, res) => {
    // Lane T (DEC-367): 'te' is accepted only when the review gate offers Telugu (otherwise rejected as before).
    const te = teluguOffer(s.config, teluguReviewState().complete) !== 'off';
    const b = body(req, res, { vehicle_label: z.string().trim().min(1).max(80), customer_language: te ? z.enum(['hi', 'en', 'te']) : z.enum(['hi', 'en']), customer_name: z.string().trim().min(1).max(60).optional(), customer_name_ta: z.string().trim().min(1).max(60).optional(), mechanic_language: z.enum(MECHANIC_LANGUAGES).optional(), ...domainField });
    if (!b) return;
    // DEC-231: the server picks the ID prefix from the domain; the domain is fixed for the case's life.
    const domain = 'domain' in b && b.domain === 'ro' ? 'ro' : 'garage';
    const caseId = caseIdFor(b.command_id, domain);
    // DEC-386: the mechanic's language is chosen here, once, and stored outside the engine. Hindi is garage only.
    // DEC-397: English (garage and RO). The customer language must be in the pair matrix (CUSTOMER_LANGUAGES_FOR):
    // Tamil -> Hindi, English, Telugu; Hindi -> English, Telugu; English -> Hindi, Telugu. Never the same language.
    const mech: MechLang = b.mechanic_language ?? 'ta';
    const mechName = profileOf(mech).nameEn;
    if (mech === 'hi' && domain !== 'garage') return fail(res, 400, 'MECHANIC_LANGUAGE_UNAVAILABLE', 'A Hindi-speaking mechanic is available for the two-wheeler garage only.');
    if (mech !== 'ta' && s.isSampleCase(caseId)) return fail(res, 400, 'MECHANIC_LANGUAGE_UNAVAILABLE', `The Guided demo replays a Tamil-speaking mechanic; a ${mechName}-speaking mechanic needs Live mode.`);
    if (b.customer_language === mech) return fail(res, 400, 'SAME_LANGUAGE', mech === 'hi' ? 'The mechanic and the customer both speak Hindi. Choose English or Telugu for the customer.' : 'The mechanic and the customer both speak English. Choose Hindi or Telugu for the customer.');
    if (!customerLanguageAllowed(mech, b.customer_language)) return fail(res, 400, 'LANGUAGE_PAIR_UNAVAILABLE', `A ${mechName}-speaking mechanic cannot be paired with this customer language.`);
    const fresh = !s.store.get(caseId);
    if (fresh && mech !== 'ta') await s.mechanicLanguage.set(caseId, mech);
    const result = await s.exec(caseId, {
      command_id: b.command_id,
      type: 'open_case',
      actor: 'mechanic',
      source: 'tap',
      case_id: caseId,
      vehicle_label: b.vehicle_label,
      customer_language: b.customer_language,
      ...(b.customer_name ? { customer_name: b.customer_name } : {}),
      ...(b.customer_name_ta ? { customer_name_ta: b.customer_name_ta } : {}),
    });
    if (!result.ok) {
      if (fresh && !s.store.get(caseId)) await s.mechanicLanguage.remove(caseId);
      return failExec(res, result);
    }
    res.status(result.duplicate ? 200 : 201).json({ ok: true, duplicate: result.duplicate, case_id: caseId, view: s.mechanicViewFor(caseId) });
  });

  const withCase = (req: Request, res: Response): string | null => {
    const id = String(req.params['id'] ?? '');
    if (!s.store.get(id)) {
      fail(res, 404, 'CASE_NOT_FOUND', 'No such case');
      return null;
    }
    if (!cardReady(res, id)) return null;
    return id;
  };

  const run = async (res: Response, caseId: string, command: Command, extra: Record<string, unknown> = {}) => {
    const result = await s.exec(caseId, command);
    if (!result.ok) return failExec(res, result);
    res.json({ ok: true, duplicate: result.duplicate, ...extra, view: s.mechanicViewFor(caseId) });
  };

  g.get('/cases/:id', (req, res) => {
    const id = withCase(req, res);
    if (id) res.json({ view: s.mechanicViewFor(id) });
  });

  g.get('/cases/:id/receipt', (req, res) => {
    const id = withCase(req, res);
    if (id) sendReceipt(res, id, `garage:${req.ip ?? 'unknown'}`, false);
  });
  g.get('/cases/:id/receipt.json', (req, res) => {
    const id = withCase(req, res);
    if (id) sendReceipt(res, id, `garage:${req.ip ?? 'unknown'}`, true);
  });

  // taps-and-stats Task D: read-only figures from this case's ledger (no write, no schema change, no spend data).
  g.get('/cases/:id/stats', (req, res) => {
    const id = withCase(req, res);
    if (!id) return;
    res.setHeader('Cache-Control', 'no-store');
    res.json({ stats: caseStats(s.store.get(id)!.lines) });
  });

  g.post('/cases/:id/items', async (req, res) => {
    const id = withCase(req, res);
    if (!id) return;
    const b = body(req, res, { key: z.string().min(1).max(64), qty: z.number(), urgency: z.enum(['urgent', 'can_wait', 'unspecified']), source: voiceSource, commandId: voiceCommandId });
    if (!b) return;
    const vc = voiceCommand(req, res, b, 'mechanic', id);
    if (vc === false) return;
    const urg = vc && b.urgency !== 'unspecified' ? await commandUrgency(res, id, vc, b.urgency) : null;
    if (urg === false) return;
    await run(res, id, { command_id: b.command_id, case_id: id, type: 'propose_item', actor: 'mechanic', source: b.source ?? 'tap', key: b.key, qty: b.qty, item_origin: 'mechanic_manual', urgency: b.urgency, ...(urg ?? {}) });
  });

  g.patch('/cases/:id/items/:item_id', async (req, res) => {
    const id = withCase(req, res);
    if (!id) return;
    const b = body(req, res, { qty: z.number().optional(), unit_price_paise: z.number().optional(), urgency: z.enum(['urgent', 'can_wait', 'unspecified']).optional(), expected_version: z.number().int().optional(), source: voiceSource, commandId: voiceCommandId });
    if (!b) return;
    // GL-6 (unchanged, DEC-302): a price is never spoken. Voice may change the quantity and, from the command's own
    // words, the urgency (DEC-300).
    if (b.source && (b.unit_price_paise !== undefined || (b.qty === undefined && b.urgency === undefined))) return fail(res, 400, 'VOICE_QTY_ONLY', 'Voice can change the quantity or the urgency; a price is typed.');
    const vc = voiceCommand(req, res, b, 'mechanic', id);
    if (vc === false) return;
    const urg = vc && b.urgency !== undefined && b.urgency !== 'unspecified' ? await commandUrgency(res, id, vc, b.urgency) : null;
    if (urg === false) return;
    const changes = { ...(b.qty === undefined ? {} : { qty: b.qty }), ...(b.unit_price_paise === undefined ? {} : { unit_price_paise: b.unit_price_paise }), ...(b.urgency === undefined ? {} : { urgency: b.urgency }), ...(urg ?? {}) };
    await run(res, id, {
      command_id: b.command_id,
      case_id: id,
      type: 'edit_item',
      actor: 'mechanic',
      source: b.source ?? 'typed',
      item_id: String(req.params['item_id']),
      changes,
      ...(b.expected_version === undefined ? {} : { expected_version: b.expected_version }),
    });
  });

  g.delete('/cases/:id/items/:item_id', async (req, res) => {
    const id = withCase(req, res);
    if (!id) return;
    const b = body(req, res, { source: voiceSource, commandId: voiceCommandId });
    if (!b) return;
    // DEC-301: removal may be spoken (source stt, with its commandId).
    if (voiceCommand(req, res, b, 'mechanic', id) === false) return;
    await run(res, id, { command_id: b.command_id, case_id: id, type: 'remove_item', actor: 'mechanic', source: b.source ?? 'tap', item_id: String(req.params['item_id']) });
  });

  g.post('/cases/:id/send', async (req, res) => {
    const id = withCase(req, res);
    if (!id) return;
    const b = body(req, res, { item_ids: z.array(z.string().min(1).max(128)).optional() });
    if (!b) return;
    const state = s.store.get(id)!.state;
    if (state.commands[b.command_id]) return res.json({ ok: true, duplicate: true, view: s.mechanicViewFor(id) });
    // DEC-58: nothing is sent while a finding is still pending or needs attention (never dropped silently).
    const mech = s.mechLangOf(id);
    const unresolved = findingsFor(state, s.cardFor(id), s.store.get(id)!.lines, mech).filter((f) => f.status === 'pending');
    if (unresolved.length > 0) return fail(res, 409, 'NEEDS_ATTENTION', `${unresolved.length} finding(s) still need a decision: accept, map or dismiss each one before sending.`);
    const ids = b.item_ids ?? state.item_order.filter((x) => state.items[x]?.state === 'PROPOSED');
    // Translate each item's reason (Selvam's own words) before the items become visible (DEC-56).
    const lang = state.customer_language;
    const toTranslate = ids.map((x) => state.items[x]).filter((i): i is NonNullable<typeof i> => !!i && i.state === 'PROPOSED' && !!i.source_phrase && state.reasons[i.item_id]?.status !== 'ok');
    const outcomes = await mapLimit(toTranslate, REASON_CONCURRENCY, async (item) => {
      const src = reasonSource(state, s.cardFor(id), item, mech);
      return { item, src, tr: await s.speechFor(id).translate(id, src.text, mech, lang === 'ta' ? 'ta' : lang) };
    });
    let n = 0;
    for (const { item, src, tr } of outcomes) {
      n += 1;
      await s.exec(id, {
        command_id: `${b.command_id}-r${n}`,
        type: 'record_reason_translation',
        actor: 'system',
        source: 'translation',
        item_id: item.item_id,
        source_text: item.source_phrase!,
        sent_text: tr.sent_text,
        translated_text: tr.text,
        target_language: lang,
        status: tr.status,
        detail: [tr.detail, src.note].filter(Boolean).join('; ') || null,
        model: tr.model,
        mode: tr.mode,
        latency_ms: tr.latency_ms,
        ...(tr.provenance ? { provenance: [tr.provenance] } : {}),
      });
    }
    await run(res, id, { command_id: b.command_id, case_id: id, type: 'send_items', actor: 'mechanic', source: 'tap', ...(b.item_ids ? { item_ids: b.item_ids } : {}) });
    // B5: the Tamil check of each translated reason, after the response (never blocks sending).
    const checks = outcomes.filter((o) => o.tr.status === 'ok' && o.tr.text);
    if (checks.length > 0) {
      // Phase 4 D6: every reason, in parallel (the provider concurrency), each shown as soon as its check lands
      void mapLimit(checks, REASON_CONCURRENCY, async (o) => {
        await s.speechFor(id).checkReason(id, o.item.item_id, o.tr.sent_text, o.tr.text!, lang === 'ta' ? 'ta' : lang, false, o.item.source_phrase, mech);
        s.hub.publish(id);
      }).catch(() => {});
    }
  });

  // ---------------- B5 (B4 fix 5): Translate again for one item's reason ----------------
  const reasonItem = (req: Request, res: Response, id: string) => {
    const item = s.store.get(id)!.state.items[String(req.params['item_id'] ?? '')];
    if (!item || item.state === 'REMOVED') {
      fail(res, 404, 'UNKNOWN_ITEM', 'No such item');
      return null;
    }
    if (!item.source_phrase) {
      fail(res, 409, 'NO_SOURCE', translationMessage('no_source'));
      return null;
    }
    return item;
  };

  g.post('/cases/:id/items/:item_id/reason/preview', async (req, res) => {
    const id = withCase(req, res);
    if (!id) return;
    if (!body(req, res, {}, { needsCommand: false })) return;
    const state = s.store.get(id)!.state;
    const item = reasonItem(req, res, id);
    if (!item) return;
    const lang = state.customer_language;
    const mech = s.mechLangOf(id);
    const src = reasonSource(state, s.cardFor(id), item, mech);
    const p = await s.speechFor(id).previewReason(id, item, src.text, lang === 'ta' ? 'ta' : lang, item.source_phrase, mech);
    if (p.outcome.status !== 'ok' || !p.outcome.text) {
      if (p.outcome.category === 'needs_key') return fail(res, 409, 'NEEDS_KEY', translationMessage('needs_key'));
      return res.status(p.outcome.category === 'guard_number' ? 422 : 503).json({ code: 'TRANSLATION_FAILED', message: translationMessage(p.outcome.category, parseDetail(p.outcome.status, p.outcome.detail).info), category: p.outcome.category, http_status: p.outcome.http_status });
    }
    res.json({ ok: true, preview_id: p.id, translated: p.outcome.text, back_translation: p.back, check: p.check, provenance: p.outcome.provenance });
  });

  g.post('/cases/:id/items/:item_id/reason/apply', async (req, res) => {
    const id = withCase(req, res);
    if (!id) return;
    const b = body(req, res, { preview_id: z.string().min(1).max(64), source: voiceSource, commandId: voiceCommandId });
    if (!b) return;
    // DEC-303: applying a previewed translation may be spoken. REASON_TRANSLATED is a system event (source 'translation')
    // for a tap and for voice alike, so the ledger line is the same; the commandId check proves the request was spoken.
    if (voiceCommand(req, res, b, 'mechanic', id) === false) return;
    const state = s.store.get(id)!.state;
    if (state.commands[b.command_id]) return res.json({ ok: true, duplicate: true, view: s.mechanicViewFor(id) });
    const item = reasonItem(req, res, id);
    if (!item) return;
    const p = s.speechFor(id).reasonPreview(id, b.preview_id, item.item_id);
    if (!p || p.outcome.status !== 'ok' || !p.outcome.text) return fail(res, 409, 'PREVIEW_EXPIRED', 'That translation is no longer available. Tap Translate again.');
    // The old reason stays in the ledger; this new REASON_TRANSLATED event becomes the one Deepak sees.
    await run(res, id, {
      command_id: b.command_id,
      type: 'record_reason_translation',
      actor: 'system',
      source: 'translation',
      item_id: item.item_id,
      source_text: item.source_phrase!,
      sent_text: p.outcome.sent_text,
      translated_text: p.outcome.text,
      target_language: state.customer_language,
      status: 'ok',
      detail: formatDetail('ok', null, null, p.check.ok ? 'translate again' : `translate again; meaning check warned: ${p.check.issues.map((i) => i.kind).join(', ')}`),
      model: p.outcome.model,
      mode: p.outcome.mode,
      latency_ms: p.outcome.latency_ms,
      ...(p.outcome.provenance ? { provenance: [p.outcome.provenance] } : {}),
    });
  });

  /** B5: run the Tamil check of the current reason on a tap (for reasons longer than the automatic cost limit). */
  g.post('/cases/:id/items/:item_id/reason/check', async (req, res) => {
    const id = withCase(req, res);
    if (!id) return;
    if (!body(req, res, {}, { needsCommand: false })) return;
    const state = s.store.get(id)!.state;
    const item = reasonItem(req, res, id);
    if (!item) return;
    const r = state.reasons[item.item_id];
    if (!r || r.status !== 'ok' || !r.translated_text) return fail(res, 409, 'NOT_TRANSLATED', 'This reason has no translation to check yet. Tap Translate again.');
    const lang = state.customer_language;
    const c = await s.speechFor(id).checkReason(id, item.item_id, r.source_text, r.translated_text, lang === 'ta' ? 'ta' : lang, true, null, s.mechLangOf(id));
    res.json({ ok: true, check: c, view: s.mechanicViewFor(id) });
  });

  g.post('/cases/:id/link', async (req, res) => {
    const id = withCase(req, res);
    if (!id) return;
    const b = body(req, res, {});
    if (!b) return;
    const linkId = `l${newId()}`;
    const result = await s.exec(id, { command_id: b.command_id, case_id: id, type: 'issue_link', actor: 'mechanic', source: 'tap', link_id: linkId });
    if (!result.ok) return failExec(res, result);
    // The URL is shown once: a repeated command_id returns the link status only (just a hash is stored).
    if (result.duplicate) return res.json({ ok: true, duplicate: true, link_url: null, view: s.mechanicViewFor(id) });
    const token = await s.tokens.issue(id, linkId, s.config.linkTtlHours * 3_600_000);
    await s.sessions.revokeWhere((x) => x.case_id === id && x.kind === 'customer' && x.link_id !== linkId);
    s.hub.endWhere((x) => x.caseId === id && x.role === 'customer', 'revoked');
    // Finale Phase 1 (fix 8): GL_PUBLIC_URL when set and valid (a Host header never overrides it), else this address.
    const lb = linkBaseFor(s.config.publicUrl, req.protocol, req.get('host'));
    res.json({ ok: true, duplicate: false, link_url: `${lb.base}/c/${token}`, link_base: lb, view: s.mechanicViewFor(id) });
  });

  // Finale Phase 1 (fix 8): where a new link would point, so the garage screen can warn before it is created.
  g.get('/garage/link-base', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ...linkBaseFor(s.config.publicUrl, req.protocol, req.get('host')), public_url_ignored: s.config.publicUrlError });
  });

  // Finale Phase 1 (fix 7): GL_LIVE_CLIP=1: the maintainer's committed A1 recording through the REAL speech-to-text
  // path of a Live case. The result is a draft like any recording (reviewed, never auto-submitted), labelled as a
  // recorded clip in the response and in its provenance (voice "maintainer", step "recorded-clip:a1").
  g.post('/cases/:id/live-clip', async (req, res) => {
    const id = withCase(req, res);
    if (!id) return;
    if (!s.config.liveClip || s.config.mode !== 'live' || s.isSampleCase(id)) return fail(res, 404, 'NOT_ENABLED', 'The recorded clip is not enabled on this server');
    // DEC-386: the committed clip is Tamil; a Hindi-speaking mechanic's case does not offer it.
    if (s.mechLangOf(id) !== 'ta') return fail(res, 409, 'CLIP_LANGUAGE', `The recorded clip is in Tamil; this case's mechanic speaks ${profileOf(s.mechLangOf(id)).nameEn}.`);
    const b = body(req, res, {});
    if (!b) return;
    const clip = liveClipAudio(s.config.samplesDir, s.speech.config.max_upload_bytes);
    if (!clip) return fail(res, 404, 'CLIP_MISSING', 'The recorded clip is not in this copy of Greenlight');
    const out = await s.speechFor(id).transcribe(id, b.command_id, 'mechanic', 'ta', clip, LIVE_CLIP.mime, LIVE_CLIP.duration_ms, { recordedClip: LIVE_CLIP.id });
    if (!out.ok) {
      if (out.providerFault) await s.exec(id, { command_id: `fault-${newId()}`, type: 'provider_fault', actor: 'system', source: 'system', provider: 'stt', stage: 'mechanic_stt', status: out.status, message: out.code });
      return fail(res, out.status, out.code, out.message, { category: out.category });
    }
    res.json({ ok: true, draft_id: b.command_id, transcript: out.transcript, stt: out.stt, provenance: out.provenance, input: 'recorded_clip' });
  });

  g.delete('/cases/:id/link', async (req, res) => {
    const id = withCase(req, res);
    if (!id) return;
    const b = body(req, res, {});
    if (!b) return;
    const result = await s.exec(id, { command_id: b.command_id, case_id: id, type: 'revoke_link', actor: 'mechanic', source: 'tap' });
    if (!result.ok) return failExec(res, result);
    await s.tokens.revokeCase(id);
    await s.sessions.revokeWhere((x) => x.case_id === id && x.kind === 'customer');
    s.hub.endWhere((x) => x.caseId === id && x.role === 'customer', 'revoked');
    res.json({ ok: true, duplicate: result.duplicate, view: s.mechanicViewFor(id) });
  });

  g.delete('/cases/:id', async (req, res) => {
    const b = body(req, res, {});
    if (!b) return;
    const id = String(req.params['id'] ?? '');
    if (s.deletedCommands.get(b.command_id) === id) return res.json({ ok: true, duplicate: true, deleted: true });
    if (!s.store.get(id)) return fail(res, 404, 'CASE_NOT_FOUND', 'No such case');
    await s.deleteCase(id);
    s.deletedCommands.set(b.command_id, id);
    res.json({ ok: true, duplicate: false, deleted: true });
  });

  // ---- B3: mechanic speech turns, findings and answers ----
  const rawM = express.raw({ type: () => true, limit: s.speech.config.max_upload_bytes });
  g.post('/cases/:id/turns/audio', rawM, async (req, res) => {
    const id = withCase(req, res);
    if (!id) return;
    const h = audioHeaders(req, res);
    if (!h) return;
    const audio = Buffer.isBuffer(req.body) ? new Uint8Array(req.body) : new Uint8Array();
    const out = await s.speechFor(id).transcribe(id, h.commandId, 'mechanic', s.mechLangOf(id), audio, h.mime, h.durationMs);
    if (!out.ok) {
      if (out.providerFault) await s.exec(id, { command_id: `fault-${newId()}`, type: 'provider_fault', actor: 'system', source: 'system', provider: 'stt', stage: 'mechanic_stt', status: out.status, message: out.code });
      return fail(res, out.status, out.code, out.message, { category: out.category });
    }
    res.json({ ok: true, draft_id: h.commandId, transcript: out.transcript, stt: out.stt, provenance: out.provenance });
  });

  g.post('/cases/:id/turns', async (req, res) => {
    const id = withCase(req, res);
    if (!id) return;
    const b = body(req, res, { text: z.string().trim().min(1).max(4000), draft_id: CommandIdField.optional(), source: voiceSource, commandId: voiceCommandId });
    if (!b) return;
    // D4: record_turn's source names where the transcript came from; a spoken "use this" on typed text is ambiguous: rejected.
    if (b.source && !b.draft_id) return fail(res, 400, 'VOICE_NEEDS_DRAFT', 'A spoken "use this" needs a speech draft');
    if (voiceCommand(req, res, b, 'mechanic', id) === false) return;
    const draft = b.draft_id ? s.speechFor(id).draft(id, b.draft_id) : undefined;
    const mech = s.mechLangOf(id);
    await run(res, id, {
      command_id: b.command_id,
      case_id: id,
      type: 'record_turn',
      actor: 'mechanic',
      source: draft ? 'stt' : 'typed',
      turn_id: `t${createHash('sha256').update(b.command_id).digest('hex').slice(0, 12)}`,
      // DEC-386: the case's language, from the server's store (never from the request); Tamil adds no field.
      ...(mech === 'hi' ? { language: mech } : {}),
      corrected_transcript: b.text,
      ...(draft ? { original_transcript: draft.transcript, stt: draft.stt } : {}),
      ...(draft?.translation_source_text ? { translation_source_text: draft.translation_source_text } : {}),
      ...(draft && draft.provenance.length > 0 ? { provenance: [...draft.provenance] } : {}),
    });
  });

  const findingOf = (state: CaseState, findingId: string, caseId?: string) => findingsFor(state, s.cardFor(caseId ?? state.case_id ?? ''), caseId ? (s.store.get(caseId)?.lines ?? []) : [], s.mechLangOf(caseId ?? state.case_id ?? '')).find((f) => f.finding_id === findingId);

  g.post('/cases/:id/findings/accept', async (req, res) => {
    const id = withCase(req, res);
    if (!id) return;
    const b = body(req, res, { finding_id: z.string().max(160), qty: z.number().optional(), urgency: z.enum(['urgent', 'can_wait', 'unspecified']).optional(), source: voiceSource, commandId: voiceCommandId });
    if (!b) return;
    const vc = voiceCommand(req, res, b, 'mechanic', id);
    if (vc === false) return;
    const state = s.store.get(id)!.state;
    if (state.commands[b.command_id]) return res.json({ ok: true, duplicate: true, view: s.mechanicViewFor(id) });
    const f = findingOf(state, b.finding_id, id);
    if (!f || f.kind !== 'match' || f.status !== 'pending') return fail(res, 409, 'FINDING_NOT_PENDING', 'This finding is not waiting for a decision');
    const turn = state.turns[f.turn_id]!;
    const urgency = b.urgency ?? f.urgency;
    const fromSpeech = urgency === f.urgency;
    // DEC-300: a spoken urgency that the dictated words do not carry comes from the command's own words.
    const urg = vc && !fromSpeech && urgency !== 'unspecified' ? await commandUrgency(res, id, vc, urgency) : null;
    if (urg === false) return;
    await run(res, id, {
      command_id: b.command_id,
      case_id: id,
      type: 'propose_item',
      actor: 'mechanic',
      // Proposed by rules from his words; if he changes the urgency by tap, it is recorded as his tap (GL-10).
      source: b.source ?? (fromSpeech ? 'rules' : 'tap'),
      key: f.key!,
      qty: b.qty ?? 1,
      item_origin: 'transcript',
      source_phrase: f.text,
      corrected_transcript: turn.corrected_transcript,
      ...(turn.original_transcript ? { original_transcript: turn.original_transcript } : {}),
      urgency,
      ...(fromSpeech && f.urgency_phrase ? { urgency_source_phrase: f.urgency_phrase } : {}),
      ...(urg ?? {}),
      turn_id: f.turn_id,
      finding_id: f.finding_id,
    });
  });

  g.post('/cases/:id/findings/map', async (req, res) => {
    const id = withCase(req, res);
    if (!id) return;
    const b = body(req, res, { finding_id: z.string().max(160), key: z.string().min(1).max(64), qty: z.number().optional(), urgency: z.enum(['urgent', 'can_wait', 'unspecified']).optional(), source: voiceSource, commandId: voiceCommandId });
    if (!b) return;
    const vc = voiceCommand(req, res, b, 'mechanic', id);
    if (vc === false) return;
    const state = s.store.get(id)!.state;
    if (state.commands[b.command_id]) return res.json({ ok: true, duplicate: true, view: s.mechanicViewFor(id) });
    const f = findingOf(state, b.finding_id, id);
    if (!f || f.status !== 'pending') return fail(res, 409, 'FINDING_NOT_PENDING', 'This finding is not waiting for a decision');
    const turn = state.turns[f.turn_id]!;
    const urg = vc && b.urgency !== undefined && b.urgency !== 'unspecified' ? await commandUrgency(res, id, vc, b.urgency) : null;
    if (urg === false) return;
    await run(res, id, {
      command_id: b.command_id,
      case_id: id,
      type: 'propose_item',
      actor: 'mechanic',
      source: b.source ?? 'tap',
      key: b.key,
      qty: b.qty ?? 1,
      item_origin: 'transcript',
      source_phrase: f.text,
      corrected_transcript: turn.corrected_transcript,
      urgency: b.urgency ?? 'unspecified',
      ...(urg ?? {}),
      turn_id: f.turn_id,
      finding_id: f.finding_id,
    });
  });

  g.post('/cases/:id/findings/dismiss', async (req, res) => {
    const id = withCase(req, res);
    if (!id) return;
    const b = body(req, res, { finding_id: z.string().max(160), source: voiceSource, commandId: voiceCommandId });
    if (!b) return;
    // DEC-301: a dismissal may be spoken (source stt, with its commandId).
    if (voiceCommand(req, res, b, 'mechanic', id) === false) return;
    const state = s.store.get(id)!.state;
    if (state.commands[b.command_id]) return res.json({ ok: true, duplicate: true, view: s.mechanicViewFor(id) });
    const f = findingOf(state, b.finding_id, id);
    if (!f || f.status !== 'pending') return fail(res, 409, 'FINDING_NOT_PENDING', 'This finding is not waiting for a decision');
    await run(res, id, { command_id: b.command_id, case_id: id, type: 'dismiss_finding', actor: 'mechanic', source: b.source ?? 'tap', turn_id: f.turn_id, finding_id: f.finding_id, text: f.text });
  });

  g.post('/cases/:id/answers/preview', async (req, res) => {
    const id = withCase(req, res);
    if (!id) return;
    const b = body(req, res, { text: z.string().trim().min(1).max(2000), question_id: z.string().min(1).max(128) }, { needsCommand: false });
    if (!b) return;
    const state = s.store.get(id)!.state;
    if (!state.evidence.qa.some((q) => q.kind === 'question' && q.event_id === b.question_id)) return fail(res, 404, 'NOT_FOUND', 'No such question');
    const lang = state.customer_language;
    const p = await s.speechFor(id).previewAnswer(id, b.text, lang === 'ta' ? 'ta' : lang, s.mechLangOf(id));
    if (!p.ok) {
      if (p.outcome.category === 'needs_key') return res.status(409).json({ code: 'NEEDS_KEY', message: translationMessage('needs_key'), category: 'needs_key', http_status: null });
      const d = parseDetail(p.outcome.status, p.outcome.detail);
      return res.status(p.outcome.status === 'rejected' ? 422 : 503).json({ code: p.outcome.status === 'rejected' ? 'TRANSLATION_REJECTED' : 'TRANSLATION_FAILED', message: translationMessage(p.outcome.category, d.info), category: p.outcome.category, http_status: p.outcome.http_status });
    }
    res.json({ ok: true, preview_id: p.preview.id, translated: p.preview.translated, back_translation: p.preview.back, check: p.preview.check, expires_in_ms: PREVIEW_TTL_MS, provenance: p.preview.provenance });
  });

  g.post('/cases/:id/answers', async (req, res) => {
    const id = withCase(req, res);
    if (!id) return;
    const b = body(req, res, { text: z.string().trim().min(1).max(2000), question_id: z.string().min(1).max(128), draft_id: CommandIdField.optional(), preview_id: z.string().min(1).max(64), override: z.literal(true).optional() });
    if (!b) return;
    const state = s.store.get(id)!.state;
    if (state.commands[b.command_id]) return res.json({ ok: true, duplicate: true, view: s.mechanicViewFor(id) });
    if (!state.evidence.qa.some((q) => q.kind === 'question' && q.event_id === b.question_id)) return fail(res, 404, 'NOT_FOUND', 'No such question');
    const draft = b.draft_id ? s.speechFor(id).draft(id, b.draft_id) : undefined;
    const lang = state.customer_language;
    // B5 (DEC-87 closed): Send needs a preview of exactly this Tamil text, younger than 5 minutes; the customer gets
    // exactly the previewed Hindi. A failed meaning check needs the explicit override, which is recorded.
    const pv = s.speechFor(id).answerPreview(id, b.preview_id, b.text);
    if (!pv.ok) {
      const msg = { missing: 'Check the translation before sending.', changed: 'Your words changed after the check. Check the translation again before sending.', expired: 'The translation check is older than 5 minutes. Check it again before sending.' }[pv.reason];
      return fail(res, 409, pv.reason === 'expired' ? 'PREVIEW_EXPIRED' : 'PREVIEW_REQUIRED', msg);
    }
    const check = pv.preview.check;
    if (!check.ok && !b.override) return res.status(409).json({ code: 'MEANING_CHECK', message: 'This translation may change the meaning. Translate again, use simpler wording, or confirm that you checked it.', issues: check.issues });
    await run(res, id, {
      command_id: b.command_id,
      case_id: id,
      type: 'send_answer',
      actor: 'mechanic',
      source: draft ? 'stt' : 'typed',
      language: s.mechLangOf(id),
      corrected_text: b.text,
      translated_text: pv.preview.translated,
      target_language: lang,
      translation_label: 'machine_translated',
      question_id: b.question_id,
      ...(draft ? { original_transcript: draft.transcript } : {}),
      // The record's schema (engine, frozen) names only the original seven kinds; an override caused by a Phase 2 screen
      // is still recorded as an override (DEC-172). The screen itself is named in the preview Selvam acknowledged.
      meaning_check: { status: check.ok ? 'passed' : 'override', issues: [...new Set(check.issues.map((i) => i.kind).filter(isRecordedKind))] },
      ...((): { provenance?: Provenance[] } => {
        const list = [...(draft?.provenance.filter((p) => p.stage === 'stt') ?? []), ...(pv.preview.provenance ? [pv.preview.provenance] : [])];
        return list.length > 0 ? { provenance: list } : {};
      })(),
    });
  });

  // ---- B6 Sample mode: feed a recorded clip or a scenario text into the normal flow (sample cases only) ----
  const sampleCase = (req: Request, res: Response): string | null => {
    const id = withCase(req, res);
    if (!id) return null;
    if (!s.isSampleCase(id) || !s.library) {
      fail(res, 404, 'NOT_FOUND', 'No such API route');
      return null;
    }
    return id;
  };

  /** A recorded clip whose audio file is not in this checkout: the same transcription path, keyed by its audio hash. */
  g.post('/cases/:id/sample/clip', async (req, res) => {
    const id = sampleCase(req, res);
    if (!id) return;
    const b = body(req, res, { clip_id: z.string().max(80) });
    if (!b) return;
    const clip = s.library!.clip(b.clip_id);
    if (!clip) return fail(res, 404, 'NO_CLIP', 'No such recorded clip');
    const out = await s.speechFor(id).transcribe(id, b.command_id, 'mechanic', 'ta', { sha256: clip.audio_sha256 }, clip.mime, clip.duration_ms);
    if (!out.ok) return fail(res, out.status, out.code, out.message);
    res.json({ ok: true, draft_id: b.command_id, transcript: out.transcript, stt: out.stt, provenance: out.provenance });
  });

  /** A typed text that belongs to the scenario (for example the GATE answer); it then counts as a scenario step. */
  g.post('/cases/:id/sample/text', (req, res) => {
    const id = sampleCase(req, res);
    if (!id) return;
    const b = body(req, res, { text_id: z.string().max(40) }, { needsCommand: false });
    if (!b) return;
    const sc = s.scenarios.find((x) => x.id === scenarioIdOf(id));
    const t = sc?.texts.find((x) => x.text_id === b.text_id);
    if (!t) return fail(res, 404, 'NO_TEXT', 'No such scenario text');
    s.speechFor(id).addFlow(id, t.text_ta);
    res.json({ ok: true, text: t.text_ta });
  });

  g.post('/cases/:id/gloss/retry', (req, res) => {
    const id = withCase(req, res);
    if (!id) return;
    const b = body(req, res, { hash: z.string().regex(/^[0-9a-f]{32}$/) }, { needsCommand: false });
    if (!b) return;
    if (!s.gloss || !s.gloss.retry(id, b.hash)) return fail(res, 404, 'NOT_FOUND', 'No such English gloss');
    res.json({ ok: true });
  });

  g.get('/cases/:id/stream', (req, res) => {
    const id = withCase(req, res);
    if (!id) return;
    s.hub.open(req, res, { caseId: id, role: 'mechanic', sessionHash: null, render: () => s.mechanicViewFor(id) });
  });

  r.use(g);
  return r;
}

/** audio/wav with byte-range support (iOS Safari requests media in ranges). */
function sendAudio(req: Request, res: Response, audio: Uint8Array): void {
  const buf = Buffer.from(audio);
  res.setHeader('Content-Type', 'audio/wav');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Accept-Ranges', 'bytes');
  const range = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ''));
  if (range && (range[1] || range[2])) {
    const size = buf.length;
    let start = range[1] ? Number(range[1]) : size - Number(range[2]);
    let end = range[1] && range[2] ? Number(range[2]) : size - 1;
    start = Math.max(0, start);
    end = Math.min(size - 1, end);
    if (start > end || start >= size) {
      res.status(416).setHeader('Content-Range', `bytes */${size}`).end();
      return;
    }
    res.status(206).setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
    res.setHeader('Content-Length', String(end - start + 1));
    res.end(buf.subarray(start, end + 1));
    return;
  }
  res.setHeader('Content-Length', String(buf.length));
  res.end(buf);
}

/** GET /c/<token>: verify, set the customer cookie, redirect to the token-free /c. */
export function customerLinkRoute(s: Services, neutralPage: () => string) {
  return async (req: Request, res: Response): Promise<void> => {
    const link = s.tokens.verify(String(req.params['token'] ?? ''));
    if (!link || !s.store.get(link.case_id)) {
      res.status(404).setHeader('Cache-Control', 'no-store');
      res.type('html').send(neutralPage());
      return;
    }
    const ttl = Math.max(60_000, new Date(link.expires_at).getTime() - s.now().getTime());
    const raw = await s.sessions.create('customer', ttl, link.case_id, link.link_id);
    setSessionCookie(req, res, CUSTOMER_COOKIE, raw, ttl);
    res.setHeader('Cache-Control', 'no-store');
    // Keep ?debug=1 across the token exchange (the latency overlay); nothing else from the URL survives.
    res.redirect(302, req.query['debug'] === '1' ? '/c?debug=1' : '/c');
  };
}
