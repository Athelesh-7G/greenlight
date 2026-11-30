// Builds docs/pitch-deck/greenlight-pitch-deck.pdf from docs/pitch-deck/deck.html with headless Chrome (text-only PDF,
// fonts embedded, 16:9 landscape). Fails if any slide's content overflows its page. Optional: --png <dir> rasterises
// every page (macOS PDFKit, scripts/lib/pdf-to-png.swift) for a visual check.
// Usage: node docs/pitch-deck/build.ts [--png <dir>]
import { execFileSync } from 'node:child_process';
import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Chrome, sleep } from '../../scripts/lib/cdp.ts';

const SRC = path.resolve('docs/pitch-deck/deck.html');
const OUT = path.resolve('docs/pitch-deck/greenlight-pitch-deck.pdf');
const pngIdx = process.argv.indexOf('--png');
const PNG = pngIdx >= 0 ? process.argv[pngIdx + 1] : null;

const chrome = new Chrome(9490);
try {
  await chrome.connect();
  const p = await chrome.page('deck');
  await p.size(1280, 720);
  await p.goto(pathToFileURL(SRC).href);
  await p.cmd('Emulation.setEmulatedMedia', { media: 'print' });
  await sleep(800);
  await p.eval('document.fonts.ready.then(() => true)');
  const over = await p.eval<string[]>(`[...document.querySelectorAll('.slide')].map((s, i) => { const r = s.getBoundingClientRect(); const pad = parseFloat(getComputedStyle(s).paddingBottom); const bottom = Math.max(...[...s.children].filter((c) => !c.classList.contains('footer')).map((c) => c.getBoundingClientRect().bottom)); return bottom > r.bottom - pad * 0.4 ? 'slide ' + (i + 1) + ' overflows by ' + Math.round(bottom - (r.bottom - pad * 0.4)) + ' px' : null; }).filter(Boolean)`);
  const slides = await p.eval<number>(`document.querySelectorAll('.slide').length`);
  const res = (await p.cmd('Page.printToPDF', { preferCSSPageSize: true, printBackground: true })) as { data?: string };
  if (!res.data) throw new Error('printToPDF failed');
  writeFileSync(OUT, Buffer.from(res.data, 'base64'));
  const kb = Math.round(statSync(OUT).size / 1024);
  console.log(`${slides} slides -> ${path.relative(process.cwd(), OUT)} (${kb} KB)`);
  if (PNG) {
    mkdirSync(PNG, { recursive: true });
    const pages = execFileSync('swift', ['scripts/lib/pdf-to-png.swift', OUT, path.join(PNG, 'deck'), '1280'], { encoding: 'utf8' }).trim().split('\n');
    console.log(`${pages.length} pages rasterised to ${PNG}`);
  }
  if (over.length) {
    console.log(`OVERFLOW: ${over.join('; ')}`);
    process.exitCode = 1;
  } else console.log('no slide overflows its page');
} finally {
  chrome.close();
}
