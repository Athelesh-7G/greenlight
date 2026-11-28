// Scripted two-role check against a running app (default http://localhost:3000), with two separate cookie jars
// (garage and customer), like two browser profiles. Uses the real speech provider for the read-back if the
// server has a key. Run: node --env-file=.env scripts/e2e-local.ts [base-url]
// Prints each step; exits non-zero on the first failure. Never prints the passcode or the link token.
import type { CustomerView, MechanicView } from '../server/view-types.ts';

const BASE = process.argv[2] ?? 'http://localhost:3000';
const PASSCODE = (process.env['GARAGE_PASSCODE'] ?? '').trim();

class Jar {
  private readonly cookies = new Map<string, string>();
  header(): string {
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
  }
  take(res: Response): void {
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(';');
      const i = pair!.indexOf('=');
      this.cookies.set(pair!.slice(0, i), pair!.slice(i + 1));
    }
  }
}

let step = 0;
function ok(cond: unknown, what: string): void {
  step += 1;
  if (!cond) {
    console.log(`FAIL ${step}. ${what}`);
    process.exit(1);
  }
  console.log(`ok   ${step}. ${what}`);
}

async function call(jar: Jar, method: string, path: string, body?: Record<string, unknown>) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    redirect: 'manual',
    headers: { cookie: jar.header(), ...(body ? { 'content-type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  jar.take(res);
  const type = res.headers.get('content-type') ?? '';
  const data = type.includes('json') ? ((await res.json()) as Record<string, unknown>) : null;
  return { res, data };
}
const cmd = () => crypto.randomUUID();
const cview = (r: { data: Record<string, unknown> | null }) => r.data!['view'] as CustomerView;
const mview = (r: { data: Record<string, unknown> | null }) => r.data!['view'] as MechanicView;

const garage = new Jar();
const customer = new Jar();

const status = (await call(garage, 'GET', '/api/garage/status')).data!;
if (status['login_required']) {
  ok(PASSCODE.length > 0, 'GARAGE_PASSCODE available to the script (value not printed)');
  ok((await call(garage, 'POST', '/api/garage/login', { passcode: PASSCODE })).res.status === 200, 'garage login with the passcode');
}
const created = (await call(garage, 'POST', '/api/cases', { command_id: cmd(), vehicle_label: 'E2E demo bike', customer_language: 'hi', customer_name: 'Deepak', customer_name_ta: 'தீபக்' })).data!;
const caseId = created['case_id'] as string;
ok(caseId, `case created (${caseId.slice(0, 7)})`);
for (const [key, urgency] of [['brake_pad_set', 'urgent'], ['chain_set', 'unspecified'], ['horn', 'can_wait']]) {
  const r = await call(garage, 'POST', `/api/cases/${caseId}/items`, { command_id: cmd(), key, qty: 1, urgency });
  ok(r.res.status === 200, `mechanic adds ${key} (${urgency})`);
}
let mv = mview(await call(garage, 'GET', `/api/cases/${caseId}`));
const id = (k: string) => mv.items.find((i) => i.key === k)!.item_id;
const ids = { brake: id('brake_pad_set'), chain: id('chain_set'), horn: id('horn') };
ok((await call(garage, 'POST', `/api/cases/${caseId}/send`, { command_id: cmd(), item_ids: Object.values(ids) })).res.status === 200, 'mechanic sends 3 items');
const link = (await call(garage, 'POST', `/api/cases/${caseId}/link`, { command_id: cmd() })).data!;
const url = link['link_url'] as string;
ok(url.startsWith(`${BASE}/c/`), 'customer link created (token not printed)');
const exchange = await call(customer, 'GET', new URL(url).pathname);
ok(exchange.res.status === 302 && exchange.res.headers.get('location') === '/c', 'customer opens the link -> 302 to token-free /c, cookie set');
ok((await call(garage, 'GET', '/api/me')).res.status === 401, 'garage cookie alone is not a customer');
ok((await call(customer, 'GET', '/api/cases')).res.status === 403, 'customer cookie cannot reach mechanic routes');

// SSE: open the customer stream and wait for an update after the budget is set.
const ctrl = new AbortController();
const sse = await fetch(`${BASE}/api/me/stream`, { headers: { cookie: customer.header() }, signal: ctrl.signal });
const reader = sse.body!.getReader();
let sseText = '';
const sseWait = (async () => {
  const dec = new TextDecoder();
  while (!sseText.includes('"budget_paise":70000')) {
    const { value, done } = await reader.read();
    if (done) break;
    sseText += dec.decode(value, { stream: true });
  }
})();

let cv = cview(await call(customer, 'GET', '/api/me'));
ok(cv.items.map((i) => `${i.label} ${i.price_display}`).join(', ') === 'ब्रेक पैड सेट ₹450, चेन सेट ₹120, हॉर्न ₹250', 'customer sees Hindi labels and rate-card prices');
cv = cview(await call(customer, 'POST', '/api/me/budget', { command_id: cmd(), amount_paise: 70000 }));
ok(cv.options.kind === 'options' && cv.options.options.map((o) => o.total_paise / 100).join(',') === '700,570,450,370,250,120', 'budget ₹700 -> options 700, 570, 450, 370, 250, 120');
await Promise.race([sseWait, new Promise((r) => setTimeout(r, 5000))]);
ok(sseText.includes('event: view') && sseText.includes('"budget_paise":70000'), 'customer SSE stream pushed the new view');
ctrl.abort();

cv = cview(await call(customer, 'POST', '/api/me/selection', { command_id: cmd(), item_ids: [ids.brake, ids.chain], deferred_item_ids: [ids.horn] }));
const sel1 = cv.selection!;
ok(sel1.status === 'ACTIVE' && sel1.total_paise === 57000, `review: ${sel1.readback.text}`);
const t0 = performance.now();
const audio = await fetch(`${BASE}/api/me/selection/${sel1.selection_id}/audio`, { headers: { cookie: customer.header() } });
const bytes = new Uint8Array(await audio.arrayBuffer());
const ms = Math.round(performance.now() - t0);
if (cv.speech === 'available') {
  ok(audio.status === 200 && audio.headers.get('content-type') === 'audio/wav' && new TextDecoder().decode(bytes.slice(0, 4)) === 'RIFF', `spoken read-back: audio/wav, ${bytes.length} bytes, ${ms} ms (first fetch)`);
  const again = await fetch(`${BASE}/api/me/selection/${sel1.selection_id}/audio`, { headers: { cookie: customer.header(), range: 'bytes=0-1' } });
  ok(again.status === 206, 'range request for the cached clip -> 206 (iOS)');
} else {
  ok(audio.status === 503, `speech ${cv.speech}: audio refused, text flow continues`);
}
cv = cview(await call(customer, 'POST', '/api/me/confirm', { command_id: cmd(), selection_id: sel1.selection_id, expected_total_paise: 57000 }));
ok(cv.items.map((i) => i.state).join(',') === 'APPROVED,APPROVED,DEFERRED', 'confirm tap ₹570 -> brake, chain APPROVED; horn DEFERRED');
const edit = await call(garage, 'PATCH', `/api/cases/${caseId}/items/${ids.brake}`, { command_id: cmd(), unit_price_paise: 48000 });
ok(edit.res.status === 200, 'mechanic changes brake ₹450 -> ₹480');
cv = cview(await call(customer, 'GET', '/api/me'));
ok(cv.banners.includes('price_changed') && cv.summary.total_paise === 12000, 'customer sees "price changed"; authorised total now ₹120 (chain)');
const stale = await call(customer, 'POST', '/api/me/confirm', { command_id: cmd(), selection_id: sel1.selection_id, expected_total_paise: 57000 });
ok(stale.res.status === 409, `late tap on the old selection is refused (${stale.data!['code']})`);
cv = cview(await call(customer, 'POST', '/api/me/selection', { command_id: cmd(), item_ids: [ids.brake], deferred_item_ids: [] }));
cv = cview(await call(customer, 'POST', '/api/me/confirm', { command_id: cmd(), selection_id: cv.selection!.selection_id, expected_total_paise: 48000 }));
ok(cv.summary.total_paise === 60000, 're-confirm brake ₹480 -> authorised total ₹600 (budget ₹700)');
mv = mview(await call(garage, 'GET', `/api/cases/${caseId}`));
ok(mv.confirmed?.ta === 'தீபக் ₹600 மதிப்புள்ள வேலைகளை உறுதி செய்தார்', `mechanic sees (third person): ${mv.confirmed?.en} / ${mv.confirmed?.ta}`);
console.log(`     spend (estimates): today ${mv.spend.today_paise} paise, total ${mv.spend.total_paise} paise`);
ok((await call(garage, 'DELETE', `/api/cases/${caseId}/link`, { command_id: cmd() })).res.status === 200, 'mechanic revokes the link');
ok((await call(customer, 'GET', '/api/me')).res.status === 401, 'customer session ends with the link');
ok((await call(garage, 'DELETE', `/api/cases/${caseId}`, { command_id: cmd() })).res.status === 200, 'mechanic deletes the e2e case');
console.log('E2E LOCAL CHECK PASSED');
