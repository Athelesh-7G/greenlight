// The garage and customer auth guards, shared by server/routes.ts and server/voice-routes.ts (DEC-210 follow-up):
// one definition, so a voice route is refused exactly like every other route.
import type { NextFunction, Request, Response } from 'express';
import { garageAccess } from './config.ts';
import { parseCookies } from './security.ts';
import type { Services } from './services.ts';

export const GARAGE_COOKIE = 'gl_garage';
export const CUSTOMER_COOKIE = 'gl_customer';

function fail(res: Response, status: number, code: string, message: string): void {
  res.status(status).json({ code, message });
}

export function makeGuards(s: Services) {
  const cookies = (req: Request) => parseCookies(req.headers.cookie);
  const customerSession = (req: Request) => {
    const raw = cookies(req)[CUSTOMER_COOKIE];
    const sess = s.sessions.lookup(raw, 'customer');
    if (!sess || !sess.case_id || !s.tokens.isActive(sess.link_id) || !s.store.get(sess.case_id)) return null;
    return { ...sess, case_id: sess.case_id, raw: raw! };
  };

  function requireGarage(req: Request, res: Response, next: NextFunction): void {
    // B6: a garage session bound to one case comes only from POST /api/sample/start. It opens that sample case and
    // nothing else (no other case, no new case), with or without a passcode, so live-mode auth is unchanged.
    const garageSess = s.sessions.lookup(cookies(req)[GARAGE_COOKIE], 'garage');
    const scoped = garageSess?.case_id && s.isSampleCase(garageSess.case_id) ? garageSess.case_id : null;
    const cust = customerSession(req);
    if (cust && !(scoped && cust.case_id === scoped)) {
      fail(res, 403, 'CUSTOMER_SESSION', 'This browser is signed in as a customer. Use another browser profile for the garage.');
      return;
    }
    if (scoped) {
      const m = /^\/cases\/([^/]+)/.exec(req.path);
      const allowed = (req.method === 'GET' && (req.path === '/rate-card' || req.path === '/cases')) || (m !== null && decodeURIComponent(m[1]!) === scoped);
      if (!allowed) {
        fail(res, 403, 'SAMPLE_SESSION', 'This browser is in a sample. Leave the sample to open the garage.');
        return;
      }
      res.locals['scopedCase'] = scoped;
      return next();
    }
    const access = garageAccess(s.config);
    if (access === 'open') return next();
    if (access === 'misconfigured') {
      fail(res, 503, 'PASSCODE_NOT_CONFIGURED', 'Set GARAGE_PASSCODE: a speech key is configured, so the garage needs a passcode.');
      return;
    }
    if (garageSess) return next();
    fail(res, 401, 'LOGIN_REQUIRED', 'Enter the garage passcode.');
  }

  function requireCustomer(req: Request, res: Response, next: NextFunction): void {
    const sess = customerSession(req);
    if (!sess) return fail(res, 401, 'NO_SESSION', 'This link is no longer valid. Please ask the garage for a new link.');
    res.locals['caseId'] = sess.case_id;
    next();
  }

  return { customerSession, requireGarage, requireCustomer };
}

export type Guards = ReturnType<typeof makeGuards>;
