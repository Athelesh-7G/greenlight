// B7 Task 6: the design foundation checked in a real (headless) browser against a RUNNING keyless app
// (sample mode, GL_DESIGN=1 so /design is served). One script, measured output only:
//   2  axe-core on every route and on both sample panes, in light AND dark (prefers-color-scheme emulated)
//   3  no horizontal scrolling at 320 px on home and /sample (full-page screenshots), and at laptop/desktop widths
//   4  zero requests leave the origin during the whole run (fonts included; every request is recorded), the server's
//      outbound guard stays at 0, and a saved dark theme is applied before the first frame (no flash)
//   7  the favicon rendered at 16 px (and magnified) on light and dark backgrounds
//   8  the hero vignette animates, and rests on its complete final frame under prefers-reduced-motion, in both themes
//  10  docs/screens/b7-*.png: home, sample picker, split screen, /design, logo sheet; desktop and phone; light and dark
//   9  no spend/credit/balance text on any page or pane
// Writes results/b7-check.json and docs/screens/b7-axe.json.
// Run: npm run build && GL_DESIGN=1 node server/index.ts (keyless), then node scripts/b7-check.ts [base]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Chrome, sleep, type Page } from './lib/cdp.ts';
import { act, coach } from './lib/walk.ts';

const BASE = process.argv[2] ?? 'http://localhost:3000';
const ORIGIN = new URL(BASE).origin;
const OUT = 'docs/screens';
const AXE = readFileSync('node_modules/axe-core/axe.min.js', 'utf8');
mkdirSync(OUT, { recursive: true });
type Theme = 'light' | 'dark';
type Frame = 'page' | 'garage' | 'customer';
const THEMES: Theme[] = ['light', 'dark'];

let n = 0;
const results: Array<{ n: number; ok: boolean; what: string }> = [];
const ok = (cond: unknown, what: string) => {
  n += 1;
  results.push({ n, ok: !!cond, what });
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${n}. ${what}`);
  if (!cond) throw new Error(what);
};
const G = `document.querySelector('iframe[title^="Selvam"]')`;
const C = `document.querySelector('iframe[title^="Deepak"]')`;
const inPane = (frame: string, expr: string) => `(() => { const d = ${frame}?.contentDocument; if (!d || !d.body) return null; return (${expr}); })()`;
const FRAME_URL: Record<Exclude<Frame, 'page'>, string> = { garage: '/sample/garage/', customer: '/sample/customer' };

// ---------- network: every request any page makes, from the first navigation to the end ----------
const requests: string[] = [];
const SPEND = /\b(spend|spent|credits?|balance|quota|top[- ]?up|wallet)\b/i;
const spendHits: string[] = [];

interface AxeRow { route: string; theme: Theme; width: number; frame: Frame; violations: Array<{ id: string; impact: string; nodes: number; targets: string[] }> }
const audits: AxeRow[] = [];
const RUN = `axe.run(document, { resultTypes: ['violations'], iframes: false }).then((r) => r.violations.map((x) => ({ id: x.id, impact: x.impact, nodes: x.nodes.length, targets: x.nodes.slice(0, 4).map((q) => String(q.target)) })))`;

async function scheme(p: Page, theme: Theme, reduced = false) {
  await p.cmd('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme }, { name: 'prefers-reduced-motion', value: reduced ? 'reduce' : 'no-preference' }] });
  await sleep(900); // colour transitions (up to --dur-2) settle before a screenshot or an audit
}
async function audit(p: Page, route: string, theme: Theme, frames: Frame[]) {
  const width = await p.eval<number>('window.innerWidth');
  for (const f of frames) {
    const v =
      f === 'page'
        ? (await p.eval(`window.axe ? true : (eval(${JSON.stringify(AXE)}), true)`), await p.eval<AxeRow['violations']>(RUN))
        : await p.evalInFrame<AxeRow['violations']>(FRAME_URL[f], `${AXE}\n;${RUN}`);
    audits.push({ route, theme, width, frame: f, violations: v });
    const text = f === 'page' ? await p.eval<string>('document.body.innerText') : ((await p.eval<string | null>(inPane(f === 'garage' ? G : C, 'd.body.innerText'))) ?? '');
    const m = SPEND.exec(text);
    if (m) spendHits.push(`${route} [${f}] ${theme}: "${text.slice(Math.max(0, m.index - 40), m.index + 40)}"`);
    console.log(`     axe ${route} [${f}] ${theme} ${width}px: ${v.length} violation(s)${v.length ? ` -> ${v.map((x) => `${x.id}/${x.impact}(${x.nodes}) ${x.targets.join(' ')}`).join('; ')}` : ''}`);
  }
}
/** Audit in light and dark; screenshot each theme to docs/screens/b7-<shot>-<theme>.png when a name is given. */
async function station(p: Page, route: string, frames: Frame[], shotName?: string) {
  for (const t of THEMES) {
    await scheme(p, t);
    if (shotName) writeFileSync(path.join(OUT, `b7-${shotName}-${t}.png`), await p.screenshot());
    await audit(p, route, t, frames);
  }
  await scheme(p, 'light');
}
async function overflow(p: Page): Promise<{ scrollWidth: number; innerWidth: number; offenders: string[] }> {
  return p.eval(`(() => {
    const w = window.innerWidth;
    const offenders = [...document.querySelectorAll('body *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > w + 1 && getComputedStyle(e).position !== 'fixed'; })
      .filter((e) => !e.closest('[data-allow-overflow]')).slice(0, 5).map((e) => e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.split(' ').join('.') : ''));
    return { scrollWidth: document.documentElement.scrollWidth, innerWidth: w, offenders };
  })()`);
}
async function fullShot(p: Page, file: string) {
  const { w, h } = await p.eval<{ w: number; h: number }>(`({ w: window.innerWidth, h: document.documentElement.scrollHeight })`);
  writeFileSync(path.join(OUT, file), await p.screenshot({ x: 0, y: 0, width: w, height: Math.min(h, 7000) }));
}
async function elementShot(p: Page, selector: string, file: string) {
  // The sticky app bar would cover the element in a document-coordinate capture: un-stick it for the shot.
  const r = await p.eval<{ x: number; y: number; width: number; height: number }>(`(() => {
    for (const a of document.querySelectorAll('.appbar')) a.style.setProperty('position', 'static', 'important'); // CSSOM: allowed by the CSP
    scrollTo(0, 0);
    const b = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
    return { x: Math.max(0, b.left - 8), y: Math.max(0, b.top - 8), width: b.width + 16, height: b.height + 16 };
  })()`);
  await sleep(250);
  writeFileSync(path.join(OUT, file), await p.screenshot(r));
  await p.eval(`document.querySelectorAll('.appbar').forEach((a) => a.style.removeProperty('position'))`);
}

/** B8: run the guided walkthrough (the judge's own clicks; whitelisted shortcuts only) until a step is done. */
async function runUntil(p: Page, stepId: string, maxActs = 60): Promise<void> {
  for (let i = 0; i < maxActs; i += 1) {
    await sleep(700);
    if ((await coach(p)).done[stepId] === 'yes') return;
    try {
      await act(p, { onWarn: 'override', pick: [1, 2], priceEdit: { key: 'brake_pad_set', rupees: 480 } });
    } catch {
      await sleep(1200);
    }
  }
  throw new Error(`step ${stepId} did not finish`);
}
async function startSample(p: Page, scenario: string) {
  await p.goto(`${BASE}/sample`);
  await p.waitFor(`document.querySelector('[data-scenario="${scenario}"] [data-action="start-sample"]')`);
  await p.eval(`document.querySelector('[data-scenario="${scenario}"] [data-action="start-sample"]').click()`);
  await p.waitFor(`location.pathname.startsWith('/sample/run/')`);
  await p.waitFor(inPane(G, `d.querySelector('[data-composer="findings"]')`));
  await p.waitFor(inPane(C, `d.querySelector('.page.customer')`));
  await sleep(800);
}
async function newPage(chrome: Chrome, name: string, w: number, h: number): Promise<Page> {
  const p = await chrome.page(name);
  // B9: Light is the default with nothing stored; these audits select System so the emulated colour scheme decides.
  await p.cmd('Page.addScriptToEvaluateOnNewDocument', { source: "try { if (!localStorage.getItem('gl-theme')) localStorage.setItem('gl-theme', 'system'); } catch (e) {}" });
  await p.cmd('Network.enable');
  await p.size(w, h);
  await scheme(p, 'light');
  return p;
}

const chrome = new Chrome(9365);
const t0 = Date.now();
const measured: Record<string, unknown> = {};
try {
  await chrome.connect();
  chrome.listeners.push((method, params) => {
    if (method === 'Network.requestWillBeSent') requests.push(String((params['request'] as { url: string }).url));
  });
  const health0 = (await (await fetch(`${BASE}/api/health`)).json()) as { mode: string; outbound_requests_blocked?: number };
  ok(health0.mode === 'sample', `server runs keyless in sample mode (outbound guard ${health0.outbound_requests_blocked})`);

  // ---------------- no theme flash: a saved dark choice is applied before the first frame ----------------
  // First, while this is the only page: headless Chrome may not render frames for background pages.
  const f = await newPage(chrome, 'flash', 1440, 900);
  await f.goto(`${BASE}/verify`);
  await f.eval(`localStorage.setItem('gl-theme', 'dark')`);
  await f.cmd('Page.addScriptToEvaluateOnNewDocument', { source: `requestAnimationFrame(() => { window.__first = { theme: document.documentElement.getAttribute('data-theme'), bg: getComputedStyle(document.documentElement).backgroundColor, bodyBg: document.body ? getComputedStyle(document.body).backgroundColor : null }; });` });
  const flash: Array<Record<string, unknown>> = [];
  for (const route of ['/', '/sample', '/verify']) {
    await f.cmd('Page.bringToFront'); // a background target may not render frames (rAF would never fire)
    await f.goto(`${BASE}${route}`); // the system scheme is emulated LIGHT; the saved choice is dark
    await f.waitFor('window.__first');
    const first = await f.eval<{ theme: string | null; bg: string; bodyBg: string | null }>('window.__first');
    const settled = await f.eval<string>(`getComputedStyle(document.body).backgroundColor`);
    flash.push({ route, first, settled });
    ok(first.theme === 'dark' && (first.bodyBg === null || first.bodyBg === settled), `no theme flash on ${route}: at the first animation frame data-theme=${first.theme}, body ${first.bodyBg ?? '(not parsed yet)'}; settled ${settled}`);
  }
  measured['theme_flash'] = flash;
  await f.eval(`localStorage.removeItem('gl-theme')`);
  await f.cmd('Page.close').catch(() => undefined);

  // ---------------- desktop 1440 x 900: every route, light and dark ----------------
  const d = await newPage(chrome, 'desktop', 1440, 900);
  await d.goto(`${BASE}/`);
  await d.waitFor(`document.querySelector('.hero-demo')`);
  await sleep(600);
  const fonts = await d.eval<Record<string, boolean>>(`document.fonts.ready.then(() => ({ inter: document.fonts.check('16px Inter'), devanagari: document.fonts.check('16px "Noto Sans Devanagari"', 'हिंदी'), tamil: document.fonts.check('16px "Noto Sans Tamil"', 'தமிழ்') }))`);
  ok(fonts['inter'] && fonts['devanagari'] && fonts['tamil'], `self-hosted fonts loaded and usable: ${JSON.stringify(fonts)}`);
  await station(d, '/', ['page'], 'home-desktop');

  // Hero: animated normally; under reduced motion no running animation and the final frame fully shown.
  const running = await d.eval<number>(`document.querySelector('.hero-demo').getAnimations({ subtree: true }).filter((a) => a.playState === 'running').length`);
  ok(running > 0, `hero vignette animates (${running} running CSS animations)`);
  for (const t of THEMES) {
    await scheme(d, t, true);
    const rm = await d.eval<{ running: number; finalOpacity: string; beats: string[] }>(`(() => ({
      running: document.querySelector('.hero-demo').getAnimations({ subtree: true }).filter((a) => a.playState === 'running').length,
      finalOpacity: getComputedStyle(document.querySelector('.hd-b5')).opacity,
      beats: ['.hd-b1', '.hd-b2', '.hd-b3', '.hd-b4', '.hd-b5'].map((s) => { const c = getComputedStyle(document.querySelector(s)); return c.visibility === 'visible' && c.clipPath === 'none' ? c.opacity : 'hidden'; }),
    }))()`);
    ok(rm.running === 0 && rm.beats.every((o) => o === '1'), `hero under prefers-reduced-motion (${t}): ${rm.running} running animations, all five beats fully visible, unclipped (opacity ${rm.beats.join(',')})`);
    await elementShot(d, '.hero-demo', `b7-hero-reduced-motion-${t}.png`);
  }
  await d.eval('scrollTo(0, 0)');
  await scheme(d, 'light');

  await d.goto(`${BASE}/sample`);
  await d.waitFor(`document.querySelectorAll('[data-scenario]').length === 5`);
  await station(d, '/sample', ['page'], 'sample-picker-desktop');

  await startSample(d, 'S1');
  await station(d, '/sample/run (S1 start)', ['page', 'garage', 'customer'], 'sample-split-desktop');
  await runUntil(d, 'ask');
  await sleep(1200);
  await station(d, '/sample/run (S1 question asked)', ['page', 'garage', 'customer']);
  await runUntil(d, 'answer');
  await sleep(1500);
  await station(d, '/sample/run (S1 answer heard, glosses)', ['page', 'garage', 'customer'], 'sample-answer-desktop');
  await runUntil(d, 'choose');
  await sleep(1200);
  await station(d, '/sample/run (S1 chosen)', ['page', 'garage', 'customer']);
  await runUntil(d, 'confirm');
  await sleep(1200);
  await station(d, '/sample/run (S1 confirmed)', ['page', 'garage', 'customer']);
  await runUntil(d, 'receipt');
  await sleep(1500);
  await station(d, '/sample/run (S1 Decision Receipt)', ['page', 'garage', 'customer'], 'sample-receipt-desktop');
  const s1Case = await d.eval<string>(`location.pathname.split('/').pop()`);
  // /verify on its own (the guided demo opens it in its right-hand pane): the same record, handed over in this browser.
  await d.eval(`fetch('/api/cases/${s1Case}/receipt.json', { credentials: 'same-origin', cache: 'no-store' }).then((r) => r.text()).then((t) => (localStorage.setItem('gl-sample-record', t), true))`);
  await d.goto(`${BASE}/verify?from=sample`);
  await d.waitFor(`document.querySelector('[data-verdict="VALID"]')`);
  await station(d, '/verify (S1 record VALID)', ['page'], 'verify-valid-desktop');
  await d.click('[data-action="tamper"]');
  await d.waitFor(`document.querySelector('[data-verdict="INVALID"]')`);
  await station(d, '/verify (tampered, INVALID)', ['page']);

  // Each side on its own at phone widths, in the receipt state (the busiest app bars): the layout viewport must equal
  // the device width (an overflowing page makes a phone browser zoom out, and taps land in the wrong place).
  const standalone: Array<Record<string, unknown>> = [];
  for (const [route, wait] of [
    ['/sample/customer', `document.querySelector('.page.customer')`],
    [`/sample/garage/${s1Case}`, `document.querySelector('[data-composer="findings"], .page')`],
  ] as const) {
    for (const width of [390, 320]) {
      await d.size(width, 844);
      await d.goto(`${BASE}${route}`);
      await d.waitFor(wait);
      await sleep(900);
      for (const t of THEMES) {
        await scheme(d, t);
        const o = await overflow(d);
        standalone.push({ route, width, theme: t, ...o });
        const label = route.startsWith('/sample/garage') ? '/sample/garage/<case>' : route;
        ok(o.innerWidth === width && o.scrollWidth <= width && o.offenders.length === 0, `${label} alone at ${width} px (${t}, receipt state): layout width ${o.innerWidth}, scrollWidth ${o.scrollWidth}${o.offenders.length ? `, offenders ${o.offenders.join(', ')}` : ''}`);
        if (width === 390) await audit(d, `${label} (alone, 390 px)`, t, ['page']);
      }
      await scheme(d, 'light');
    }
  }
  measured['standalone_phone'] = standalone;
  await d.size(1440, 900);

  // The live-mode entry points, as a stranger with no cookies sees them on a keyless server.
  const s = await newPage(chrome, 'stranger', 1440, 900);
  for (const [route, wait] of [
    ['/garage', `document.querySelector('main, .page')`],
    ['/c', `document.querySelector('main, .page')`],
    ['/verify', `document.querySelector('main')`],
    ['/diag/mic', `document.querySelector('main, .page')`],
  ] as const) {
    await s.goto(`${BASE}${route}`);
    await s.waitFor(wait);
    await sleep(500);
    await station(s, route, ['page']);
  }
  await s.goto(`${BASE}/design`);
  await s.waitFor(`document.querySelector('[data-sheet="brand"]')`);
  await sleep(600);
  await station(s, '/design', ['page'], 'design-desktop');
  for (const t of THEMES) {
    await scheme(s, t);
    await elementShot(s, '[data-sheet="brand"]', `b7-logo-sheet-desktop-${t}.png`);
  }
  await scheme(s, 'light');

  // Favicon at 16 px (as in a browser tab) and magnified x8 with no smoothing, on light and dark backgrounds.
  await s.goto(`${BASE}/verify`);
  for (const t of THEMES) {
    await scheme(s, t);
    await s.eval(`(async () => {
      document.body.innerHTML = '';
      const wrap = document.createElement('div');
      wrap.id = 'fav';
      wrap.style.cssText = 'display:inline-flex;gap:28px;align-items:center;padding:24px;font:14px Inter;background:${t === 'dark' ? '#202124' : '#ffffff'};color:${t === 'dark' ? '#e8eaed' : '#202124'}';
      const load = (src) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.src = src; });
      for (const [label, src] of [['favicon.svg', '/favicon.svg'], ['favicon-32.png', '/brand/favicon-32.png']]) {
        const img = await load(src);
        const c16 = document.createElement('canvas'); c16.width = 16; c16.height = 16; c16.getContext('2d').drawImage(img, 0, 0, 16, 16);
        const big = document.createElement('canvas'); big.width = 128; big.height = 128; const g = big.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(c16, 0, 0, 128, 128);
        const tab = document.createElement('span'); tab.style.cssText = 'display:inline-flex;gap:6px;align-items:center;padding:6px 10px;border-radius:8px;background:${t === 'dark' ? '#35363a' : '#f1f3f4'}';
        const small = c16.cloneNode(); small.getContext('2d').drawImage(c16, 0, 0); tab.append(small, document.createTextNode('Greenlight'));
        const col = document.createElement('div'); col.style.cssText = 'display:grid;gap:10px;justify-items:start';
        col.append(tab, big, document.createTextNode(label + ' at 16 px (x8 below)'));
        wrap.append(col);
      }
      document.body.append(wrap);
    })()`);
    await sleep(300);
    await elementShot(s, '#fav', `b7-favicon-16-${t}.png`);
  }
  await scheme(s, 'light');

  // ---------------- phone 390 x 844 ----------------
  const ph = await newPage(chrome, 'phone', 390, 844);
  await ph.goto(`${BASE}/`);
  await ph.waitFor(`document.querySelector('.hero-demo')`);
  await sleep(500);
  await station(ph, '/ (phone)', ['page'], 'home-phone');
  await ph.goto(`${BASE}/sample`);
  await ph.waitFor(`document.querySelectorAll('[data-scenario]').length === 5`);
  await station(ph, '/sample (phone)', ['page'], 'sample-picker-phone');
  await startSample(ph, 'S2');
  await station(ph, '/sample/run (phone, S2 start)', ['page', 'garage', 'customer'], 'sample-split-phone');
  const oRun = await overflow(ph);
  ok(oRun.innerWidth === 390 && oRun.scrollWidth <= 390 && oRun.offenders.length === 0, `/sample/run at 390 px: no zoom-out, no horizontal scroll (layout width ${oRun.innerWidth}, scrollWidth ${oRun.scrollWidth})${oRun.offenders.length ? ` offenders ${oRun.offenders.join(', ')}` : ''}`);
  await ph.goto(`${BASE}/design`);
  await ph.waitFor(`document.querySelector('[data-sheet="brand"]')`);
  await sleep(500);
  await station(ph, '/design (phone)', ['page'], 'design-phone');
  for (const t of THEMES) {
    await scheme(ph, t);
    await elementShot(ph, '[data-sheet="brand"]', `b7-logo-sheet-phone-${t}.png`);
  }
  await scheme(ph, 'light');

  // ---------------- widths: 320 (full-page evidence), laptop 1280, desktop 1920 ----------------
  const widths: Array<Record<string, unknown>> = [];
  const w = await newPage(chrome, 'widths', 320, 720);
  for (const [route, slug, wait] of [
    ['/', 'home', `document.querySelector('.hero-demo')`],
    ['/sample', 'sample', `document.querySelectorAll('[data-scenario]').length === 5`],
  ] as const) {
    for (const [width, height] of [[320, 720], [1280, 800], [1920, 1080]] as const) {
      await w.size(width, height);
      await w.goto(`${BASE}${route}`);
      await w.waitFor(wait);
      await sleep(500);
      for (const t of width === 320 ? THEMES : (['light'] as Theme[])) {
        await scheme(w, t);
        const o = await overflow(w);
        widths.push({ route, width, theme: t, ...o });
        ok(o.innerWidth === width && o.scrollWidth <= width && o.offenders.length === 0, `${route} at ${width} px (${t}): no horizontal scroll, no zoom-out (layout width ${o.innerWidth}, scrollWidth ${o.scrollWidth})${o.offenders.length ? ` offenders ${o.offenders.join(', ')}` : ''}`);
        if (width === 320) {
          await fullShot(w, `b7-${slug}-320-${t}.png`);
          await audit(w, `${route} (320 px)`, t, ['page']);
        }
      }
      await scheme(w, 'light');
    }
  }
  // The sample run page at laptop width too (informational at 320: the split screen is a desktop layout).
  await w.size(1280, 800);
  await startSample(w, 'S3');
  const o1280 = await overflow(w);
  widths.push({ route: '/sample/run', width: 1280, theme: 'light', ...o1280 });
  ok(o1280.innerWidth === 1280 && o1280.scrollWidth <= 1280, `/sample/run at 1280 px: no horizontal scroll (layout width ${o1280.innerWidth}, scrollWidth ${o1280.scrollWidth})`);
  measured['widths'] = widths;

  // ---------------- totals ----------------
  const outbound = requests.filter((u) => !u.startsWith(ORIGIN) && !/^(data|blob|about|chrome|chrome-extension|devtools):/.test(u));
  const fontReqs = [...new Set(requests.filter((u) => /\.woff2(\?|$)/.test(u)).map((u) => u.replace(ORIGIN, '')))];
  measured['requests_total'] = requests.length;
  measured['font_requests'] = fontReqs;
  ok(outbound.length === 0, `zero requests left ${ORIGIN} during the whole run (${requests.length} requests recorded, ${fontReqs.length} font files, all same-origin)${outbound.length ? `: ${outbound.slice(0, 5).join(' ')}` : ''}`);
  const health = (await (await fetch(`${BASE}/api/health`)).json()) as { outbound_requests_blocked?: number };
  ok(health.outbound_requests_blocked === 0, `server outbound guard after the run: ${health.outbound_requests_blocked}`);
  ok(spendHits.length === 0, `no spend/credit/balance text on any page or pane (${audits.length} texts checked)${spendHits.length ? `: ${spendHits.slice(0, 3).join(' | ')}` : ''}`);
  const bad = audits.filter((a) => a.violations.length > 0);
  const routes = [...new Set(audits.map((a) => a.route))];
  writeFileSync(path.join(OUT, 'b7-axe.json'), `${JSON.stringify({ at: new Date().toISOString(), base: BASE, audits }, null, 2)}\n`);
  ok(bad.length === 0, `axe-core: ${audits.length} audits over ${routes.length} routes/states x light+dark (pages and both panes), ${bad.length} with violations (docs/screens/b7-axe.json)`);
  writeFileSync('results/b7-check.json', `${JSON.stringify({ at: new Date().toISOString(), base: BASE, checks: results, audits: { total: audits.length, with_violations: bad.length, light: audits.filter((a) => a.theme === 'light').length, dark: audits.filter((a) => a.theme === 'dark').length, routes }, ...measured }, null, 2)}\n`);
  console.log(`B7 CHECK PASSED (${n} checks, ${Math.round((Date.now() - t0) / 1000)} s; results/b7-check.json)`);
} catch (e) {
  writeFileSync(path.join(OUT, 'b7-axe.json'), `${JSON.stringify({ at: new Date().toISOString(), base: BASE, failed: String(e), audits }, null, 2)}\n`);
  console.error(String(e).slice(0, 1500));
  process.exitCode = 1;
} finally {
  chrome.close();
}
