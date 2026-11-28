// HTTP API (B2). Every state-changing endpoint needs a client-generated command_id (400 MISSING_COMMAND_ID)
// and goes through Services.exec -> CaseStore (single writer, fsync before success). Bodies are strict:
// unknown fields such as a state or an approval are rejected. Errors are {code, message}.
import { createHash } from 'node:crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import type { Command } from '../src/engine/commands.ts';
import type { ExecuteResult } from '../src/ledger/case-store.ts';
import { formatRupees } from '../src/render/numbers.ts';
import { readback } from '../src/render/templates.ts';
import { garageAccess } from './config.ts';
import { clearSessionCookie, parseCookies, RateLimiter, safeEqual, setSessionCookie } from './security.ts';
import { hashSecret } from './sessions.ts';
import { newId, type Services } from './services.ts';
import type { CaseListEntry, RateCardEntry } from './view-types.ts';

export const GARAGE_COOKIE = 'gl_garage';
export const CUSTOMER_COOKIE = 'gl_customer';
const GARAGE_TTL_MS = 12 * 3_600_000;

const CommandIdField = z.string().regex(/^[A-Za-z0-9_:-]{1,128}$/);
const Paise = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);

function fail(res: Response, status: number, code: string, message: string): void {
  res.status(status).json({ code, message });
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
  CASE_NOT_OPEN: 404,
  WRONG_CASE: 404,
  INVALID_CASE_ID: 404,
  STALE_VIEW: 409,
  SELECTION_NOT_ACTIVE: 409,
  VERSION_MISMATCH: 409,
  ITEM_STATE_INVALID: 409,
  NO_ACTIVE_LINK: 409,
  LEDGER_BROKEN: 423,
  LEDGER_WRITE_FAILED: 500,
  INTERNAL: 500,
};

function failExec(res: Response, r: Extract<ExecuteResult, { ok: false }>): void {
  fail(res, STATUS[r.code] ?? 400, r.code, r.message);
}

/** Validates a body: command_id first (MISSING_COMMAND_ID), then the strict shape (INVALID_REQUEST). */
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

function caseIdFor(commandId: string): string {
  return `c${createHash('sha256').update(`case:${commandId}`).digest('hex').slice(0, 15)}`;
}

export function apiRoutes(s: Services): Router {
  const r = Router();
  const nowMs = () => s.now().getTime();
  const loginLimiter = new RateLimiter(5, 60_000, nowMs);
  const customerWrites = new RateLimiter(30, 60_000, nowMs);

  const cookies = (req: Request) => parseCookies(req.headers.cookie);
  const customerSession = (req: Request) => {
    const raw = cookies(req)[CUSTOMER_COOKIE];
    const sess = s.sessions.lookup(raw, 'customer');
    if (!sess || !sess.case_id || !s.tokens.isActive(sess.link_id) || !s.store.get(sess.case_id)) return null;
    return { ...sess, case_id: sess.case_id, raw: raw! };
  };

  // ---------------- garage auth ----------------
  function requireGarage(req: Request, res: Response, next: NextFunction): void {
    if (customerSession(req)) {
      fail(res, 403, 'CUSTOMER_SESSION', 'This browser is signed in as a customer. Use another browser profile for the garage.');
      return;
    }
    const access = garageAccess(s.config);
    if (access === 'open') return next();
    if (access === 'misconfigured') {
      fail(res, 503, 'PASSCODE_NOT_CONFIGURED', 'Set GARAGE_PASSCODE: a speech key is configured, so the garage needs a passcode.');
      return;
    }
    if (s.sessions.lookup(cookies(req)[GARAGE_COOKIE], 'garage')) return next();
    fail(res, 401, 'LOGIN_REQUIRED', 'Enter the garage passcode.');
  }

  r.get('/garage/status', (req, res) => {
    const access = garageAccess(s.config);
    res.json({ login_required: access !== 'open', logged_in: access === 'open' || s.sessions.lookup(cookies(req)[GARAGE_COOKIE], 'garage') !== null, configured: access !== 'misconfigured' });
  });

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
    const b = body(req, res, { amount_paise: z.number() });
    if (!b) return;
    await runC(res, { command_id: b.command_id, case_id: caseOf(res), type: 'set_budget', actor: 'customer', source: 'tap', budget_paise: b.amount_paise });
  });

  c.post('/selection', async (req, res) => {
    if (!writeLimit(res)) return;
    const b = body(req, res, { item_ids: z.array(z.string().min(1).max(128)).max(20), deferred_item_ids: z.array(z.string().min(1).max(128)).max(20) });
    if (!b) return;
    await runC(res, { command_id: b.command_id, case_id: caseOf(res), type: 'propose_selection', actor: 'customer', source: 'tap', item_ids: b.item_ids, deferred_item_ids: b.deferred_item_ids });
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
    const text = readback(lang, sel, s.rateCard).spoken;
    const out = await s.audio.get(id, lang, text);
    if (!out.ok) {
      if (out.providerFault) {
        // GL-8: journal the fault; it changes no item or selection.
        await s.exec(id, { command_id: `fault-${newId()}`, type: 'provider_fault', actor: 'system', source: 'system', provider: 'tts', stage: 'readback_tts', status: out.status, message: out.code });
      }
      return fail(res, out.status, out.code, out.message);
    }
    sendAudio(req, res, out.audio);
  });

  r.use('/me', c);

  // ---------------- mechanic ----------------
  const g = Router();
  g.use(requireGarage);

  g.get('/rate-card', (_req, res) => {
    const entries: RateCardEntry[] = s.rateCard.items.map((i) => ({ key: i.key, label_en: i.labels.en, label_ta: i.labels.ta, unit_price_paise: i.unit_price_paise, price_display: formatRupees(i.unit_price_paise), aliases: i.aliases }));
    res.json({ label: s.rateCard.label, items: entries });
  });

  g.get('/cases', (_req, res) => {
    const cases: CaseListEntry[] = s.store
      .caseIds()
      .map((id) => {
        const v = s.store.get(id)!;
        return { case_id: id, vehicle_label: v.state.vehicle_label, opened_at: v.state.opened_at ?? v.lines[0]?.event.at ?? null, items: v.state.item_order.filter((i) => v.state.items[i]?.state !== 'REMOVED').length, integrity: v.integrity };
      })
      .sort((a, b) => (b.opened_at ?? '').localeCompare(a.opened_at ?? ''));
    res.json({ cases });
  });

  g.post('/cases', async (req, res) => {
    const b = body(req, res, { vehicle_label: z.string().trim().min(1).max(80), customer_language: z.enum(['hi', 'en']) });
    if (!b) return;
    const caseId = caseIdFor(b.command_id);
    const result = await s.exec(caseId, { command_id: b.command_id, type: 'open_case', actor: 'mechanic', source: 'tap', case_id: caseId, vehicle_label: b.vehicle_label, customer_language: b.customer_language });
    if (!result.ok) return failExec(res, result);
    res.status(result.duplicate ? 200 : 201).json({ ok: true, duplicate: result.duplicate, case_id: caseId, view: s.mechanicViewFor(caseId) });
  });

  const withCase = (req: Request, res: Response): string | null => {
    const id = String(req.params['id'] ?? '');
    if (!s.store.get(id)) {
      fail(res, 404, 'CASE_NOT_FOUND', 'No such case');
      return null;
    }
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

  g.post('/cases/:id/items', async (req, res) => {
    const id = withCase(req, res);
    if (!id) return;
    const b = body(req, res, { key: z.string().min(1).max(64), qty: z.number(), urgency: z.enum(['urgent', 'can_wait', 'unspecified']) });
    if (!b) return;
    await run(res, id, { command_id: b.command_id, case_id: id, type: 'propose_item', actor: 'mechanic', source: 'tap', key: b.key, qty: b.qty, item_origin: 'mechanic_manual', urgency: b.urgency });
  });

  g.patch('/cases/:id/items/:item_id', async (req, res) => {
    const id = withCase(req, res);
    if (!id) return;
    const b = body(req, res, { qty: z.number().optional(), unit_price_paise: z.number().optional(), urgency: z.enum(['urgent', 'can_wait', 'unspecified']).optional(), expected_version: z.number().int().optional() });
    if (!b) return;
    const changes = { ...(b.qty === undefined ? {} : { qty: b.qty }), ...(b.unit_price_paise === undefined ? {} : { unit_price_paise: b.unit_price_paise }), ...(b.urgency === undefined ? {} : { urgency: b.urgency }) };
    await run(res, id, {
      command_id: b.command_id,
      case_id: id,
      type: 'edit_item',
      actor: 'mechanic',
      source: 'typed',
      item_id: String(req.params['item_id']),
      changes,
      ...(b.expected_version === undefined ? {} : { expected_version: b.expected_version }),
    });
  });

  g.delete('/cases/:id/items/:item_id', async (req, res) => {
    const id = withCase(req, res);
    if (!id) return;
    const b = body(req, res, {});
    if (!b) return;
    await run(res, id, { command_id: b.command_id, case_id: id, type: 'remove_item', actor: 'mechanic', source: 'tap', item_id: String(req.params['item_id']) });
  });

  g.post('/cases/:id/send', async (req, res) => {
    const id = withCase(req, res);
    if (!id) return;
    const b = body(req, res, { item_ids: z.array(z.string().min(1).max(128)).optional() });
    if (!b) return;
    await run(res, id, { command_id: b.command_id, case_id: id, type: 'send_items', actor: 'mechanic', source: 'tap', ...(b.item_ids ? { item_ids: b.item_ids } : {}) });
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
    res.json({ ok: true, duplicate: false, link_url: `${req.protocol}://${req.get('host')}/c/${token}`, view: s.mechanicViewFor(id) });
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
    res.redirect(302, '/c');
  };
}
