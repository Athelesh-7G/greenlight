// Access control and secrecy over HTTP (GL-16, PLAN 7.4, B2 A, A4).
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { cmd, customerFor, FAKE_KEY, login, makeKit, PASSCODE, seededCase, type Kit } from './test-kit.ts';

let kit: Kit;
afterEach(async () => kit?.close());

describe('garage passcode (PLAN 7.4)', () => {
  it('is required when a speech key is set', async () => {
    kit = await makeKit();
    expect((await kit.garage.get('/api/cases')).status).toBe(401);
    expect((await kit.garage.post('/api/garage/login').send({ passcode: 'wrong-pass' })).status).toBe(401);
    await login(kit);
    expect((await kit.garage.get('/api/cases')).status).toBe(200);
    expect((await kit.garage.get('/api/garage/status')).body).toEqual({ login_required: true, logged_in: true, configured: true, sample_case: null, live_clip: false, sample_enabled: false, guided_url: null });
  });
  it('is optional when there is no key and no passcode (keyless dev)', async () => {
    kit = await makeKit({ SARVAM_API_KEY: '', GARAGE_PASSCODE: '' });
    expect((await kit.garage.get('/api/cases')).status).toBe(200);
    expect((await kit.garage.get('/api/garage/status')).body).toMatchObject({ login_required: false });
  });
  it('a key without a passcode locks the garage instead of opening it', async () => {
    kit = await makeKit({ GARAGE_PASSCODE: '' });
    expect((await kit.garage.get('/api/cases')).status).toBe(503);
    expect((await kit.garage.post('/api/garage/login').send({ passcode: 'anything' })).body.code).toBe('PASSCODE_NOT_CONFIGURED');
  });
  it('login is rate limited to 5 attempts per minute per IP', async () => {
    kit = await makeKit();
    const codes: number[] = [];
    for (let i = 0; i < 6; i += 1) codes.push((await kit.garage.post('/api/garage/login').send({ passcode: `wrong-${i}` })).status);
    expect(codes).toEqual([401, 401, 401, 401, 401, 429]);
    expect((await kit.garage.post('/api/garage/login').send({ passcode: PASSCODE })).status).toBe(429);
  });
  it('cookies are HttpOnly and SameSite=Lax, Secure only when the trusted proxy says https', async () => {
    kit = await makeKit();
    const plain = await request(kit.app).post('/api/garage/login').send({ passcode: PASSCODE });
    const c = String(plain.headers['set-cookie']);
    expect(c).toMatch(/gl_garage=/);
    expect(c).toMatch(/HttpOnly/);
    expect(c).toMatch(/SameSite=Lax/);
    expect(c).not.toMatch(/Secure/);
    const viaTunnel = await request(kit.app).post('/api/garage/login').set('X-Forwarded-Proto', 'https').send({ passcode: PASSCODE });
    expect(String(viaTunnel.headers['set-cookie'])).toMatch(/Secure/);
  });
});

describe('trust proxy (A4)', () => {
  it('a forged X-Forwarded-Proto from an untrusted peer does not make cookies Secure', async () => {
    // Trust only private ranges, not loopback: the test client (127.0.0.1) is then an untrusted peer.
    kit = await makeKit({ GL_TRUST_PROXY: 'uniquelocal' });
    const r = await request(kit.app).post('/api/garage/login').set('X-Forwarded-Proto', 'https').send({ passcode: PASSCODE });
    expect(r.status).toBe(200);
    expect(String(r.headers['set-cookie'])).not.toMatch(/Secure/);
    // req.secure itself, with the same trust setting applied to a probe app.
    const express = (await import('express')).default;
    const { applyTrustProxy } = await import('./security.ts');
    const probe = express();
    applyTrustProxy(probe, 'uniquelocal');
    probe.get('/p', (req, res) => {
      res.json({ secure: req.secure, protocol: req.protocol });
    });
    expect((await request(probe).get('/p').set('X-Forwarded-Proto', 'https')).body).toEqual({ secure: false, protocol: 'http' });
    const trusting = express();
    applyTrustProxy(trusting, 'loopback');
    trusting.get('/p', (req, res) => {
      res.json({ secure: req.secure });
    });
    expect((await request(trusting).get('/p').set('X-Forwarded-Proto', 'https')).body).toEqual({ secure: true });
  });
  it('the default trusts loopback, link-local and private ranges only', async () => {
    kit = await makeKit();
    const trust = kit.app.get('trust proxy fn') as (addr: string, i: number) => boolean;
    expect(trust('127.0.0.1', 0)).toBe(true);
    expect(trust('172.17.0.1', 0)).toBe(true);
    expect(trust('203.0.113.5', 0)).toBe(false);
    expect(trust('8.8.8.8', 0)).toBe(false);
  });
});

describe('customer links and isolation (GL-16)', () => {
  it('a customer cookie cannot reach mechanic routes; a garage cookie alone cannot confirm', async () => {
    kit = await makeKit();
    await login(kit);
    const { caseId, ids } = await seededCase(kit);
    const { customer } = await customerFor(kit, caseId);
    for (const [method, url] of [['get', '/api/cases'], ['get', `/api/cases/${caseId}`], ['post', `/api/cases/${caseId}/send`], ['get', '/api/rate-card']] as const) {
      const r = await customer[method](url).send({ command_id: cmd() });
      expect([401, 403], `${method} ${url}`).toContain(r.status);
    }
    const sel = await customer.post('/api/me/selection').send({ command_id: cmd(), item_ids: [ids.brake], deferred_item_ids: [] });
    const selectionId = sel.body.view.selection.selection_id;
    const r = await kit.garage.post('/api/me/confirm').send({ command_id: cmd(), selection_id: selectionId, expected_total_paise: 45000 });
    expect(r.status).toBe(401);
    expect(kit.services.store.get(caseId)!.state.items[ids.brake]!.state).toBe('SENT');
  });

  it('customer A cannot read or act on case B', async () => {
    kit = await makeKit();
    await login(kit);
    const a = await seededCase(kit);
    const b = await seededCase(kit);
    const { customer: custA } = await customerFor(kit, a.caseId);
    const bSel = await (await customerFor(kit, b.caseId)).customer.post('/api/me/selection').send({ command_id: cmd(), item_ids: [b.ids.brake], deferred_item_ids: [] });
    const bSelId = bSel.body.view.selection.selection_id as string;
    const me = await custA.get('/api/me');
    expect(JSON.stringify(me.body)).not.toContain(b.caseId);
    expect((await custA.get(`/api/me/selection/${bSelId}/audio`)).status).toBe(404);
    expect((await custA.post('/api/me/confirm').send({ command_id: cmd(), selection_id: bSelId, expected_total_paise: 45000 })).status).toBe(409);
    expect((await custA.post('/api/me/selection').send({ command_id: cmd(), item_ids: [b.ids.brake], deferred_item_ids: [] })).status).toBe(404);
    expect(kit.services.store.get(b.caseId)!.state.items[b.ids.brake]!.state).toBe('SENT');
  });

  it('wrong and revoked tokens give the neutral page; revoking also ends the customer session', async () => {
    kit = await makeKit();
    await login(kit);
    const { caseId } = await seededCase(kit);
    const { customer, token } = await customerFor(kit, caseId);
    const wrong = await request(kit.app).get('/c/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA');
    expect(wrong.status).toBe(404);
    expect(wrong.text).toContain('This link is no longer valid');
    expect((await customer.get('/api/me')).status).toBe(200);
    expect((await kit.garage.delete(`/api/cases/${caseId}/link`).send({ command_id: cmd() })).status).toBe(200);
    expect((await customer.get('/api/me')).status).toBe(401);
    const revoked = await request(kit.app).get(`/c/${token}`);
    expect(revoked.status).toBe(404);
    expect(revoked.text).toContain('This link is no longer valid');
  });

  it('regenerating a link invalidates the old one', async () => {
    kit = await makeKit();
    await login(kit);
    const { caseId } = await seededCase(kit);
    const first = await customerFor(kit, caseId);
    const second = await customerFor(kit, caseId);
    expect((await request(kit.app).get(`/c/${first.token}`)).status).toBe(404);
    expect((await first.customer.get('/api/me')).status).toBe(401);
    expect((await second.customer.get('/api/me')).status).toBe(200);
  });

  it('the token never appears in logs, customer responses, SSE or persisted files; tokens are stored hashed', async () => {
    kit = await makeKit();
    await login(kit);
    const { caseId, ids } = await seededCase(kit);
    const { customer, token } = await customerFor(kit, caseId);
    const bodies = [
      JSON.stringify((await customer.get('/api/me')).body),
      JSON.stringify((await customer.post('/api/me/budget').send({ command_id: cmd(), amount_paise: 70000 })).body),
      JSON.stringify((await customer.post('/api/me/selection').send({ command_id: cmd(), item_ids: [ids.brake], deferred_item_ids: [] })).body),
      JSON.stringify((await kit.garage.get(`/api/cases/${caseId}`)).body),
      (await request(kit.app).get(`/c/${token}x`)).text,
    ];
    for (const b of bodies) expect(b).not.toContain(token);
    expect(kit.logs.join('\n')).not.toContain(token);
    expect(kit.logs.some((l) => l.includes('/c/[redacted]'))).toBe(true);
    const { readdirSync, readFileSync } = await import('node:fs');
    const path = await import('node:path');
    const dataDir = path.join(kit.dir, 'data');
    const files = readdirSync(dataDir, { recursive: true }) as string[];
    for (const f of files) {
      const full = path.join(dataDir, f);
      try {
        expect(readFileSync(full, 'utf8'), f).not.toContain(token);
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'EISDIR') throw e;
      }
    }
    expect(readFileSync(path.join(dataDir, 'tokens.json'), 'utf8')).toMatch(/"hash": ?"[0-9a-f]{64}"/);
  });

  it('customer responses never include ledger hashes, provider names or mechanic-only data', async () => {
    kit = await makeKit();
    await login(kit);
    const { caseId, ids } = await seededCase(kit);
    const { customer } = await customerFor(kit, caseId);
    const sel = await customer.post('/api/me/selection').send({ command_id: cmd(), item_ids: [ids.brake], deferred_item_ids: [] });
    const text = JSON.stringify(sel.body);
    expect(text).not.toMatch(/[0-9a-f]{64}/);
    expect(text).not.toMatch(/sarvam|bulbul|stub\//i);
    expect(text).not.toMatch(/"feed"|"price_source"|"urgency_source"|"spend"|case_id|FAKE|garage_name/);
    expect(text).not.toContain(FAKE_KEY);
  });

  it('sets security headers including a strict CSP with no remote origins', async () => {
    kit = await makeKit();
    const r = await request(kit.app).get('/');
    expect(r.headers['referrer-policy']).toBe('no-referrer');
    expect(r.headers['x-content-type-options']).toBe('nosniff');
    const csp = r.headers['content-security-policy'] as string;
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toMatch(/https?:\/\//);
  });
});

describe('B6 framing: only the two sample panes may be framed, and only by this origin', async () => {
  const { makeKit: mk } = await import('./test-kit.ts');
  it('frame-ancestors is self for /sample/garage/:id and /sample/customer, none everywhere else', async () => {
    const kit = await mk({ SARVAM_API_KEY: '', GARAGE_PASSCODE: '' });
    const csp = async (url: string) => (await kit.garage.get(url)).headers['content-security-policy'] as string;
    expect(await csp('/sample/garage/s-s1-0123456789ab')).toContain("frame-ancestors 'self'");
    expect(await csp('/sample/customer')).toContain("frame-ancestors 'self'");
    expect(await csp('/sample/verify')).toContain("frame-ancestors 'self'");
    for (const url of ['/', '/sample', '/sample/run/s-s1-0123456789ab', '/garage', '/garage/case/x', '/c', '/verify', '/api/health']) expect(await csp(url)).toContain("frame-ancestors 'none'");
    await kit.close();
  });
});

describe('DEC-308: the CSP allows WebAssembly compilation only with GL_VOICE=1', async () => {
  const { makeKit: mk } = await import('./test-kit.ts');
  it("adds 'wasm-unsafe-eval' to script-src (never 'unsafe-eval') with the flag; flag off is unchanged", async () => {
    const on = await mk({ GL_VOICE: '1' });
    const off = await mk({});
    for (const url of ['/', '/sample/customer']) {
      const a = (await on.garage.get(url)).headers['content-security-policy'] as string;
      const b = (await off.garage.get(url)).headers['content-security-policy'] as string;
      expect(a).toContain("script-src 'self' 'wasm-unsafe-eval';");
      expect(a).not.toContain("'unsafe-eval'");
      expect(b).toContain("script-src 'self';");
      expect(b).not.toContain('wasm-unsafe-eval');
      expect(a.replace(" 'wasm-unsafe-eval'", '')).toBe(b);
    }
    await on.close();
    await off.close();
  });
});
