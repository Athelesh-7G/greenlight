// Stage checker (scripts/stage-check.ts) against real servers on ports 3321-3324, each with a temp DATA_DIR and a temp
// signing key under /tmp and a stub client shell. No provider call is possible: the keyless servers block outbound
// requests themselves (Sample mode), and the Live-mode server runs with a dummy key and a preload that installs the
// same outbound guard (server/net-guard.ts) before the app loads.
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const REPO = path.resolve(import.meta.dirname, '..');
const CHECK = path.join(REPO, 'scripts', 'stage-check.ts');
const STAGE = { GL_VOICE: '1', GL_DOMAIN_RO: '1', GL_TELUGU: '1', GL_SAMPLE_ENABLED: '1' };
const PASSCODE = 'stage-check-test-passcode';

const tmp = mkdtempSync('/tmp/gl-stage-check-');
const servers: ChildProcess[] = [];

function baseEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (v === undefined || k.startsWith('GL_') || ['SARVAM_API_KEY', 'GARAGE_PASSCODE', 'PORT', 'DATA_DIR', 'CLIENT_DIST', 'NODE_OPTIONS'].includes(k)) continue;
    env[k] = v;
  }
  return env;
}

async function start(port: number, extra: Record<string, string>, nodeArgs: string[] = []): Promise<void> {
  const dir = path.join(tmp, String(port));
  mkdirSync(dir, { recursive: true });
  const env = { ...baseEnv(), ...STAGE, GARAGE_PASSCODE: PASSCODE, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: path.join(dir, 'data'), GL_SIGNING_KEY_FILE: path.join(dir, 'signing.key'), CLIENT_DIST: path.join(tmp, 'dist'), ...extra };
  const p = spawn(process.execPath, [...nodeArgs, 'server/index.ts'], { cwd: REPO, env, stdio: 'ignore' });
  servers.push(p);
  for (let i = 0; i < 200; i++) {
    if (p.exitCode !== null) throw new Error(`server on ${port} exited with ${p.exitCode}`);
    try {
      if ((await fetch(`http://127.0.0.1:${port}/api/health`)).ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`server on ${port} did not start`);
}

function check(...args: string[]) {
  const r = spawnSync(process.execPath, [CHECK, ...args], { cwd: REPO, env: baseEnv(), encoding: 'utf8', timeout: 60_000 });
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
}

beforeAll(async () => {
  mkdirSync(path.join(tmp, 'dist'), { recursive: true });
  writeFileSync(path.join(tmp, 'dist', 'index.html'), '<!doctype html><html><body><div id="root"><!--gl:live-status--></div></body></html>');
  const guard = path.join(tmp, 'block-outbound.mjs');
  writeFileSync(guard, `import { installNetGuard } from ${JSON.stringify(pathToFileURL(path.join(REPO, 'server', 'net-guard.ts')).href)};\ninstallNetGuard(() => {});\n`);
  await Promise.all([
    start(3321, {}),
    start(3322, { GL_VOICE_DEBUG: '1' }),
    start(3323, { SARVAM_API_KEY: 'stage-check-dummy-not-a-key' }, ['--import', pathToFileURL(guard).href]),
  ]);
}, 60_000);

afterAll(async () => {
  await Promise.all(
    servers.map(
      (p) =>
        new Promise<void>((resolve) => {
          if (p.exitCode !== null) return resolve();
          p.once('exit', () => resolve());
          p.kill('SIGTERM');
        }),
    ),
  );
  rmSync(tmp, { recursive: true, force: true });
});

describe('stage:check', () => {
  it('Live-mode stage flags (dummy key, outbound blocked): every check passes, exit 0', () => {
    const r = check('http://127.0.0.1:3323');
    expect(r.out).toContain('STAGE CHECK: PASS (');
    expect(r.out).not.toMatch(/^(FAIL|SKIP)/m);
    for (const name of ['config: live available', 'config: Telugu offered', 'config: no debug flag', 'debug route not available: POST /api/me/command-text', 'debug route not available: POST /api/cases/stage-check-probe/command-text', 'signing on', 'guided demo: six picker cards incl. R1', "CSP allows 'wasm-unsafe-eval' (voice on)", 'home page 200', '/verify 200', 'garage passcode required', 'garage route refused without login']) {
      expect(r.out).toContain(`PASS  ${name}:`);
    }
    expect(r.out).toContain('S1 S2 S3 S4 GATE R1');
    expect(r.code).toBe(0);
  });

  it('keyless stage flags with --keyless: the two live-only checks are SKIP, the rest pass, exit 0', () => {
    const r = check('http://127.0.0.1:3321', '--keyless');
    expect(r.out).toContain('SKIP  config: live available');
    expect(r.out).toContain('SKIP  config: Telugu offered');
    expect(r.out).toContain('STAGE CHECK: PASS WITH SKIPS (');
    expect(r.out).not.toMatch(/^FAIL/m);
    expect(r.code).toBe(0);
  });

  it('the same keyless server without --keyless fails (not a stage)', () => {
    const r = check('http://127.0.0.1:3321');
    expect(r.out).toContain('FAIL  config: live available');
    expect(r.out).toContain('STAGE CHECK: FAIL');
    expect(r.code).toBe(1);
  });

  it('a server started WITH GL_VOICE_DEBUG=1 fails, naming the debug key', () => {
    const r = check('http://127.0.0.1:3322', '--keyless');
    expect(r.out).toContain('FAIL  config: no debug flag: debug key present: voiceDebug');
    expect(r.out).toContain('STAGE CHECK: FAIL');
    expect(r.code).toBe(1);
  });

  it('no server at the address: FAIL, exit 1', () => {
    const r = check('http://127.0.0.1:3324');
    expect(r.out).toContain('FAIL  server reachable');
    expect(r.code).toBe(1);
  });

  it('a bad argument prints the usage, exit 2', () => {
    const r = check('ftp://x', '--nope');
    expect(r.out).toContain('Usage: npm run stage:check');
    expect(r.code).toBe(2);
  });
});
