// B5 hardening: a process restart mid-case (same data directory) replays the case and continues with the same cookies;
// a cookie that no longer exists gets a clear 401 (the client shows "open the link again" / the login screen).
// The Docker-level restart is scripts/restart-check.sh.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from './app.ts';
import { loadConfig } from './config.ts';
import { createServices, type Services } from './services.ts';
import { cmd, FAKE_KEY, PASSCODE, stubStt, stubTranslate, stubTts } from './test-kit.ts';

const dirs: string[] = [];
const running: Services[] = [];
afterEach(() => {
  for (const s of running.splice(0)) s.stop();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function setup() {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'gl-restart-'));
  dirs.push(dir);
  const dist = path.join(dir, 'dist');
  mkdirSync(dist, { recursive: true });
  writeFileSync(path.join(dist, 'index.html'), '<!doctype html><html><body><div id="root"></div><!--gl:live-status--></body></html>');
  const boot = async (passcode = PASSCODE) => {
    const config = loadConfig({ SARVAM_API_KEY: FAKE_KEY, GARAGE_PASSCODE: passcode, DATA_DIR: path.join(dir, 'data'), CLIENT_DIST: dist });
    const s = await createServices(config, { ttsProvider: stubTts(), sttProvider: stubStt(), translateProvider: stubTranslate(), log: () => {} });
    running.push(s);
    return { s, app: createApp(s) };
  };
  return { boot };
}

const cookieOf = (res: request.Response) => (res.headers['set-cookie'] as unknown as string[] | undefined)?.map((c) => c.split(';')[0]).join('; ') ?? '';

describe('B5 restart mid-case (same data directory)', () => {
  it('the case replays, both cookies still work, and Deepak confirms the selection he made before the restart', async () => {
    const env = setup();
    let { s, app } = await env.boot();
    const garage = cookieOf(await request(app).post('/api/garage/login').send({ passcode: PASSCODE }));
    const g = (m: 'get' | 'post', url: string) => request(app)[m](url).set('Cookie', garage);
    const caseId = (await g('post', '/api/cases').send({ command_id: cmd(), vehicle_label: 'Restart bike', customer_language: 'hi', customer_name: 'Deepak' })).body.case_id as string;
    for (const key of ['brake_pad_set', 'chain_set']) await g('post', `/api/cases/${caseId}/items`).send({ command_id: cmd(), key, qty: 1, urgency: 'unspecified' });
    await g('post', `/api/cases/${caseId}/send`).send({ command_id: cmd() });
    const link = (await g('post', `/api/cases/${caseId}/link`).send({ command_id: cmd() })).body.link_url as string;
    const customer = cookieOf(await request(app).get(`/c/${link.split('/c/')[1]}`));
    const me = (await request(app).get('/api/me').set('Cookie', customer)).body.view;
    const sel = await request(app).post('/api/me/selection').set('Cookie', customer).send({ command_id: cmd(), item_ids: me.items.map((i: { item_id: string }) => i.item_id), deferred_item_ids: [] });
    const selectionId = sel.body.view.selection.selection_id as string;
    const linesBefore = s.store.get(caseId)!.lines.length;

    // Restart: stop the process's services, boot new ones on the same directory.
    s.stop();
    ({ s, app } = await env.boot());
    expect(s.store.get(caseId)!.integrity).toBe('OK');
    expect(s.store.get(caseId)!.lines.length).toBe(linesBefore);
    const again = await request(app).get('/api/me').set('Cookie', customer);
    expect(again.status).toBe(200);
    expect(again.body.view.selection).toMatchObject({ selection_id: selectionId, status: 'ACTIVE' });
    const confirm = await request(app).post('/api/me/confirm').set('Cookie', customer).send({ command_id: cmd(), selection_id: selectionId, expected_total_paise: 57000 });
    expect(confirm.status).toBe(200);
    const receipt = await request(app).get(`/api/cases/${caseId}/receipt`).set('Cookie', garage);
    expect(receipt.status).toBe(200);
    expect(receipt.body.receipt.total_paise).toBe(57000);
  });
});

describe('B5 session expiry', () => {
  it('an unknown customer cookie gets 401 NO_SESSION with a plain message; an unknown garage cookie gets 401 LOGIN_REQUIRED', async () => {
    const { boot } = setup();
    const { app } = await boot();
    const c = await request(app).get('/api/me').set('Cookie', 'gl_customer=not-a-real-session-0123456789abcdef');
    expect([c.status, c.body.code]).toEqual([401, 'NO_SESSION']);
    expect(c.body.message).toBe('This link is no longer valid. Please ask the garage for a new link.');
    const g = await request(app).get('/api/cases').set('Cookie', 'gl_garage=not-a-real-session-0123456789abcdef');
    expect([g.status, g.body.code]).toEqual([401, 'LOGIN_REQUIRED']);
    const st = await request(app).get('/api/garage/status').set('Cookie', 'gl_garage=not-a-real-session-0123456789abcdef');
    expect(st.body).toMatchObject({ login_required: true, logged_in: false });
    // The page itself still renders (the client then shows the message or the login), never a blank 500.
    expect((await request(app).get('/c').set('Cookie', 'gl_customer=gone')).status).toBe(200);
    expect((await request(app).get('/garage').set('Cookie', 'gl_garage=gone')).status).toBe(200);
  });

  it('a customer session revoked when the garage revokes the link gets the same 401', async () => {
    const { boot } = setup();
    const { app } = await boot();
    const garage = cookieOf(await request(app).post('/api/garage/login').send({ passcode: PASSCODE }));
    const caseId = (await request(app).post('/api/cases').set('Cookie', garage).send({ command_id: cmd(), vehicle_label: 'Bike', customer_language: 'hi' })).body.case_id as string;
    const link = (await request(app).post(`/api/cases/${caseId}/link`).set('Cookie', garage).send({ command_id: cmd() })).body.link_url as string;
    const customer = cookieOf(await request(app).get(`/c/${link.split('/c/')[1]}`));
    expect((await request(app).get('/api/me').set('Cookie', customer)).status).toBe(200);
    await request(app).delete(`/api/cases/${caseId}/link`).set("Cookie", garage).send({ command_id: cmd() });
    const after = await request(app).get('/api/me').set('Cookie', customer);
    expect([after.status, after.body.code]).toEqual([401, 'NO_SESSION']);
  });
});

// Batch E (D8, DEC-187): a restart under a different GARAGE_PASSCODE signs out the garage, never Deepak.
describe('D8 restart with a changed GARAGE_PASSCODE', () => {
  it('the old garage cookie gets 401 and the new passcode logs in; the customer cookie still opens the case', async () => {
    const env = setup();
    let { s, app } = await env.boot();
    const garage = cookieOf(await request(app).post('/api/garage/login').send({ passcode: PASSCODE }));
    const caseId = (await request(app).post('/api/cases').set('Cookie', garage).send({ command_id: cmd(), vehicle_label: 'Passcode bike', customer_language: 'hi', customer_name: 'Deepak' })).body.case_id as string;
    const link = (await request(app).post(`/api/cases/${caseId}/link`).set('Cookie', garage).send({ command_id: cmd() })).body.link_url as string;
    const customer = cookieOf(await request(app).get(`/c/${link.split('/c/')[1]}`));
    s.stop();
    ({ s, app } = await env.boot('a-different-passcode'));
    expect((await request(app).get(`/api/cases/${caseId}`).set('Cookie', garage)).status).toBe(401);
    expect((await request(app).get('/api/me').set('Cookie', customer)).status).toBe(200);
    expect((await request(app).post('/api/garage/login').send({ passcode: 'a-different-passcode' })).status).toBe(200);
    // Same passcode again: a fresh garage login survives the next restart.
    const g2 = cookieOf(await request(app).post('/api/garage/login').send({ passcode: 'a-different-passcode' }));
    s.stop();
    ({ s, app } = await env.boot('a-different-passcode'));
    expect((await request(app).get(`/api/cases/${caseId}`).set('Cookie', g2)).status).toBe(200);
  });
});
