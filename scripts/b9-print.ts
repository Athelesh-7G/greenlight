// B9 (Phase 8): the receipt's print stylesheet, checked by looking at it. Against a RUNNING keyless app (guided demo):
// walk S1 to the receipt with the judge's own clicks (the real confirm taps; scripts/lib/walk.ts), open Deepak's
// receipt top-level in the same browser context, and print it to PDF (A4, print media) in each display choice
// (हिंदी + English, हिंदी, English); also the receipt /verify recomputes from the sample record. Each PDF is
// rasterised page by page (PDFKit, macOS) into docs/screens/b9-print-*.png; results/b9-print.json records pages,
// sizes and the text checks (no buttons printed, the disclaimer, the fingerprint, black on white).
// Usage: node scripts/b9-print.ts [base]   (default http://127.0.0.1:3100)
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Chrome, sleep, type Page } from './lib/cdp.ts';
import { inPane, tap, walk, doForMe } from './lib/walk.ts';

const BASE = (process.argv[2] ?? 'http://127.0.0.1:3100').replace(/\/$/, '');
const OUT = 'docs/screens';
const TMP = path.join(os.tmpdir(), `gl-print-${process.pid}`);
mkdirSync(OUT, { recursive: true });
mkdirSync(TMP, { recursive: true });

let failures = 0;
const ok = (c: unknown, m: string) => {
  console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`);
  if (!c) failures += 1;
};

interface Row { name: string; display: string; pages: number; pdf_bytes: number; pngs: string[]; checks: Record<string, boolean> }
const rows: Row[] = [];

async function printChecks(p: Page): Promise<Record<string, boolean>> {
  await p.cmd('Emulation.setEmulatedMedia', { media: 'print' });
  const r = await p.eval<Record<string, boolean>>(`(() => {
    const vis = (e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
    const rec = document.querySelector('.receipt');
    const t = rec ? rec.innerText : '';
    const bg = getComputedStyle(document.body).backgroundColor;
    return {
      receipt_present: !!rec,
      no_visible_buttons: ![...document.querySelectorAll('button')].some(vis),
      no_visible_actions: ![...document.querySelectorAll('.no-print')].some(vis),
      disclaimer: /tamper-evident|बदलाव होने पर पता चल जाता है/.test(t),
      fingerprint: !!document.querySelector('[data-fingerprint]') && vis(document.querySelector('[data-fingerprint]')),
      technical_printed: !!document.querySelector('.print-only') && vis(document.querySelector('.print-only')),
      white_background: bg === 'rgb(255, 255, 255)',
      no_appbar: ![...document.querySelectorAll('.appbar')].some(vis),
      // nothing printed on a dark surface and no light text (the screen theme must not leak into print)
      light_surfaces: (window.__dark = [...document.querySelectorAll('.receipt, .receipt *')].filter((e) => { if (!vis(e)) return false; const m = getComputedStyle(e).backgroundColor.match(/[0-9.]+/g); if (!m) return false; const [r, g, b, a = 1] = m.map(Number); return a > 0.3 && (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 < 0.6; }).map((e) => e.tagName.toLowerCase() + '.' + String(e.className.baseVal ?? e.className).trim().split(' ').join('.') + ' ' + getComputedStyle(e).backgroundColor)).length === 0,
      dark_text: ![...document.querySelectorAll('.receipt *')].some((e) => { if (!vis(e) || ![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) return false; const m = getComputedStyle(e).color.match(/[0-9.]+/g); if (!m) return false; const [r, g, b] = m.map(Number); return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 > 0.55; }),
      color_scheme_light: getComputedStyle(document.documentElement).colorScheme !== 'dark',
    };
  })()`);
  const dark = await p.eval<string[]>('window.__dark || []');
  if (dark.length) console.log(`     dark surfaces in print: ${dark.slice(0, 8).join(' | ')}`);
  await p.cmd('Emulation.setEmulatedMedia', { media: '' });
  return r;
}

async function printPdf(p: Page, name: string, display: string) {
  const checks = await printChecks(p);
  const res = (await p.cmd('Page.printToPDF', { printBackground: true, preferCSSPageSize: true })) as { data?: string; __error?: unknown };
  if (!res.data) throw new Error(`printToPDF failed: ${JSON.stringify(res.__error)}`);
  const buf = Buffer.from(res.data, 'base64');
  const pdf = path.join(TMP, `${name}.pdf`);
  writeFileSync(pdf, buf);
  // B10 Phase 8: no stale pages from an earlier, longer render; and no metadata chunks in the committed PNGs
  for (const f of readdirSync(OUT)) if (f.startsWith(`b9-print-${name}-p`) && f.endsWith('.png')) rmSync(path.join(OUT, f));
  const pngs = execFileSync('swift', ['scripts/lib/pdf-to-png.swift', pdf, path.join(OUT, `b9-print-${name}`), '1000'], { encoding: 'utf8' }).trim().split('\n').filter(Boolean);
  for (const f of pngs) writeFileSync(f, stripPngMetadata(readFileSync(f)));
  rows.push({ name, display, pages: pngs.length, pdf_bytes: buf.length, pngs, checks });
  ok(Object.values(checks).every(Boolean), `${name} (${display}): ${pngs.length} page(s); ${Object.entries(checks).map(([k, v]) => `${k}=${v}`).join(' ')}`);
}

/** Drops ancillary metadata chunks (eXIf, tEXt, iTXt, zTXt, tIME) from a PNG; the image data is untouched. */
function stripPngMetadata(b: Buffer): Buffer {
  const out: Buffer[] = [b.subarray(0, 8)];
  for (let o = 8; o + 8 <= b.length; ) {
    const len = b.readUInt32BE(o);
    const type = b.toString('latin1', o + 4, o + 8);
    if (!['eXIf', 'tEXt', 'iTXt', 'zTXt', 'tIME'].includes(type)) out.push(b.subarray(o, o + 12 + len));
    o += 12 + len;
  }
  return Buffer.concat(out);
}

const chrome = new Chrome(9371);
try {
  await chrome.connect();
  const p = await chrome.page('print');
  await p.size(1280, 900);
  await p.goto(`${BASE}/sample`);
  await p.waitFor(`!!document.querySelector('[data-scenario="S1"] [data-action="start-sample"]')`);
  await tap(p, null, '[data-scenario="S1"] [data-action="start-sample"]');
  await p.waitFor(`location.pathname.startsWith('/sample/run/')`);
  await p.waitFor(inPane('garage', `!!d.querySelector('[data-composer="findings"]')`) + ' === true', 20000);
  await sleep(1200);
  const S1 = { onWarn: 'override' as const, pick: [1, 2], priceEdit: { key: 'brake_pad_set', rupees: 480 } };
  ok((await walk(p, S1, 'receipt')) === 'receipt', 'S1 walked to the receipt (real confirm taps)');
  await doForMe(p, 'open-receipt');
  await p.waitFor(inPane('customer', `!!d.querySelector('.receipt')`) + ' === true', 15000);

  for (const [display, label] of [['both', 'hindi-english'], ['native', 'hindi'], ['en', 'english']] as const) {
    await p.eval(`localStorage.setItem('gl_display_customer', '${display}'), localStorage.setItem('gl-theme', 'dark'), true`);
    await p.goto(`${BASE}/sample/customer`);
    await p.waitFor(`!!document.querySelector('[data-action="topbar-receipt"], [data-action="open-receipt"]')`, 20000);
    await p.click('[data-action="topbar-receipt"], [data-action="open-receipt"]');
    await p.waitFor(`!!document.querySelector('.receipt [data-receipt="sealed"]')`, 15000);
    await sleep(600);
    await printPdf(p, `customer-${label}`, display);
  }
  // the receipt /verify recomputes (English with Hindi names), dark screen theme: the print must still be light
  await p.goto(`${BASE}/verify`);
  await p.waitFor(`!!document.querySelector('[data-action="load-sample"]')`);
  await p.click('[data-action="load-sample"]');
  await p.waitFor(`!!document.querySelector('[data-verdict="VALID"]') && !!document.querySelector('.receipt')`, 15000);
  await sleep(400);
  await printPdf(p, 'verify-english', 'en (verify)');
  await p.eval(`localStorage.removeItem('gl-theme'), localStorage.removeItem('gl_display_customer'), true`);
} finally {
  await chrome.close?.();
  rmSync(TMP, { recursive: true, force: true });
}
mkdirSync('results', { recursive: true });
writeFileSync('results/b9-print.json', `${JSON.stringify({ base: BASE, at: new Date().toISOString(), failures, rows }, null, 2)}\n`);
console.log(`\nb9-print: ${failures === 0 ? 'PASS' : `${failures} FAILURE(S)`} -> results/b9-print.json, ${OUT}/b9-print-*.png`);
process.exit(failures === 0 ? 0 : 1);
