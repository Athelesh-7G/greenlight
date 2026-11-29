// B7 Task 3: the brand files, generated from ONE mark geometry (client/src/ui/Wordmark.tsx: MARK_BARS, MARK_TICK).
// SVGs are written as text; PNGs (favicon-32, apple-touch-icon 180, icons 192/512, maskable 512, Open Graph 1200x630)
// are rendered by the headless Chrome already used by the browser checks (no native install, no new dependency).
// Run: node scripts/brand-assets.ts   (writes client/public/brand/*, client/public/favicon.svg, docs/brand/*)
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Chrome, sleep } from './lib/cdp.ts';
import { MARK_BARS, MARK_TICK } from '../client/src/ui/mark-geometry.ts';

const OUT = 'client/public/brand';
mkdirSync(OUT, { recursive: true });
mkdirSync('docs/brand', { recursive: true });
const C = { ink: '#191b1f', inkDark: '#edebe6', brand: '#138a5a', brandDark: '#3fbf86', bg: '#f7f6f2', bgDark: '#111214' };
const FONT = "Inter, 'Segoe UI', system-ui, -apple-system, sans-serif";

const mark = (bars: string, tick: string, extra = '') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" fill="none" stroke-width="4.6" stroke-linecap="round" stroke-linejoin="round"${extra}><title>Greenlight</title><path d="${MARK_BARS}" stroke="${bars}"/><path d="${MARK_TICK}" stroke="${tick}"/></svg>\n`;
const files: Record<string, string> = {
  'mark.svg': mark(C.ink, C.brand),
  'mark-dark.svg': mark(C.inkDark, C.brandDark),
  'mark-mono.svg': mark(C.ink, C.ink),
  'mark-mono-white.svg': mark('#ffffff', '#ffffff'),
};
// The favicon follows the browser's colour scheme on its own.
const favicon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" fill="none" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"><style>.b{stroke:${C.ink}}.t{stroke:${C.brand}}@media (prefers-color-scheme:dark){.b{stroke:${C.inkDark}}.t{stroke:${C.brandDark}}}</style><path class="b" d="${MARK_BARS}"/><path class="t" d="${MARK_TICK}"/></svg>\n`;
const lockupH = (ink: string, brand: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 64" fill="none"><title>Greenlight</title><g transform="translate(4 8) scale(1)" stroke-width="4.6" stroke-linecap="round" stroke-linejoin="round"><path d="${MARK_BARS}" stroke="${ink}"/><path d="${MARK_TICK}" stroke="${brand}"/></g><text x="64" y="43" font-family="${FONT}" font-size="34" font-weight="650" letter-spacing="-0.85" fill="${ink}">Greenlight</text></svg>\n`;
const lockupS = (ink: string, brand: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 150" fill="none"><title>Greenlight</title><g transform="translate(74 6) scale(1.5)" stroke-width="4.6" stroke-linecap="round" stroke-linejoin="round"><path d="${MARK_BARS}" stroke="${ink}"/><path d="${MARK_TICK}" stroke="${brand}"/></g><text x="110" y="132" text-anchor="middle" font-family="${FONT}" font-size="34" font-weight="650" letter-spacing="-0.85" fill="${ink}">Greenlight</text></svg>\n`;
files['lockup-horizontal.svg'] = lockupH(C.ink, C.brand);
files['lockup-horizontal-dark.svg'] = lockupH(C.inkDark, C.brandDark);
files['lockup-stacked.svg'] = lockupS(C.ink, C.brand);
files['lockup-stacked-dark.svg'] = lockupS(C.inkDark, C.brandDark);
for (const [name, body] of Object.entries(files)) writeFileSync(path.join(OUT, name), body);
writeFileSync('client/public/favicon.svg', favicon);
writeFileSync(
  'client/public/manifest.webmanifest',
  `${JSON.stringify(
    {
      name: 'Greenlight',
      short_name: 'Greenlight',
      description: 'Say it in Tamil. They hear it in Hindi. They approve it with one tap.',
      start_url: '/',
      display: 'standalone',
      background_color: C.bg,
      theme_color: C.bg,
      icons: [
        { src: '/brand/icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: '/brand/icon-512.png', sizes: '512x512', type: 'image/png' },
        { src: '/brand/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        { src: '/favicon.svg', sizes: 'any', type: 'image/svg+xml' },
      ],
    },
    null,
    2,
  )}\n`,
);

// ---------------- PNGs through headless Chrome ----------------
// The bundled Inter, inlined (a data: page cannot load file:// fonts).
const fontUrl = `data:font/woff2;base64,${readFileSync(path.resolve('node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2')).toString('base64')}`;
const page = (body: string, w: number, h: number, bg: string) =>
  `<!doctype html><html><head><meta charset="utf-8"><style>@font-face{font-family:Inter;src:url('${fontUrl}') format('woff2-variations');font-weight:100 900}html,body{margin:0;width:${w}px;height:${h}px;background:${bg};font-family:Inter,sans-serif;overflow:hidden}</style></head><body>${body}</body></html>`;
const tile = (size: number, radius: number, pad: number) =>
  page(`<div style="width:${size}px;height:${size}px;border-radius:${radius}px;background:${C.ink};display:grid;place-items:center">${mark(C.inkDark, C.brandDark).replace('<svg ', `<svg width="${size - 2 * pad}" height="${size - 2 * pad}" `)}</div>`, size, size, 'transparent');
const og = page(
  `<div style="box-sizing:border-box;width:1200px;height:630px;padding:72px 80px;display:flex;flex-direction:column;justify-content:space-between;background:${C.bg};color:${C.ink}">
     <div style="display:flex;align-items:center;gap:18px;font-size:44px;font-weight:650;letter-spacing:-1px">${mark(C.ink, C.brand).replace('<svg ', '<svg width="64" height="64" ')}Greenlight</div>
     <div style="font-size:64px;line-height:1.08;font-weight:700;letter-spacing:-2px;max-width:1000px">Say it in Tamil. They hear it in Hindi. They approve it with one tap.</div>
     <div style="font-size:26px;color:#363b43;max-width:980px;line-height:1.4">A two-sided repair conversation for two-wheeler garages, with every approved item, price and version recorded.</div>
   </div>`,
  1200,
  630,
  C.bg,
);
const jobs: Array<[file: string, html: string, w: number, h: number, transparent: boolean]> = [
  // The PNG favicon (browsers without SVG favicons, e.g. Safari) cannot follow the colour scheme: a light rounded plate
  // keeps the ink bars legible on dark tab strips too.
  ['favicon-32.png', page(`<div style="width:32px;height:32px;border-radius:7px;background:#ffffff;display:grid;place-items:center">${mark(C.ink, C.brand).replace('<svg ', '<svg width="27" height="27" ')}</div>`, 32, 32, 'transparent'), 32, 32, true],
  ['apple-touch-icon.png', tile(180, 40, 34), 180, 180, false],
  ['icon-192.png', tile(192, 42, 36), 192, 192, true],
  ['icon-512.png', tile(512, 112, 96), 512, 512, true],
  ['icon-maskable-512.png', page(`<div style="width:512px;height:512px;background:${C.ink};display:grid;place-items:center">${mark(C.inkDark, C.brandDark).replace('<svg ', '<svg width="280" height="280" ')}</div>`, 512, 512, C.ink), 512, 512, false],
  ['og-image.png', og, 1200, 630, false],
];
const chrome = new Chrome(9391);
try {
  await chrome.connect();
  const p = await chrome.page('brand');
  for (const [file, html, w, h, transparent] of jobs) {
    await p.cmd('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
    await p.cmd('Emulation.setDefaultBackgroundColorOverride', transparent ? { color: { r: 0, g: 0, b: 0, a: 0 } } : {});
    await p.cmd('Page.navigate', { url: `data:text/html;base64,${Buffer.from(html).toString('base64')}` });
    await sleep(700);
    const { data } = (await p.cmd('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: w, height: h, scale: 1 } })) as { data: string };
    writeFileSync(path.join(OUT, file), Buffer.from(data, 'base64'));
    console.log(`wrote ${OUT}/${file} (${w}x${h})`);
  }
} finally {
  chrome.close();
}
console.log(`wrote ${Object.keys(files).length} SVGs to ${OUT}, client/public/favicon.svg, client/public/manifest.webmanifest`);
