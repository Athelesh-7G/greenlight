// B7 criterion 5: client bundle and font sizes from client/dist (run `npm run build` first). Raw and gzip bytes of
// the JS and CSS, and the self-hosted font files, compared with results/b7-sizes-before.json (B6b, commit 5a4161c).
// Run: node scripts/bundle-sizes.ts [out-file]   (default results/b7-sizes-after.json)
import { execSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

const DIST = 'client/dist/assets';
const OUT = process.argv[2] ?? 'results/b7-sizes-after.json';
const files: Record<string, { bytes: number; gz: number }> = {};
const sum = { js: 0, css: 0, jsgz: 0, cssgz: 0, woff2: 0, woff: 0 };
for (const f of readdirSync(DIST).sort()) {
  const buf = readFileSync(path.join(DIST, f));
  const gz = gzipSync(buf).length;
  files[f] = { bytes: statSync(path.join(DIST, f)).size, gz };
  const ext = path.extname(f);
  if (ext === '.js') ((sum.js += buf.length), (sum.jsgz += gz));
  else if (ext === '.css') ((sum.css += buf.length), (sum.cssgz += gz));
  else if (ext === '.woff2') sum.woff2 += buf.length;
  else if (ext === '.woff') sum.woff += buf.length;
}
const commit = execSync('git rev-parse --short HEAD').toString().trim();
const after = { at: new Date().toISOString(), commit, ...sum, files };
writeFileSync(OUT, `${JSON.stringify(after, null, 2)}\n`);
const before = existsSync('results/b7-sizes-before.json') ? (JSON.parse(readFileSync('results/b7-sizes-before.json', 'utf8')) as typeof sum & { commit: string }) : null;
const kb = (n: number) => `${(n / 1024).toFixed(1)} KB`;
console.log(`sizes at ${commit} -> ${OUT}`);
for (const k of ['js', 'jsgz', 'css', 'cssgz', 'woff2', 'woff'] as const) {
  const b = before?.[k];
  console.log(`  ${k.padEnd(6)} ${kb(sum[k]).padStart(10)}${b === undefined ? '' : `   before ${kb(b).padStart(10)}   delta ${(sum[k] - b >= 0 ? '+' : '') + kb(sum[k] - b)}`}`);
}
