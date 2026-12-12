// HTTP security primitives: trust proxy, headers, cookies, rate limits, constant-time comparison.
import { createHash, timingSafeEqual } from 'node:crypto';
import type { Express, NextFunction, Request, Response } from 'express';

/** A4: trust X-Forwarded-* only from the listed peers (default: loopback, link-local, private ranges). */
export function applyTrustProxy(app: Express, value: string): void {
  const list = value.split(',').map((s) => s.trim()).filter(Boolean);
  app.set('trust proxy', list.length > 0 ? list : false);
}

export const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

/** B6: only the two sample panes may be framed, and only by this same origin (the /sample split screen). */
export const SAMPLE_PANE = /^\/sample\/(garage\/[A-Za-z0-9_-]+|customer|verify)\/?$/;
export const CSP_SAMPLE_PANE = CSP.replace("frame-ancestors 'none'", "frame-ancestors 'self'");

/**
 * DEC-308: with GL_VOICE=1 the self-hosted voice-activity detector compiles its WebAssembly runtime, which needs
 * 'wasm-unsafe-eval' (WebAssembly compilation only; JavaScript eval stays blocked). Flag off: the CSP is unchanged.
 */
export const withWasm = (csp: string): string => csp.replace("script-src 'self'", "script-src 'self' 'wasm-unsafe-eval'");

export function securityHeadersFor(opts: { wasm: boolean }) {
  const main = opts.wasm ? withWasm(CSP) : CSP;
  const pane = opts.wasm ? withWasm(CSP_SAMPLE_PANE) : CSP_SAMPLE_PANE;
  return (req: Request, res: Response, next: NextFunction): void => {
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Permissions-Policy', 'microphone=(self), camera=(), geolocation=()');
    res.setHeader('Content-Security-Policy', SAMPLE_PANE.test(req.path) ? pane : main);
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    next();
  };
}
export const securityHeaders = securityHeadersFor({ wasm: false });

export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    const v = part.slice(i + 1).trim();
    if (k && !(k in out)) {
      try {
        out[k] = decodeURIComponent(v);
      } catch {
        out[k] = v;
      }
    }
  }
  return out;
}

export function setSessionCookie(req: Request, res: Response, name: string, value: string, maxAgeMs: number): void {
  res.cookie(name, value, { httpOnly: true, sameSite: 'lax', secure: req.secure, path: '/', maxAge: maxAgeMs });
}

export function clearSessionCookie(req: Request, res: Response, name: string): void {
  res.clearCookie(name, { httpOnly: true, sameSite: 'lax', secure: req.secure, path: '/' });
}

/** Constant-time string comparison (hash both sides so lengths match). */
export function safeEqual(a: string, b: string): boolean {
  const ha = createHash('sha256').update(a, 'utf8').digest();
  const hb = createHash('sha256').update(b, 'utf8').digest();
  return timingSafeEqual(ha, hb);
}

/** Fixed-window in-memory rate limiter. */
export class RateLimiter {
  private readonly hits = new Map<string, { start: number; count: number }>();
  private readonly limit: number;
  private readonly windowMs: number;
  private readonly now: () => number;

  constructor(limit: number, windowMs: number, now: () => number) {
    this.limit = limit;
    this.windowMs = windowMs;
    this.now = now;
  }

  /** Counts a hit; returns false when the key is over its limit for the current window. */
  hit(key: string): boolean {
    const t = this.now();
    const w = this.hits.get(key);
    if (!w || t - w.start >= this.windowMs) {
      this.hits.set(key, { start: t, count: 1 });
      if (this.hits.size > 10_000) this.prune(t);
      return true;
    }
    w.count += 1;
    return w.count <= this.limit;
  }

  private prune(t: number): void {
    for (const [k, w] of this.hits) if (t - w.start >= this.windowMs) this.hits.delete(k);
  }
}

/** Access-log path redaction: customer tokens never reach logs; query strings are dropped. */
export function redactPath(url: string): string {
  const pathOnly = url.split('?')[0] ?? '';
  return pathOnly.replace(/^\/c\/[^/]+/, '/c/[redacted]');
}
