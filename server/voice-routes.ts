// Voice-command routes (lane A, DEC-203). Mounted by server/routes.ts only when GL_VOICE=1.
// A command endpoint NEVER writes the ledger: it returns {transcript, commandId} and nothing else (DEC-304: the
// commandId names the transcript in the in-memory command registry; voice-sourced action routes must cite it). The client parses the
// transcript with the pure grammar (src/understand/commands.ts) and, for a voice-capable action, presses the real
// control, whose existing route records source 'stt' (D4). Audio stays in memory (GL-13); the spend guard and the
// per-case provider-call limit inside SpeechService apply exactly as for dictation.
//
// Auth: the same requireGarage / requireCustomer as every other route (server/guards.ts, passed in by routes.ts).
import { createHash } from 'node:crypto';
import express, { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import type { VoiceRole } from './command-registry.ts';
import type { Guards } from './guards.ts';
import { RateLimiter } from './security.ts';
import type { Services } from './services.ts';
import type { Lang2 } from './speech.ts';
import { mechanicItemNames } from '../src/understand/mechanic-language.ts';

const CommandIdField = z.string().regex(/^[A-Za-z0-9_:-]{1,128}$/);
/** A command clip is short: the client auto-stops it; anything longer is not a command. */
/** DEC-305: continuous listening force-ends a command at 12 s (was 8 s for the hold-to-talk button). */
export const MAX_COMMAND_MS = 12_000;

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

/** The single place the grammar's item names come from: the case's own domain card (DEC-230, "ro-" = RO). */
export function cardFor(s: Services, caseId: string) {
  return s.cardFor(caseId);
}

export function lexiconFor(s: Services, caseId: string, role: 'mechanic' | 'customer'): LexiconItem[] {
  return cardFor(s, caseId).items.map((i) => ({
    key: i.key,
    label_en: i.labels.en,
    label_ta: i.labels.ta,
    label_hi: i.labels.hi,
    // DEC-386: a Hindi-speaking mechanic's case names items by their Hindi and Latin names.
    names: role === 'mechanic' ? mechanicItemNames(i, s.mechLangOf(caseId)) : [...(i.aliases_hi ?? []), i.labels.hi, i.labels.en],
  }));
}

/**
 * DEC-304: who a voice command belongs to. Mechanic: the case (the garage session is shared by the workspace's tabs).
 * Customer: this customer cookie on this case (hashed; the raw cookie is never kept).
 */
export function voiceSessionKey(req: Request, role: VoiceRole, caseId: string, guards: Pick<Guards, 'customerSession'>): string {
  if (role === 'mechanic') return `m:${caseId}`;
  const raw = guards.customerSession(req)?.raw ?? '';
  return `c:${caseId}:${createHash('sha256').update(raw).digest('hex').slice(0, 32)}`;
}

export function registerVoiceRoutes(router: Router, s: Services, guards: Guards): void {
  const nowMs = () => s.now().getTime();
  const limiter = new RateLimiter(30, 60_000, nowMs);
  const { requireGarage, requireCustomer } = guards;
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
      fail(res, 400, 'TOO_LONG', 'A voice command is a few words. Say it again, shorter.', { category: 'invalid_upload' });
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
  const transcribe = async (req: Request, res: Response, caseId: string, role: VoiceRole, lang: Lang2) => {
    if (!limiter.hit(`${role}:${caseId}`)) return fail(res, 429, 'RATE_LIMITED', 'Too many requests. Wait a moment and try again.');
    const h = headers(req, res);
    if (!h) return;
    const audio = Buffer.isBuffer(req.body) ? new Uint8Array(req.body) : new Uint8Array();
    const out = await s.speechFor(caseId).transcribe(caseId, `vc-${h.commandId}`, role, lang, audio, h.mime, h.durationMs, { commandOnly: true });
    if (!out.ok) return fail(res, out.status, out.code, out.message, { category: out.category });
    res.setHeader('Cache-Control', 'no-store');
    // DEC-304 (additive): the transcript is registered for this session and role; voice actions cite its commandId.
    const commandId = s.commands.issue(voiceSessionKey(req, role, caseId, guards), role, out.transcript);
    res.json({ transcript: out.transcript, commandId });
  };

  router.post('/cases/:id/command-audio', requireGarage, raw, async (req, res) => {
    const id = withCase(req, res);
    if (id) await transcribe(req, res, id, 'mechanic', s.mechLangOf(id));
  });

  router.post('/me/command-audio', requireCustomer, raw, async (req, res) => {
    const id = String(res.locals['caseId']);
    const state = s.store.get(id)!.state;
    const lang = (state.customer_language === 'ta' ? 'hi' : state.customer_language) as Lang2;
    await transcribe(req, res, id, 'customer', lang);
  });

  // DEC-307: GL_VOICE_DEBUG=1 only. Typed text stands in for a transcript: registered in the same command registry for
  // this session and role (so voice actions cite it exactly as they cite a spoken command). No speech-to-text, no
  // spend, no ledger write. The routes do not exist without the flag.
  if (s.config.voiceDebug) {
    const TextBody = z.strictObject({ text: z.string().trim().min(1).max(200) });
    const fromText = (req: Request, res: Response, caseId: string, role: VoiceRole) => {
      if (!limiter.hit(`${role}:${caseId}`)) return fail(res, 429, 'RATE_LIMITED', 'Too many requests. Wait a moment and try again.');
      const b = TextBody.safeParse(req.body);
      if (!b.success) return fail(res, 400, 'INVALID_REQUEST', 'Type a command (1 to 200 characters).');
      const commandId = s.commands.issue(voiceSessionKey(req, role, caseId, guards), role, b.data.text);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ transcript: b.data.text, commandId });
    };
    router.post('/cases/:id/command-text', requireGarage, (req, res) => {
      const id = withCase(req, res);
      if (id) fromText(req, res, id, 'mechanic');
    });
    router.post('/me/command-text', requireCustomer, (req, res) => fromText(req, res, String(res.locals['caseId']), 'customer'));
  }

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
