// B7 criterion 4 (static half): finds every http(s) URL in the built client (client/dist), in the responses of a
// RUNNING server, and in the server-side runtime code, and classifies each one. Only these are allowed:
//   library      strings inside bundled libraries that are never fetched (React error-doc links, JSON-schema ids,
//                SVG/XML namespaces, Zod's IPv6 validator template, two warning texts of the voice detector, DEC-308)
//   navigational an <a href> the user may choose to follow (GitHub repo, a WhatsApp share link, docker.com)
//   text         instructions shown as text (http://localhost:3000 ...)
//   document     links inside served documents (README.md, LICENSE.txt) that are never fetched by the app
//   sarvam       the Sarvam API host, in server-side live-mode code only
//   citation     a source cited for a data table (src/render/hindi-numbers-source.ts); a string, never fetched
//   self         the server's own listen address in its start-up log line
// Anything else, and any resource load (CSS url(http...), <script src=http...>, <link href=http...>) fails.
// Run: node scripts/offline-scan.ts [base]   (default http://localhost:3000; writes results/b7-offline.json)
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const BASE = process.argv[2] ?? 'http://localhost:3000';
const URL_RE = /https?:\/\/[^\s"'`)<>\\,]+/g;
type Kind = 'library' | 'navigational' | 'text' | 'document' | 'sarvam' | 'citation' | 'self' | 'UNEXPECTED';
interface Hit { where: string; url: string; kind: Kind }
const hits: Hit[] = [];
const failures: string[] = [];

function classify(url: string, where: string): Kind {
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/.test(url)) return 'text';
  // DEC-308: two message strings bundled with the voice-activity detector, never fetched: onnxruntime-web's
  // single-thread warning and the bundler's CommonJS require() error text.
  if (url === 'https://web.dev/cross-origin-isolation-guide/' || url === 'https://rolldown.rs/in-depth/bundling-cjs#require-external-modules') return 'library';
  if (/^https:\/\/react\.dev\/errors\//.test(url) || /^https?:\/\/json-schema\.org\//.test(url) || /^https?:\/\/www\.w3\.org\//.test(url) || /^http:\/\/\[\$\{/.test(url)) return 'library';
  if (/^https:\/\/github\.com\/Athelesh-7G\/greenlight/.test(url) || /^https:\/\/wa\.me\/\?text=/.test(url) || /^https:\/\/(www\.)?docker\.com/.test(url)) return 'navigational';
  if (/README\.md$|LICENSE\.txt$|NOTICE$/.test(where)) return 'document';
  if (/^https:\/\/api\.sarvam\.ai/.test(url) && /^(server|src)\//.test(where)) return 'sarvam';
  if (where === 'src/render/hindi-numbers-source.ts' && /^https:\/\/beelinguapp\.com\//.test(url)) return 'citation';
  if (where === 'server/index.ts' && url === 'http://${config.host}:${config.port}') return 'self';
  return 'UNEXPECTED';
}
function scanText(where: string, text: string) {
  for (const m of text.matchAll(URL_RE)) {
    const url = m[0].replace(/[.;:]+$/, '');
    if (url === 'https://…' || url === 'http://' || url === 'https://') continue;
    hits.push({ where, url, kind: classify(url, where) });
  }
  // Resource loads must never point off-origin.
  for (const m of text.matchAll(/url\(\s*['"]?(https?:)?\/\//g)) failures.push(`${where}: CSS url() to another origin (${m[0]})`);
  for (const m of text.matchAll(/<(script|img|link|iframe|source|audio|video)\b[^>]*\b(src|href)\s*=\s*["'](https?:)?\/\//gi)) failures.push(`${where}: <${m[1]}> loads from another origin`);
}
function walk(dir: string, out: string[] = []): string[] {
  for (const f of readdirSync(dir)) {
    const p = path.join(dir, f);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

// 1. The built client.
const clientFiles = walk('client/dist').filter((f) => /\.(html|js|css|json|webmanifest|svg|txt|md)$/.test(f));
for (const f of clientFiles) scanText(f.replace(/^client\/dist\//, 'dist/'), readFileSync(f, 'utf8'));

// 2. Server runtime code (not tests): which hosts can the server itself contact?
const serverFiles = [...walk('server'), ...walk('src')].filter((f) => /\.ts$/.test(f) && !/\.test\.ts$|test-kit\.ts$/.test(f));
for (const f of serverFiles) {
  const code = readFileSync(f, 'utf8').split('\n').filter((l) => !/^\s*(\/\/|\*)/.test(l)).join('\n'); // comments are not runtime
  scanText(f, code);
}

// 3. Responses of the running server (HTML, config, health, scenarios, manifest) and its CSP header.
const routes = ['/', '/sample', '/verify', '/design', '/diag/mic', '/api/config', '/api/health', '/api/sample/scenarios', '/manifest.webmanifest', '/theme-init.js', '/favicon.svg'];
const csp: string[] = [];
for (const r of routes) {
  const res = await fetch(BASE + r);
  const body = await res.text();
  scanText(`GET ${r} (${res.status})`, body);
  const h = res.headers.get('content-security-policy');
  if (h) {
    csp.push(h);
    if (/https?:\/\/(?!localhost|127\.0\.0\.1)/.test(h)) failures.push(`GET ${r}: CSP names an external origin: ${h}`);
  }
}

const unexpected = hits.filter((h) => h.kind === 'UNEXPECTED');
for (const u of unexpected) failures.push(`${u.where}: unexpected URL ${u.url}`);
const byKind: Record<string, string[]> = {};
for (const h of hits) (byKind[h.kind] ??= []).includes(h.url) || byKind[h.kind]!.push(h.url);
const sarvamWhere = [...new Set(hits.filter((h) => h.kind === 'sarvam').map((h) => h.where))];
writeFileSync('results/b7-offline.json', `${JSON.stringify({ at: new Date().toISOString(), base: BASE, client_files: clientFiles.length, server_files: serverFiles.length, routes, csp: [...new Set(csp)], by_kind: byKind, sarvam_in: sarvamWhere, failures }, null, 2)}\n`);
console.log(`scanned ${clientFiles.length} client files, ${serverFiles.length} server/src files, ${routes.length} server responses`);
for (const [k, v] of Object.entries(byKind)) console.log(`  ${k.padEnd(13)} ${v.length} distinct: ${v.slice(0, 6).join('  ')}${v.length > 6 ? ' …' : ''}`);
console.log(`  sarvam host only in: ${sarvamWhere.join(', ') || '(none)'}`);
console.log(`  CSP: ${[...new Set(csp)].join(' | ') || '(none)'}`);
if (failures.length) {
  console.log(`OFFLINE SCAN FAILED (${failures.length})`);
  for (const f of failures) console.log(`  - ${f}`);
  process.exit(1);
}
console.log('OFFLINE SCAN PASSED: no external resource loads; every URL classified (results/b7-offline.json)');
