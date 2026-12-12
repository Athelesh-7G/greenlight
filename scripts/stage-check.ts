// Stage checker (finale): is the server at <base> running with exactly the stage setup?
//
//   npm run stage:check -- [base URL] [--keyless]      (default base http://localhost:3160)
//
// Read-only: GET requests, plus two unauthenticated POST probes that every guard refuses before any handler runs.
// Never calls Sarvam, never logs in, never creates a case. Prints PASS / FAIL / SKIP per check and a verdict;
// exit 0 when nothing failed, 1 otherwise.
//
// --keyless: for a server started without a speech key (tests, rehearsal without .env). The two checks that need
// Live mode (liveAvailable, Telugu offered) are reported as SKIP. A keyless run is never a stage verdict.

type Level = 'PASS' | 'FAIL' | 'SKIP';
interface Result {
  readonly level: Level;
  readonly name: string;
  readonly detail: string;
}

const PICKER = ['S1', 'S2', 'S3', 'S4', 'GATE', 'R1'] as const;
/** Keys /api/config may carry on stage (server/config.ts PublicConfig). Anything else is reported. */
const STAGE_CONFIG_KEYS = new Set(['liveAvailable', 'mode', 'sampleEnabled', 'liveDemoUrl', 'voice', 'domainRo', 'telugu']);
const DEBUG_CONFIG_KEYS = ['voiceDebug', 'teluguDraft'];
const TIMEOUT_MS = 15_000;

function parseArgs(argv: readonly string[]): { base: string; keyless: boolean } | null {
  let base = 'http://localhost:3160';
  let keyless = false;
  let seen = false;
  for (const a of argv) {
    if (a === '--keyless') keyless = true;
    else if (!a.startsWith('--') && !seen) {
      base = a;
      seen = true;
    } else return null;
  }
  try {
    const u = new URL(base);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return { base: u.origin, keyless };
  } catch {
    return null;
  }
}

async function get(base: string, p: string): Promise<Response> {
  return fetch(base + p, { redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) });
}

async function postProbe(base: string, p: string): Promise<number> {
  const r = await fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}', redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) });
  await r.arrayBuffer();
  return r.status;
}

async function json(r: Response): Promise<Record<string, unknown> | null> {
  try {
    const v: unknown = await r.json();
    return v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

async function run(base: string, keyless: boolean): Promise<Result[]> {
  const out: Result[] = [];
  const add = (level: Level, name: string, detail: string) => out.push({ level, name, detail });
  const check = (ok: boolean, name: string, pass: string, fail: string) => add(ok ? 'PASS' : 'FAIL', name, ok ? pass : fail);

  // 1. /api/config
  const cr = await get(base, '/api/config');
  const cfg = cr.status === 200 ? await json(cr) : null;
  if (!cfg) {
    add('FAIL', 'config', `/api/config answered ${cr.status}, not a JSON object`);
  } else {
    if (keyless) add('SKIP', 'config: live available', '--keyless (no speech key on this server)');
    else check(cfg['liveAvailable'] === true, 'config: live available', 'liveAvailable true', `liveAvailable ${String(cfg['liveAvailable'])} (is SARVAM_API_KEY in .env?)`);
    check(cfg['sampleEnabled'] === true, 'config: guided demo on', 'sampleEnabled true', `sampleEnabled ${String(cfg['sampleEnabled'])} (GL_SAMPLE_ENABLED=1 missing)`);
    check(cfg['voice'] === true, 'config: voice on', 'voice true', 'voice missing (GL_VOICE=1 missing)');
    check(cfg['domainRo'] === true, 'config: RO domain on', 'domainRo true', 'domainRo missing (GL_DOMAIN_RO=1 missing)');
    if (keyless) add('SKIP', 'config: Telugu offered', '--keyless (Telugu is offered in Live mode only)');
    else check(cfg['telugu'] === true, 'config: Telugu offered', 'telugu true (review gate open)', 'telugu missing (GL_TELUGU=1 missing, or not Live mode)');
    const debug = Object.keys(cfg).filter((k) => DEBUG_CONFIG_KEYS.includes(k) || /debug/i.test(k));
    check(debug.length === 0, 'config: no debug flag', 'no voiceDebug / teluguDraft / *debug* key', `debug key present: ${debug.join(', ')} (GL_VOICE_DEBUG or GL_TELUGU_UNREVIEWED is set; restart without it)`);
    const extra = Object.keys(cfg).filter((k) => !STAGE_CONFIG_KEYS.has(k) && !debug.includes(k));
    check(extra.length === 0, 'config: no unexpected key', 'only stage keys', `unexpected key(s): ${extra.join(', ')}`);
  }

  // 2. Typed-command debug routes. An unauthenticated probe is refused by the auth guard before routing, so the
  //    answer equals an unknown route's whether or not the route exists; /api/config above is the decisive check.
  for (const [route, unknown] of [
    ['/api/me/command-text', '/api/me/stage-check-unknown-route'],
    ['/api/cases/stage-check-probe/command-text', '/api/cases/stage-check-probe/stage-check-unknown-route'],
  ] as const) {
    const a = await postProbe(base, route);
    const b = await postProbe(base, unknown);
    const ok = [401, 403, 404].includes(a) && a === b;
    const how = a === 404 ? 'route absent' : 'refused like an unknown route; auth answers first, so /api/config decides';
    check(ok, `debug route not available: POST ${route}`, `${a} = unknown route ${b} (${how})`, `${a}, but an unknown route gives ${b}`);
  }

  // 3. Signing on
  const sr = await get(base, '/api/signing-key');
  const sk = sr.status === 200 ? await json(sr) : null;
  const keyId = sk && typeof sk['key_id'] === 'string' ? sk['key_id'] : '';
  check(!!sk && sk['algorithm'] === 'Ed25519' && /^[0-9a-f]{8,}$/.test(keyId), 'signing on', `Ed25519 key_id ${keyId}`, `/api/signing-key answered ${sr.status}${sk ? ` (algorithm ${String(sk['algorithm'])})` : ''} (GL_SIGNING_KEY_FILE missing?)`);

  // 4. Guided-demo picker: six cards including R1
  const pr = await get(base, '/api/sample/scenarios');
  const pj = pr.status === 200 ? await json(pr) : null;
  const ids = pj && Array.isArray(pj['scenarios']) ? (pj['scenarios'] as unknown[]).map((s) => (s && typeof s === 'object' && 'id' in s ? String((s as { id: unknown }).id) : '?')) : null;
  const pickerOk = !!ids && ids.length === PICKER.length && PICKER.every((id) => ids.includes(id));
  check(pickerOk, 'guided demo: six picker cards incl. R1', ids ? ids.join(' ') : '', ids ? `got ${ids.length}: ${ids.join(' ')} (expected ${PICKER.join(' ')})` : `/api/sample/scenarios answered ${pr.status}`);

  // 5. Home page (and its CSP) and /verify
  const hr = await get(base, '/');
  await hr.arrayBuffer();
  check(hr.status === 200, 'home page 200', '200', `${hr.status}${hr.status === 503 ? ' (client not built: npm run build)' : ''}`);
  const csp = hr.headers.get('content-security-policy') ?? '';
  check(csp.includes("'wasm-unsafe-eval'"), "CSP allows 'wasm-unsafe-eval' (voice on)", "script-src has 'wasm-unsafe-eval'", csp ? "no 'wasm-unsafe-eval' in the CSP (GL_VOICE=1 missing)" : 'no CSP header');
  const vr = await get(base, '/verify');
  await vr.arrayBuffer();
  check(vr.status === 200, '/verify 200', '200', String(vr.status));

  // 6. Garage passcode gate
  const gs = await get(base, '/api/garage/status');
  const gj = gs.status === 200 ? await json(gs) : null;
  check(!!gj && gj['login_required'] === true && gj['configured'] === true, 'garage passcode required', 'login_required true, configured true', gj ? `login_required ${String(gj['login_required'])}, configured ${String(gj['configured'])} (GARAGE_PASSCODE missing?)` : `/api/garage/status answered ${gs.status}`);
  const cs = await get(base, '/api/cases');
  const cj = await json(cs);
  check(cs.status === 401 && cj?.['code'] === 'LOGIN_REQUIRED', 'garage route refused without login', 'GET /api/cases 401 LOGIN_REQUIRED', `GET /api/cases answered ${cs.status}${cj ? ` ${String(cj['code'])}` : ''}`);

  return out;
}

const args = parseArgs(process.argv.slice(2));
if (!args) {
  console.error('Usage: npm run stage:check -- [base URL, default http://localhost:3160] [--keyless]');
  process.exit(2);
}
console.log(`stage:check ${args.base}${args.keyless ? ' (--keyless: live-only checks skipped)' : ''}`);
let results: Result[];
try {
  results = await run(args.base, args.keyless);
} catch (e) {
  const why = e instanceof Error ? (e.cause instanceof Error ? e.cause.message : e.message) : 'unknown error';
  console.log(`FAIL  server reachable: ${why}`);
  console.log('STAGE CHECK: FAIL (the server did not answer; is stage-start.sh running and the tunnel up?)');
  process.exit(1);
}
for (const r of results) console.log(`${r.level.padEnd(4)}  ${r.name}: ${r.detail}`);
const failed = results.filter((r) => r.level === 'FAIL').length;
const skipped = results.filter((r) => r.level === 'SKIP').length;
const passed = results.length - failed - skipped;
const counts = `${passed} passed, ${failed} failed, ${skipped} skipped`;
if (failed > 0) console.log(`STAGE CHECK: FAIL (${counts})`);
else if (skipped > 0) console.log(`STAGE CHECK: PASS WITH SKIPS (${counts}; keyless run, not a stage verdict)`);
else console.log(`STAGE CHECK: PASS (${counts})`);
process.exit(failed > 0 ? 1 : 0);
