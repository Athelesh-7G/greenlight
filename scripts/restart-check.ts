// B5 hardening: restart the running container MID-CASE (same data volume) and continue with the same cookies.
// Tap-added items only (no reason text), so no speech provider is called and nothing is spent. Deletes its case.
// Run: GL_COMPOSE_PROJECT=<name> node --env-file-if-exists=.env scripts/restart-check.ts [base]
// B8: the compose project to restart must be named explicitly (it restarts that project's container), so the check
// can run in an isolated project without touching any other one:
//   GL_PORT=3003 docker compose -p gl-restart up --build -d
//   GL_COMPOSE_PROJECT=gl-restart node --env-file-if-exists=.env scripts/restart-check.ts http://localhost:3003
//   docker compose -p gl-restart down   (keeps its test volume; never down -v)
import { execFileSync } from 'node:child_process';

const BASE = process.argv[2] ?? 'http://localhost:3000';
const PASS = (process.env['GARAGE_PASSCODE'] ?? '').trim();
const PROJECT = (process.env['GL_COMPOSE_PROJECT'] ?? '').trim();
if (!/^[a-z0-9][a-z0-9_-]*$/.test(PROJECT)) throw new Error('restart-check: set GL_COMPOSE_PROJECT to the compose project it may restart (for example gl-restart); it never guesses');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let n = 0;
function ok(cond: unknown, what: string): void {
  n += 1;
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${n}. ${what}`);
  if (!cond) throw new Error(what);
}
const cid = () => crypto.randomUUID();
const cookieFrom = (res: Response) => res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');

async function call(method: string, url: string, cookie: string, body?: unknown) {
  const res = await fetch(`${BASE}${url}`, { method, redirect: 'manual', headers: { cookie, ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: res.status, json, res };
}

const status = (await call('GET', '/api/garage/status', '')).json as { login_required: boolean };
let garage = '';
if (status.login_required) {
  const r = await fetch(`${BASE}/api/garage/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ passcode: PASS }) });
  ok(r.ok, 'garage login');
  garage = cookieFrom(r);
}
const created = await call('POST', '/api/cases', garage, { command_id: cid(), vehicle_label: 'Restart check (synthetic)', customer_language: 'hi', customer_name: 'Deepak' });
const caseId = created.json['case_id'] as string;
ok(created.status === 201, `case created ${caseId}`);
for (const key of ['brake_pad_set', 'chain_set']) await call('POST', `/api/cases/${caseId}/items`, garage, { command_id: cid(), key, qty: 1, urgency: 'unspecified' });
ok((await call('POST', `/api/cases/${caseId}/send`, garage, { command_id: cid() })).status === 200, 'items sent (no reason text: no translation call)');
const link = (await call('POST', `/api/cases/${caseId}/link`, garage, { command_id: cid() })).json['link_url'] as string;
const exchange = await fetch(`${BASE}/c/${link.split('/c/')[1]}`, { redirect: 'manual' });
const customer = cookieFrom(exchange);
ok(exchange.status === 302 && customer.length > 0, 'customer link exchanged for a cookie');
const me = (await call('GET', '/api/me', customer)).json['view'] as { items: Array<{ item_id: string }> };
const sel = (await call('POST', '/api/me/selection', customer, { command_id: cid(), item_ids: me.items.map((i) => i.item_id), deferred_item_ids: [] })).json['view'] as { selection: { selection_id: string; total_paise: number } };
ok(sel.selection.total_paise === 57000, `selection made before the restart (₹570, ${sel.selection.selection_id})`);

console.log(`… docker compose -p ${PROJECT} restart greenlight`);
const t0 = Date.now();
execFileSync('docker', ['compose', '-p', PROJECT, 'restart', 'greenlight'], { stdio: 'ignore' });
for (;;) {
  try {
    if ((await fetch(`${BASE}/api/health`)).ok) break;
  } catch {
    /* still starting */
  }
  if (Date.now() - t0 > 60_000) throw new Error('the container did not come back within 60 s');
  await sleep(500);
}
ok(true, `container back after ${Date.now() - t0} ms`);

const after = await call('GET', '/api/me', customer);
const view = after.json['view'] as { selection: { selection_id: string; status: string } } | undefined;
ok(after.status === 200 && view?.selection.selection_id === sel.selection.selection_id && view.selection.status === 'ACTIVE', 'after restart: same customer cookie works; the selection replayed as ACTIVE');
const confirm = await call('POST', '/api/me/confirm', customer, { command_id: cid(), selection_id: sel.selection.selection_id, expected_total_paise: 57000 });
ok(confirm.status === 200, 'after restart: the confirm tap succeeds (the case continues)');
const receipt = await call('GET', `/api/cases/${caseId}/receipt`, garage);
ok(receipt.status === 200 && (receipt.json['receipt'] as { total_paise: number }).total_paise === 57000, 'after restart: the receipt recomputes from the replayed ledger (₹570)');
const gone = await call('GET', '/api/me', 'gl_customer=expired-session-cookie-0000000000');
ok(gone.status === 401 && gone.json['code'] === 'NO_SESSION', 'an unknown customer cookie gets 401 NO_SESSION (the page shows "open the link again")');
ok((await call('DELETE', `/api/cases/${caseId}`, garage, { command_id: cid() })).status === 200, 'case deleted');
console.log('RESTART CHECK PASSED');
