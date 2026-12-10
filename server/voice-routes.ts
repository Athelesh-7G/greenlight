// Voice-command routes (lane A, DEC-203). Mounted by server/routes.ts only when GL_VOICE=1.
// A command endpoint NEVER writes the ledger: it returns {transcript} and nothing else. The client parses the
// transcript with the pure grammar (src/understand/commands.ts) and, for a voice-capable action, presses the real
// control, whose existing route records source 'stt' (D4). Audio stays in memory (GL-13); the spend guard and the
// per-case provider-call limit inside SpeechService apply exactly as for dictation.
//
// LANE-A HOOK (integrator): registerVoiceRoutes is called on the top router BEFORE the garage and customer routers
// exist, so their guards (requireGarage, customerSession in routes.ts) cannot be reused here. The two guards below
// mirror them line for line. Exporting those two from routes.ts would let this file drop its copies.
import express, { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { garageAccess } from './config.ts';
import { CUSTOMER_COOKIE, GARAGE_COOKIE } from './routes.ts';
import { parseCookies, RateLimiter } from './security.ts';
import type { Services } from './services.ts';
import type { Lang2 } from './speech.ts';

const CommandIdField = z.string().regex(/^[A-Za-z0-9_:-]{1,128}$/);
/** A command clip is short: the client auto-stops it; anything longer is not a command. */
export const MAX_COMMAND_MS = 8_000;

function fail(res: Response, status: number, code: string, message: string, extra: Record<string, string> = {}): void {
  res.status(status).json({ code, message, ...extra });
}

export interface LexiconItem {
  readonly key: string;
  readonly label_en: string;
  readonly label_ta: string;
  readonly label_hi: string;
  /** Every name the grammar may match: labels plus aliases (mechanic: Tamil/English; customer: Hindi/English). */
  readonly names: readonly string[];
}

/**
 * The single place the grammar's item names come from. Today: the one rate card on Services. Lane B makes the card
 * per case; then this is a one-line swap (look the card up by caseId).
 */
export function cardFor(s: Services, _caseId: string) {
  return s.rateCard;
}

export function lexiconFor(s: Services, caseId: string, role: 'mechanic' | 'customer'): LexiconItem[] {
  return cardFor(s, caseId).items.map((i) => ({
    key: i.key,
    label_en: i.labels.en,
    label_ta: i.labels.ta,
    label_hi: i.labels.hi,
    names: role === 'mechanic' ? [...i.aliases, i.labels.en, i.labels.ta] : [...(i.aliases_hi ?? []), i.labels.hi, i.labels.en],
  }));
}

export function registerVoiceRoutes(router: Router, s: Services): void {
  const nowMs = () => s.now().getTime();
  const limiter = new RateLimiter(30, 60_000, nowMs);
  const cookies = (req: Request) => parseCookies(req.headers.cookie);

  // Mirrors routes.ts customerSession.
  const customerSession = (req: Request) => {
    const raw = cookies(req)[CUSTOMER_COOKIE];
    const sess = s.sessions.lookup(raw, 'customer');
    if (!sess || !sess.case_id || !s.tokens.isActive(sess.link_id) || !s.store.get(sess.case_id)) return null;
    return { ...sess, case_id: sess.case_id };
  };
  // Mirrors routes.ts requireGarage (sample-scoped sessions, open / passcode / misconfigured access).
  function requireGarage(req: Request, res: Response, next: NextFunction): void {
    const garageSess = s.sessions.lookup(cookies(req)[GARAGE_COOKIE], 'garage');
    const scoped = garageSess?.case_id && s.isSampleCase(garageSess.case_id) ? garageSess.case_id : null;
    const cust = customerSession(req);
    if (cust && !(scoped && cust.case_id === scoped)) return fail(res, 403, 'CUSTOMER_SESSION', 'This browser is signed in as a customer. Use another browser profile for the garage.');
    if (scoped) {
      if (String(req.params['id'] ?? '') !== scoped) return fail(res, 403, 'SAMPLE_SESSION', 'This browser is in a sample. Leave the sample to open the garage.');
      return next();
    }
    const access = garageAccess(s.config);
    if (access === 'open') return next();
    if (access === 'misconfigured') return fail(res, 503, 'PASSCODE_NOT_CONFIGURED', 'Set GARAGE_PASSCODE: a speech key is configured, so the garage needs a passcode.');
    if (garageSess) return next();
    fail(res, 401, 'LOGIN_REQUIRED', 'Enter the garage passcode.');
  }
  function requireCustomer(req: Request, res: Response, next: NextFunction): void {
    const sess = customerSession(req);
    if (!sess) return fail(res, 401, 'NO_SESSION', 'This link is no longer valid. Please ask the garage for a new link.');
    res.locals['caseId'] = sess.case_id;
    next();
  }
  const withCase = (req: Request, res: Response): string | null => {
    const id = String(req.params['id'] ?? '');
    if (!s.store.get(id)) {
      fail(res, 404, 'CASE_NOT_FOUND', 'No such case');
      return null;
    }
    return id;
  };

  const raw = express.raw({ type: () => true, limit: s.speech.config.max_upload_bytes });
  const headers = (req: Request, res: Response): { commandId: string; durationMs: number; mime: string } | null => {
    const commandId = String(req.get('x-command-id') ?? '');
    if (!CommandIdField.safeParse(commandId).success) {
      fail(res, 400, 'MISSING_COMMAND_ID', 'Every upload needs an X-Command-Id header', { category: 'invalid_upload' });
      return null;
    }
    const durationMs = Number(req.get('x-duration-ms') ?? '0');
    if (durationMs > MAX_COMMAND_MS) {
      fail(res, 400, 'TOO_LONG', 'A voice command is a few words. Hold the Command button, say it, and let go.', { category: 'invalid_upload' });
      return null;
    }
    const mime = String(req.get('content-type') ?? 'application/octet-stream');
    if (!/^audio\//.test(mime)) {
      fail(res, 415, 'UNSUPPORTED_MEDIA', 'This recording format is not supported. Use a current browser, or type instead.', { category: 'unsupported_format' });
      return null;
    }
    return { commandId, durationMs, mime };
  };

  /** Transcribe only. No s.exec, no provider_fault line: a command clip never touches the case's ledger. */
  const transcribe = async (req: Request, res: Response, caseId: string, role: 'mechanic' | 'customer', lang: Lang2) => {
    if (!limiter.hit(`${role}:${caseId}`)) return fail(res, 429, 'RATE_LIMITED', 'Too many requests. Wait a moment and try again.');
    const h = headers(req, res);
    if (!h) return;
    const audio = Buffer.isBuffer(req.body) ? new Uint8Array(req.body) : new Uint8Array();
    const out = await s.speechFor(caseId).transcribe(caseId, `vc-${h.commandId}`, role, lang, audio, h.mime, h.durationMs);
    if (!out.ok) return fail(res, out.status, out.code, out.message, { category: out.category });
    res.setHeader('Cache-Control', 'no-store');
    res.json({ transcript: out.transcript });
  };

  router.post('/cases/:id/command-audio', requireGarage, raw, async (req, res) => {
    const id = withCase(req, res);
    if (id) await transcribe(req, res, id, 'mechanic', 'ta');
  });

  router.post('/me/command-audio', requireCustomer, raw, async (req, res) => {
    const id = String(res.locals['caseId']);
    const state = s.store.get(id)!.state;
    const lang = (state.customer_language === 'ta' ? 'hi' : state.customer_language) as Lang2;
    await transcribe(req, res, id, 'customer', lang);
  });

  // Read-only: what the grammar needs. Mechanic: card names plus the case's pending findings and items by key.
  router.get('/cases/:id/command-lexicon', requireGarage, (req, res) => {
    const id = withCase(req, res);
    if (!id) return;
    const view = s.mechanicViewFor(id);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      items: lexiconFor(s, id, 'mechanic'),
      findings: (view?.findings ?? []).filter((f) => f.status === 'pending').map((f) => ({ finding_id: f.finding_id, key: f.key })),
      case_items: (view?.items ?? []).filter((i) => i.state !== 'REMOVED').map((i) => ({ item_id: i.item_id, key: i.key })),
    });
  });

  router.get('/me/command-lexicon', requireCustomer, (_req, res) => {
    const id = String(res.locals['caseId']);
    const view = s.customerViewFor(id);
    const keys = new Set((view?.items ?? []).map((i) => i.key));
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      items: lexiconFor(s, id, 'customer').filter((i) => keys.has(i.key)),
      case_items: (view?.items ?? []).map((i) => ({ item_id: i.item_id, key: i.key })),
    });
  });
}
