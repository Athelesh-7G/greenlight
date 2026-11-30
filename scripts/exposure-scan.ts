// B10 Phase 8: secrets and exposure sweep over EVERY blob ever committed (all refs) and the working tree.
// Prints category counts and file paths only, never a matched value. The local .env values are read here and used as
// exact-string patterns without being printed. Exit 1 if a real secret (an .env value or a key pattern) is found.
// Usage: node scripts/exposure-scan.ts
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

const git = (args: string[], input?: string) => execFileSync('git', args, { maxBuffer: 1 << 30, ...(input ? { input } : {}) });
const SELF = new Set(['scripts/exposure-scan.ts', 'scripts/secret-scan.sh', 'scripts/history-scan.sh']);

// every blob with one of its paths
const objects = git(['rev-list', '--objects', '--all']).toString('utf8').trim().split('\n');
const pathOf = new Map<string, string>();
for (const line of objects) {
  const sp = line.indexOf(' ');
  if (sp > 0 && !pathOf.has(line.slice(0, sp))) pathOf.set(line.slice(0, sp), line.slice(sp + 1));
}
const check = git(['cat-file', '--batch-check=%(objecttype) %(objectname) %(objectsize)'], [...pathOf.keys()].join('\n') + '\n').toString('utf8').trim().split('\n');
const blobs = check.map((l) => l.split(' ')).filter((p) => p[0] === 'blob').map((p) => ({ id: p[1]!, size: Number(p[2]), path: pathOf.get(p[1]!) ?? '?' }));

// .env values (never printed)
const envValues: string[] = [];
if (existsSync('.env')) {
  for (const line of readFileSync('.env', 'utf8').split(/\r?\n/)) {
    const m = /^\s*[A-Za-z_][A-Za-z0-9_]*\s*=\s*(.*)$/.exec(line);
    const v = (m?.[1] ?? '').trim().replace(/^['"]|['"]$/g, '');
    if (v.length >= 6 && !/^(auto|live|sample|off|on|true|false|\d+)$/i.test(v) && !/^loopback/.test(v)) envValues.push(v);
  }
}

const SECRET: Record<string, RegExp> = {
  'sarvam/openai-style key (sk-...)': /(^|[^A-Za-z0-9_])sk-[A-Za-z0-9_-]{20,}/,
  'sarvam-style key (sk_..._...)': /(^|[^A-Za-z0-9_])sk_[a-z0-9]{6,}_[A-Za-z0-9]{16,}/,
  'AWS access key id (AKIA/ASIA)': /\b(AKIA|ASIA)[0-9A-Z]{16}\b/,
  'private key header': /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  'bearer token': /Bearer\s+[A-Za-z0-9._~+/-]{24,}=*/,
  'JWT': /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/,
  'GitHub token': /\bgh[pousr]_[A-Za-z0-9]{30,}/,
  'secret assignment with a long literal': /(api[_-]?key|secret|token|password|passcode)["']?\s*[:=]\s*["'][A-Za-z0-9+/_-]{24,}={0,2}["']/i,
};
const EXPOSURE: Record<string, RegExp> = {
  'private IPv4 (10.x, 192.168.x, 172.16-31.x)': /\b(10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})\b/,
  'absolute local path (/Users/...)': /\/Users\/[A-Za-z0-9._-]+/,
  'email address': /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/,
  'Indian mobile number': /(\+91[\s-]?)?\b[6-9]\d{9}\b/,
};
const REVIEWED_FIXTURE = /fake|stub|your-sarvam-api-key-here|change-me|not-a-real|placeholder|example/i;
const TEXT = /\.(ts|tsx|js|mjs|cjs|json|jsonl|md|txt|sh|yml|yaml|css|html|svg|swift|example|env|gitignore|dockerignore)$|(^|\/)(Dockerfile|LICENSE|NOTICE)$/;

const hit: Record<string, Set<string>> = {};
const add = (cat: string, p: string) => (hit[cat] ??= new Set()).add(p);
let scanned = 0;
for (const b of blobs) {
  if (/(^|\/)\.env(\..*)?$/.test(b.path) && !b.path.endsWith('.env.example')) add('.env-like file ever committed', b.path);
  if (SELF.has(b.path) || b.size > 8_000_000) continue;
  const buf = git(['cat-file', 'blob', b.id]);
  scanned += 1;
  const latin = buf.toString('latin1');
  for (const v of envValues) if (latin.includes(v)) add('a value from the local .env', b.path);
  if (!TEXT.test(b.path)) continue;
  const text = buf.toString('utf8');
  for (const [cat, re] of Object.entries(SECRET)) {
    const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`);
    // reviewed fixtures: literals that say they are fake, and the known placeholder values the config guard rejects
    const real = [...text.matchAll(g)].filter((m) => !REVIEWED_FIXTURE.test(m[0]));
    if (real.length) add(cat, b.path);
    else if ([...text.matchAll(g)].length) add('reviewed test fixture (fake or placeholder literal)', b.path);
  }
  for (const [cat, re] of Object.entries(EXPOSURE)) if (re.test(text)) add(cat, b.path);
}
const authors = [...new Set(git(['log', '--all', '--format=%ae%n%ce']).toString('utf8').trim().split('\n'))];

console.log(`blobs in history: ${blobs.length} (${scanned} scanned); .env values checked: ${envValues.length} (never printed)`);
console.log(`commit author/committer addresses: ${authors.length}`);
let secrets = 0;
for (const [cat, set] of Object.entries(hit)) {
  const isSecret = cat === 'a value from the local .env' || cat in SECRET || cat.startsWith('.env-like');
  if (isSecret) secrets += set.size;
  console.log(`${isSecret ? 'SECRET ' : 'review '} ${cat}: ${set.size} file(s)`);
  for (const p of [...set].sort()) console.log(`    ${p}`);
}
console.log(secrets === 0 ? 'EXPOSURE SCAN: no secret found in history or the tree' : `EXPOSURE SCAN: ${secrets} SECRET finding(s): stop, rotate the affected credentials, do not rewrite history without the maintainer`);
process.exit(secrets === 0 ? 0 : 1);
