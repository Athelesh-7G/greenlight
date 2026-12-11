// B6 Sample mode ("Interactive Replay with provenance"). Everything Greenlight computes runs live here; only Sarvam
// results are replayed from samples/recorded/manifest.json. These endpoints exist only when sample is enabled
// (GL_MODE=sample, or auto without a key, or GL_SAMPLE_ENABLED=1) and otherwise answer 404.
//
// POST /api/sample/start creates a sample case ("s-<scenario>-<hash>") and sets BOTH session cookies without a
// passcode: gl_customer (a normal customer session on that case's link) and gl_garage, scoped to that one case. A
// scoped garage session can open only its own sample case (requireGarage); it never opens live cases, so live-mode
// auth is unchanged (DEC-115).
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import type { ClipEntry, RecordedLibrary } from '../src/speech/recorded.ts';
import { clearSessionCookie, parseCookies, RateLimiter, setSessionCookie } from './security.ts';
import type { Services } from './services.ts';

export const SAMPLE_TTL_MS = 8 * 3_600_000;

const Voice = z.enum(['maintainer', 'synthetic_mechanic', 'synthetic_customer']);
const Clip = z.strictObject({ clip_id: z.string().regex(/^[A-Za-z0-9_-]+$/), file: z.string(), voice: Voice, text_ta: z.string().optional(), text_hi: z.string().optional(), text_en: z.string().optional() });
export const ScenarioSchema = z.strictObject({
  id: z.string().regex(/^[A-Z0-9]{1,8}$/),
  order: z.number().int(),
  title: z.string(),
  summary: z.string(),
  /** B7: one line for the picker card, and the parts involved. */
  oneline: z.string().optional(),
  parts: z.array(z.string()).optional(),
  vehicle_label: z.string().max(80),
  customer_name: z.string(),
  customer_name_ta: z.string(),
  customer_language: z.literal('hi'),
  findings_clip: Clip,
  /** The mechanic's spoken answer (a clip) or a typed answer (texts[]). */
  answer: z.union([z.strictObject({ clip: Clip }), z.strictObject({ text_id: z.string() }), z.null()]),
  customer_lines: z.array(z.strictObject({ line_id: z.enum(['question', 'budget', 'selection']), text_hi: z.string(), text_en: z.string().optional(), clip_id: z.string().regex(/^[A-Za-z0-9_-]+$/) })),
  texts: z.array(z.strictObject({ text_id: z.string().regex(/^[a-z0-9-]+$/), text_ta: z.string(), text_en: z.string().optional(), label: z.string() })),
  price_edit: z.strictObject({ key: z.string(), to_paise: z.number().int().positive() }).nullable(),
  /** Findings the recorder dismisses (unknown phrases go to Needs attention; the judge decides). */
  note: z.string().nullable(),
});
/** DEC-375: a scene's domain comes from where its file lives: samples/scenarios/*.json = garage, ro/*.json = RO. */
export type SampleDomain = 'garage' | 'ro';
export type Scenario = z.infer<typeof ScenarioSchema> & { readonly domain: SampleDomain };

function readDir(dir: string, domain: SampleDomain): Scenario[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => ({ ...ScenarioSchema.parse(JSON.parse(readFileSync(path.join(dir, f), 'utf8'))), domain }))
    .sort((a, b) => a.order - b.order);
}
/** Garage scenes first (unchanged order), then the RO scenes from samples/scenarios/ro/. */
export function loadScenarios(dir: string): Scenario[] {
  return [...readDir(dir, 'garage'), ...readDir(path.join(dir, 'ro'), 'ro')];
}

const hash12 = (commandId: string) => createHash('sha256').update(`sample:${commandId}`).digest('hex').slice(0, 12);
/** Garage scenes: "s-<scenario>-<hash>" (unchanged). RO scenes: "ro-s-<scenario>-<hash>", so the "ro-" prefix gives the
 * case the RO card, pack and templates exactly as a live RO case (DEC-375). */
export const sampleCaseId = (scenarioId: string, commandId: string, domain: SampleDomain = 'garage'): string => `${domain === 'ro' ? 'ro-s-' : 's-'}${scenarioId.toLowerCase()}-${hash12(commandId)}`;
export const isSampleCaseId = (caseId: string): boolean => caseId.startsWith('s-') || caseId.startsWith('ro-s-');
export const scenarioIdOf = (caseId: string): string | null =>
  caseId.startsWith('s-') ? (caseId.split('-')[1]?.toUpperCase() ?? null) : caseId.startsWith('ro-s-') ? (caseId.split('-')[2]?.toUpperCase() ?? null) : null;
/** An RO scene is offered only once its findings clip is in the recorded library (otherwise its speech has nothing to
 * replay). Garage scenes are always listed, as before. */
export const scenarioOffered = (sc: Scenario, lib: RecordedLibrary | null): boolean => sc.domain === 'garage' || lib?.clip(sc.findings_clip.clip_id) !== undefined;

/** What the client may know about a scenario's clips: whether each one's audio can be played/fed in this checkout. */
export function clipStatus(lib: RecordedLibrary | null, clipId: string): { clip_id: string; recorded: boolean; audio_available: boolean; voice: string | null; duration_ms: number | null; mime: string | null; selection_note: string | null } {
  const c = lib?.clip(clipId);
  return { clip_id: clipId, recorded: c !== undefined, audio_available: c ? lib!.clipPath(c) !== null : false, voice: c?.voice ?? null, duration_ms: c?.duration_ms ?? null, mime: c?.mime ?? null, selection_note: c && lib ? selectionNote(lib, c) : null };
}

/** B8 (A3): how a recorded clip or its transcript was selected, said exactly (never the generic "takes"). */
export function selectionNote(lib: RecordedLibrary, c: ClipEntry): string | null {
  const synthetic = c.voice === 'synthetic_customer' ? 'Synthetic customer voice. ' : '';
  if (c.take_kind === 'tts_generation' && c.take_count && c.take_count > 1) return `${synthetic}Selected from ${c.take_count} recorded speech generations (the earlier one was transcribed differently).`;
  const stt = lib.manifest.stt.find((e) => e.audio_sha256 === c.audio_sha256 && e.take_kind === 'stt_attempt' && (e.take_count ?? 1) > 1);
  if (stt) return `${synthetic}Transcript selected from ${stt.take_count} recorded transcription attempts.`;
  return null;
}

export function scenarioSummary(sc: Scenario, lib: RecordedLibrary | null) {
  return {
    id: sc.id,
    domain: sc.domain,
    title: sc.title,
    summary: sc.summary,
    oneline: sc.oneline ?? sc.summary,
    parts: sc.parts ?? [],
    note: sc.note,
    findings: { ...clipStatus(lib, sc.findings_clip.clip_id), text_ta: sc.findings_clip.text_ta ?? null, text_en: sc.findings_clip.text_en ?? null },
    answer: sc.answer === null ? null : 'clip' in sc.answer ? { kind: 'clip' as const, ...clipStatus(lib, sc.answer.clip.clip_id), text_ta: sc.answer.clip.text_ta ?? null, text_en: sc.answer.clip.text_en ?? null } : { kind: 'typed' as const, text_id: sc.answer.text_id },
    texts: sc.texts.map((t) => ({ text_id: t.text_id, label: t.label, text_ta: t.text_ta, text_en: t.text_en ?? null })),
    customer_lines: sc.customer_lines.map((l) => ({ line_id: l.line_id, text_hi: l.text_hi, text_en: l.text_en ?? null, ...clipStatus(lib, l.clip_id) })),
    price_edit: sc.price_edit,
  };
}
export type ScenarioSummary = ReturnType<typeof scenarioSummary>;

const StartBody = z.strictObject({ scenario_id: z.string().max(8), command_id: z.string().regex(/^[A-Za-z0-9_:-]{1,128}$/) });

export function sampleRoutes(s: Services, cookieNames: { garage: string; customer: string }): Router {
  const r = Router();
  const limiter = new RateLimiter(20, 60_000, () => s.now().getTime());
  r.use((_req, res, next) => {
    if (!s.config.sampleEnabled || !s.library) return void res.status(404).json({ code: 'not_found', message: 'No such API route' });
    next();
  });

  r.get('/scenarios', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ scenarios: s.scenarios.filter((sc) => scenarioOffered(sc, s.library)).map((sc) => scenarioSummary(sc, s.library)), audio: s.config.sampleAudio, recorded_at: s.library!.manifest.generated_at || null });
  });

  r.post('/start', async (req: Request, res: Response) => {
    if (!limiter.hit(req.ip ?? 'unknown')) return void res.status(429).json({ code: 'RATE_LIMITED', message: 'Too many samples started. Wait a minute.' });
    const b = StartBody.safeParse(req.body ?? {});
    if (!b.success) return void res.status(400).json({ code: 'INVALID_REQUEST', message: 'scenario_id and command_id are required' });
    const sc = s.scenarios.find((x) => x.id === b.data.scenario_id && scenarioOffered(x, s.library));
    if (!sc) return void res.status(404).json({ code: 'NO_SCENARIO', message: 'No such sample scenario' });
    const caseId = sampleCaseId(sc.id, b.data.command_id, sc.domain);
    if (!s.store.get(caseId)) {
      // B11: a public demo must not fill disk or memory: keep at most GL_MAX_SAMPLE_CASES demo cases, removing the
      // oldest first (its visitor sees "This guided demo has ended"). Live cases are never touched.
      const demo = s.store.caseIds().filter((id) => s.isSampleCase(id));
      if (demo.length >= s.config.maxSampleCases) {
        const opened = (id: string) => String((s.store.get(id)?.lines[0]?.event as { at?: string } | undefined)?.at ?? '');
        const oldest = [...demo].sort((a, b) => opened(a).localeCompare(opened(b))).slice(0, demo.length - s.config.maxSampleCases + 1);
        for (const id of oldest) await s.deleteCase(id);
      }
      const opened = await s.exec(caseId, { command_id: `${b.data.command_id}-open`, type: 'open_case', actor: 'mechanic', source: 'tap', case_id: caseId, vehicle_label: sc.vehicle_label, customer_language: sc.customer_language, customer_name: sc.customer_name, customer_name_ta: sc.customer_name_ta });
      if (!opened.ok) return void res.status(500).json({ code: opened.code, message: opened.message });
      const linkId = `l${randomBytes(9).toString('base64url')}`;
      const link = await s.exec(caseId, { command_id: `${b.data.command_id}-link`, case_id: caseId, type: 'issue_link', actor: 'mechanic', source: 'tap', link_id: linkId });
      if (!link.ok) return void res.status(500).json({ code: link.code, message: link.message });
      await s.tokens.issue(caseId, linkId, SAMPLE_TTL_MS); // the raw token is not needed: the session is set directly
    }
    const st = s.store.get(caseId)!.state;
    const linkId = st.customer_link?.link_id ?? null;
    if (!linkId || !s.tokens.isActive(linkId)) return void res.status(409).json({ code: 'NO_ACTIVE_LINK', message: 'This sample case has no active customer link. Start a new sample.' });
    const customer = await s.sessions.create('customer', SAMPLE_TTL_MS, caseId, linkId);
    const garage = await s.sessions.create('garage', SAMPLE_TTL_MS, caseId);
    setSessionCookie(req, res, cookieNames.customer, customer, SAMPLE_TTL_MS);
    setSessionCookie(req, res, cookieNames.garage, garage, SAMPLE_TTL_MS);
    res.status(201).json({ ok: true, case_id: caseId, scenario_id: sc.id });
  });

  /** Leave the sample: end both sample sessions in this browser and clear both cookies. */
  r.post('/leave', async (req, res) => {
    const jar = parseCookies(req.headers.cookie);
    const g = s.sessions.lookup(jar[cookieNames.garage], 'garage');
    const c = s.sessions.lookup(jar[cookieNames.customer], 'customer');
    if (g?.case_id && s.isSampleCase(g.case_id)) {
      await s.sessions.revoke(jar[cookieNames.garage]!);
      clearSessionCookie(req, res, cookieNames.garage);
    }
    if (c?.case_id && s.isSampleCase(c.case_id)) {
      await s.sessions.revoke(jar[cookieNames.customer]!);
      clearSessionCookie(req, res, cookieNames.customer);
    }
    res.json({ ok: true });
  });

  /** The audio of a clip, when it exists in this checkout (maintainer clips are committed; synthetic ones are not). */
  r.get('/clips/:clip_id', (req, res) => {
    const c = s.library!.clip(String(req.params['clip_id']));
    const file = c ? s.library!.clipPath(c) : null;
    if (!c || !file) return void res.status(404).json({ code: 'CLIP_NOT_AVAILABLE', message: 'This recording is not in this copy of the app.' });
    res.setHeader('Content-Type', c.mime);
    res.setHeader('Cache-Control', 'no-store');
    res.send(readFileSync(file));
  });

  return r;
}
