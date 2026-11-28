import express, { type Express } from 'express';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { type Config, isLiveAvailable, publicConfig } from './config.ts';

export const LIVE_STATUS_PLACEHOLDER = '<!--gl:live-status-->';
export const LIVE_STATUS_TEXT = {
  connected: 'Speech provider connected',
  notSet: 'Speech provider key not set',
} as const;

export interface AppDeps {
  readonly config: Config;
  readonly now: () => Date;
}

/** Server-rendered status line inside the static shell, so the keyless state is visible before JS runs. */
export function liveStatusMarkup(liveAvailable: boolean): string {
  const text = liveAvailable ? LIVE_STATUS_TEXT.connected : LIVE_STATUS_TEXT.notSet;
  return `<p data-live="${liveAvailable ? 'true' : 'false'}">${text}</p>`;
}

export function createApp({ config, now }: AppDeps): Express {
  const app = express();
  app.disable('x-powered-by');

  app.use((_req, res, next) => {
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Permissions-Policy', 'microphone=(self), camera=(), geolocation=()');
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', time: now().toISOString() });
  });

  app.get('/api/config', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(publicConfig(config));
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'not_found' });
  });

  const distDir = path.resolve(config.clientDist);
  const indexPath = path.join(distDir, 'index.html');
  const indexTemplate = existsSync(indexPath) ? readFileSync(indexPath, 'utf8') : null;

  app.use(express.static(distDir, { index: false, maxAge: '1h' }));

  // Client-route fallback: every non-API GET returns the app shell.
  app.get('/{*splat}', (_req, res) => {
    if (indexTemplate === null) {
      res.status(503).type('text/plain').send('Greenlight client is not built. Run "npm run build".');
      return;
    }
    const html = indexTemplate.replace(LIVE_STATUS_PLACEHOLDER, liveStatusMarkup(isLiveAvailable(config)));
    res.setHeader('Cache-Control', 'no-store');
    res.type('html').send(html);
  });

  return app;
}
