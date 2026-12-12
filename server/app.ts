import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { isLiveAvailable, publicConfig } from './config.ts';
import { customerLinkRoute, apiRoutes } from './routes.ts';
import { diagReport } from './diag.ts';
import { SIGNATURE_ALGORITHM } from './signing.ts';
import { applyTrustProxy, redactPath, securityHeadersFor } from './security.ts';
import type { NetGuard } from './net-guard.ts';
import type { Services } from './services.ts';

export const LIVE_STATUS_PLACEHOLDER = '<!--gl:live-status-->';
export const LIVE_STATUS_TEXT = {
  connected: 'Speech provider connected',
  notSet: 'Speech provider key not set',
} as const;

const NEUTRAL_LINK_HTML =
  '<p data-neutral="link">This link is no longer valid. Please ask the garage for a new link.</p>' +
  '<p lang="hi">यह लिंक अब मान्य नहीं है। कृपया गैराज से नया लिंक माँगिए।</p>';

/** Server-rendered status line inside the static shell, so the keyless state is visible before JS runs. */
export function liveStatusMarkup(liveAvailable: boolean): string {
  const text = liveAvailable ? LIVE_STATUS_TEXT.connected : LIVE_STATUS_TEXT.notSet;
  return `<p data-live="${liveAvailable ? 'true' : 'false'}">${text}</p>`;
}

export function createApp(s: Services, guard: NetGuard | null = null): Express {
  const { config } = s;
  const app = express();
  app.disable('x-powered-by');
  applyTrustProxy(app, config.trustProxy);

  // Access log: method, redacted path (no tokens, no query strings), status, duration. Never cookies.
  app.use((req, res, next) => {
    const t0 = process.hrtime.bigint();
    res.on('finish', () => {
      const ms = Number(process.hrtime.bigint() - t0) / 1e6;
      s.log(`${req.method} ${redactPath(req.originalUrl)} ${res.statusCode} ${ms.toFixed(1)}ms`);
    });
    next();
  });
  app.use(securityHeadersFor({ wasm: config.voice }));
  app.use(express.json({ limit: '32kb' }));

  // B11: a liveness probe for hosts (load balancers): no data, no state, no headers beyond the defaults
  app.get('/healthz', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.type('text/plain').send('ok');
  });
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', time: s.now().toISOString(), mode: config.mode, ...(guard ? { outbound_requests_blocked: guard.blocked() } : {}) });
  });
  app.get('/api/config', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(publicConfig(config));
  });
  // DEC-321: the public half of the signing key (origin check for signed heads); 404 when this server does not sign.
  app.get('/api/signing-key', (_req, res) => {
    const k = s.signer.key;
    if (!k) return void res.status(404).json({ code: 'SIGNING_DISABLED', message: 'This server does not sign records' });
    res.setHeader('Cache-Control', 'no-store');
    res.json({ key_id: k.keyId, public_key_pem: k.publicKeyPem, algorithm: SIGNATURE_ALGORITHM });
  });
  const startedAt = s.now();
  app.get('/api/diag', async (_req, res, next) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      res.json(await diagReport(s, guard, startedAt));
    } catch (e) {
      next(e);
    }
  });
  app.use('/api', apiRoutes(s));
  app.use('/api', (_req, res) => {
    res.status(404).json({ code: 'not_found', message: 'No such API route' });
  });

  const distDir = path.resolve(config.clientDist);
  const indexPath = path.join(distDir, 'index.html');
  const indexTemplate = existsSync(indexPath) ? readFileSync(indexPath, 'utf8') : null;
  const shell = (status: string) => (indexTemplate ?? '<!doctype html><html><body><div id="root"><h1>Greenlight</h1><!--gl:live-status--></div></body></html>').replace(LIVE_STATUS_PLACEHOLDER, status);

  app.get('/c/:token', customerLinkRoute(s, () => shell(NEUTRAL_LINK_HTML)));

  app.use(express.static(distDir, { index: false, maxAge: '1h' }));

  // B7: the component gallery is a QA tool, not part of the product: 404 unless GL_DESIGN=1.
  app.get('/design', (_req, res, next) => {
    if (!config.designGallery) return void res.status(404).type('text/plain').send('Not found');
    next();
  });

  // Client-route fallback: every non-API GET returns the app shell.
  app.get('/{*splat}', (_req, res) => {
    if (indexTemplate === null) {
      res.status(503).type('text/plain').send('Greenlight client is not built. Run "npm run build".');
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.type('html').send(shell(liveStatusMarkup(isLiveAvailable(config))));
  });

  // Errors: plain {code, message}; never echo request data.
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status = typeof err === 'object' && err !== null && 'status' in err && typeof err.status === 'number' ? err.status : 500;
    if (status >= 500) s.log(`error: ${err instanceof Error ? err.message : 'unknown'}`);
    const code = status === 400 ? 'INVALID_JSON' : status === 413 ? 'TOO_LARGE' : 'INTERNAL';
    const message = status === 400 ? 'The request body is not valid JSON' : status === 413 ? 'The upload is too large (2 MB at most)' : 'Something went wrong';
    res.status(status).json({ code, message, ...(status === 413 ? { category: 'too_large' } : {}) });
  });

  return app;
}
