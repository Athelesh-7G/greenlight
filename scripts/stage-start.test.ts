// Stage launcher (scripts/stage-start.sh): refusals and the --dry-run banner. Runs bash on a temp env file and a temp
// STAGE_DIR; every case either refuses or is a dry run, so nothing is built or started and no network is used.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const SCRIPT = path.resolve(import.meta.dirname, 'stage-start.sh');
const URL_OK = 'https://abc-def-ghi.trycloudflare.com';
const KEY = 'dummy-speech-value-7f3a9c';
const PASS = 'dummy-garage-value-2b8e1d';
const FORBIDDEN = ['GL_VOICE_DEBUG', 'GL_SECOND_TRANSLATOR', 'GL_TELUGU_UNREVIEWED'] as const;

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function setup(envText: string | null) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'gl-stage-start-'));
  dirs.push(dir);
  const envFile = path.join(dir, 'stage.env');
  if (envText !== null) writeFileSync(envFile, envText);
  return { dir, envFile, stageDir: path.join(dir, 'stage') };
}

const goodEnv = `# stage\nSARVAM_API_KEY="${KEY}"\nGARAGE_PASSCODE=${PASS}\nGL_SPEND_DAILY_PAISE=2000\n`;

function run(args: string[], opts: { envText?: string | null; extraEnv?: Record<string, string> } = {}) {
  const s = setup(opts.envText === undefined ? goodEnv : opts.envText);
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) if (v !== undefined) env[k] = v;
  for (const k of [...FORBIDDEN, 'SARVAM_API_KEY', 'GARAGE_PASSCODE']) delete env[k];
  Object.assign(env, { STAGE_ENV_FILE: s.envFile, STAGE_DIR: s.stageDir }, opts.extraEnv ?? {});
  const r = spawnSync('bash', [SCRIPT, ...args], { env, encoding: 'utf8', timeout: 20_000 });
  return { code: r.status, out: `${r.stdout}${r.stderr}`, stdout: r.stdout, stageDir: s.stageDir };
}

describe('stage-start.sh refusals', () => {
  for (const name of FORBIDDEN) {
    it(`refuses when ${name} is set in the environment (even to 0)`, () => {
      for (const value of ['1', '0']) {
        const r = run(['--dry-run', URL_OK], { extraEnv: { [name]: value } });
        expect(r.code).toBe(1);
        expect(r.out).toContain(`REFUSED: ${name} is set in this terminal's environment`);
        expect(r.out).not.toContain('Greenlight STAGE server');
      }
    });

    it(`refuses when ${name} is set in .env (plain or export form)`, () => {
      for (const line of [`${name}=1`, `export ${name}=0`, `  ${name} = 1`]) {
        const r = run(['--dry-run', URL_OK], { envText: `${goodEnv}${line}\n` });
        expect(r.code).toBe(1);
        expect(r.out).toContain(`REFUSED: ${name} is set in`);
        expect(r.out).toContain('Delete that line');
      }
    });
  }

  it('a commented-out forbidden flag in .env is not a refusal', () => {
    const r = run(['--dry-run', URL_OK], { envText: `${goodEnv}# GL_VOICE_DEBUG=1\n` });
    expect(r.code).toBe(0);
  });

  it('refuses when .env lacks SARVAM_API_KEY, GARAGE_PASSCODE, both, has empty or example values, or is missing', () => {
    const cases: Array<[string | null, string, string]> = [
      [`GARAGE_PASSCODE=${PASS}\n`, 'missing', 'set'],
      [`SARVAM_API_KEY=${KEY}\n`, 'set', 'missing'],
      ['GL_SPEND_DAILY_PAISE=2000\n', 'missing', 'missing'],
      [`SARVAM_API_KEY=\nGARAGE_PASSCODE=""\n`, 'missing', 'missing'],
      [`SARVAM_API_KEY=your-sarvam-api-key-here\nGARAGE_PASSCODE=change-me-123\n`, 'missing', 'missing'],
      [null, 'missing', 'missing'],
    ];
    for (const [envText, key, pass] of cases) {
      const r = run(['--dry-run', URL_OK], { envText });
      expect(r.code).toBe(1);
      expect(r.out).toContain(`SARVAM_API_KEY: ${key}`);
      expect(r.out).toContain(`GARAGE_PASSCODE: ${pass}`);
      expect(r.out).toContain('REFUSED:');
      expect(r.out).not.toContain(KEY);
      expect(r.out).not.toContain(PASS);
    }
  });

  it('refuses a missing or malformed URL with the usage (exit 2)', () => {
    const bad = [[], ['--dry-run'], ['http://abc.trycloudflare.com'], [`${URL_OK}/`], [`${URL_OK}/path`], ['abc.trycloudflare.com'], ['https://'], [`${URL_OK}?x=1`], [URL_OK, URL_OK]];
    for (const args of bad) {
      const r = run(args.includes('--dry-run') ? args : ['--dry-run', ...args]);
      expect(r.code, args.join(' ')).toBe(2);
      expect(r.out).toContain('Usage: scripts/stage-start.sh');
    }
  });
});

describe('stage-start.sh --dry-run', () => {
  it('prints the banner with the stage flags and the exact command, exits 0, builds and creates nothing', () => {
    const r = run(['--dry-run', URL_OK]);
    expect(r.code).toBe(0);
    for (const line of ['GL_VOICE=1', 'GL_DOMAIN_RO=1', 'GL_TELUGU=1', 'GL_SAMPLE_ENABLED=1', 'PORT=3160', `GL_PUBLIC_URL=${URL_OK}`, `DATA_DIR=${r.stageDir}/data`, `GL_SIGNING_KEY_FILE=${r.stageDir}/signing.key`, 'SARVAM_API_KEY: set', 'GARAGE_PASSCODE: set']) {
      expect(r.stdout).toContain(line);
    }
    expect(r.stdout).toContain(`Run \`npm run stage:check -- ${URL_OK}\` in a second terminal`);
    const cmd = r.stdout.trim().split('\n').at(-1)!;
    expect(cmd).toBe(`env GL_VOICE=1 GL_DOMAIN_RO=1 GL_TELUGU=1 GL_SAMPLE_ENABLED=1 GL_SIGNING_KEY_FILE=${r.stageDir}/signing.key DATA_DIR=${r.stageDir}/data PORT=3160 GL_PUBLIC_URL=${URL_OK} node --env-file=${path.dirname(r.stageDir)}/stage.env server/index.ts`);
    expect(cmd).not.toMatch(/GL_VOICE_DEBUG|GL_SECOND_TRANSLATOR|GL_TELUGU_UNREVIEWED/);
    expect(existsSync(r.stageDir)).toBe(false);
  });

  it('the banner and the command never contain the secret values', () => {
    const r = run(['--dry-run', URL_OK]);
    expect(r.code).toBe(0);
    expect(r.out).not.toContain(KEY);
    expect(r.out).not.toContain(PASS);
  });
});
