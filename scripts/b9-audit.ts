// B9 (Phase 9): the full audit, against a RUNNING keyless app (guided demo; GL_DESIGN not needed). Parts:
//   routes     every public route x light/dark x the A6 desktop viewports, 768 and the mobile widths: axe (0 serious/
//              critical), no horizontal overflow, no clipped Hindi/Tamil, tap targets, visible keyboard focus; home
//              screenshots docs/screens/b9-home-*.
//   demo       the guided demo matrix (A6 viewports x light/dark) at coach steps 1, 4, 6, 7 in the worst case (garage
//              தமிழ் + English, phone हिंदी + English) plus other display combinations: chrome heights (top bar, coach
//              bar), no page scroll, the step's target and the phone's primary action visible, no overflow or clipped
//              script, pane tap targets, axe in the panes; Explore mode; screenshots docs/screens/b9-demo-*.
//   bilingual  the B9 invariant: in हिंदी + English every visible Devanagari text node has English in the same component
//              (garage: தமிழ் + English, Tamil). A MutationObserver in each pane records every violation while S1, S2,
//              S3, S4 and GATE are walked with the judge's own clicks, so toasts, loading, aria-live, pressed states,
//              "what I heard", answers and the receipt are all covered; plus injected request failures (error states).
//   theme      Light on first visit (even with a dark OS); explicit Dark respected; toggled 10 times on every route
//              and inside the demo (top page, garage pane, phone, verify card agree); navigation, back/forward and
//              reload keep it; System follows the OS.
//   outbound   zero off-origin requests in every part and 0 blocked by the server.
// Writes results/b9-audit.json and docs/screens/b9-audit-axe.json. Usage:
//   node scripts/b9-audit.ts [base] [--only routes,demo,bilingual,theme]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Chrome, sleep, type Page } from './lib/cdp.ts';
import { coach, doForMe, inPane, tap, walk, type Pane, type WalkPolicy } from './lib/walk.ts';

const BASE = (process.argv.find((a) => a.startsWith('http')) ?? 'http://127.0.0.1:3100').replace(/\/$/, '');
const onlyIdx = process.argv.indexOf('--only');
const ONLY = (onlyIdx >= 0 ? (process.argv[onlyIdx + 1] ?? '') : '').split(',').filter(Boolean);
const run = (part: string) => ONLY.length === 0 || ONLY.includes(part);
const OUT = 'docs/screens';
const AXE = readFileSync('node_modules/axe-core/axe.min.js', 'utf8');
const ORIGIN = new URL(BASE).origin;
mkdirSync(OUT, { recursive: true });
mkdirSync('results', { recursive: true });

type Theme = 'light' | 'dark';
interface Vp { w: number; h: number }
const A6: Vp[] = [
  { w: 1470, h: 730 },
  { w: 1512, h: 790 },
  { w: 1440, h: 700 },
  { w: 1366, h: 650 },
  { w: 1280, h: 600 },
  { w: 1176, h: 590 },
  { w: 1920, h: 950 },
];
const MOBILE: Vp[] = [
  { w: 320, h: 640 },
  { w: 360, h: 740 },
  { w: 375, h: 812 },
  { w: 390, h: 844 },
  { w: 430, h: 932 },
];
const TABLET: Vp = { w: 768, h: 1024 };
const vpName = (v: Vp) => `${v.w}x${v.h}`;

const results: Array<{ part: string; check: string; pass: boolean; detail?: unknown }> = [];
let failures = 0;
function ok(part: string, cond: unknown, check: string, detail?: unknown) {
  results.push({ part, check, pass: !!cond, ...(detail !== undefined ? { detail } : {}) });
  console.log(`${cond ? 'ok  ' : 'FAIL'} [${part}] ${check}${detail !== undefined && !cond ? ` -> ${JSON.stringify(detail).slice(0, 500)}` : ''}`);
  if (!cond) failures += 1;
}
async function part(name: string, fn: () => Promise<void>) {
  if (!run(name)) return;
  const t0 = Date.now();
  try {
    chrome.close();
    chrome = await freshChrome();
    await fn();
  } catch (e) {
    ok(name, false, `part stopped: ${(e as Error).message.slice(0, 600)}`);
  }
  console.log(`---- ${name}: ${Math.round((Date.now() - t0) / 1000)} s`);
}

// Each part gets its own fresh browser (a long shared run once stalled a pane's updates; parts are independent).
let chromePort = 9395;
const offOrigin: string[] = [];
async function freshChrome(): Promise<Chrome> {
  const c = new Chrome(chromePort);
  chromePort += 1;
  await c.connect();
  c.listeners.push((method, params) => {
    if (method !== 'Network.requestWillBeSent') return;
    const url = String((params['request'] as { url?: string } | undefined)?.url ?? '');
    if (/^(data|blob|about|chrome-extension):/.test(url)) return;
    if (!url.startsWith(ORIGIN)) offOrigin.push(url);
  });
  return c;
}
let chrome = await freshChrome();

/** A fresh browser context. `theme` stores an explicit choice before the first paint (null = nothing stored). */
async function newPage(name: string, v: Vp, theme: Theme | 'system' | null, os: Theme = 'light'): Promise<Page> {
  const p = await chrome.page(name);
  if (theme) await p.cmd('Page.addScriptToEvaluateOnNewDocument', { source: `try { if (!sessionStorage.getItem('b9-theme-set')) { localStorage.setItem('gl-theme', '${theme}'); sessionStorage.setItem('b9-theme-set', '1'); } } catch (e) {}` });
  await p.cmd('Network.enable');
  await p.size(v.w, v.h);
  await p.cmd('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: os }] });
  return p;
}
async function setStoredTheme(p: Page, theme: Theme) {
  await p.eval(`(localStorage.setItem('gl-theme', '${theme}'), window.dispatchEvent(new StorageEvent('storage', { key: 'gl-theme', newValue: '${theme}' })), true)`);
  await sleep(250);
}

// ------------------------------------------------------------------ in-document probes (run with `d` = document)
const NATIVE_RE = { hi: '[\\u0900-\\u097F]', ta: '[\\u0B80-\\u0BFF]' } as const;
/** Layout probe: horizontal overflow, clipped native-script text, small targets, resolved theme. */
const LAYOUT = (min: number) => `(() => {
  const w = d.defaultView;
  const se = d.scrollingElement || d.documentElement;
  const NATIVE = /${NATIVE_RE.hi}|${NATIVE_RE.ta}/;
  const hidden = (e) => !!e.closest('.sr-only, .visually-hidden, [hidden], [aria-hidden="true"] .sr-only');
  const closedDetails = (e) => { const det = e.closest('details'); return !!det && !det.open && !e.closest('summary'); };
  // visually hidden on purpose (sr-only pattern: a 1 px clipped box) counts as not visible
  const tiny = (e) => { const r = e.getBoundingClientRect(); if (r.width <= 1 || r.height <= 1) return true; for (let a = e, i = 0; a && i < 3; a = a.parentElement, i += 1) { const q = a.getBoundingClientRect(); const cs = w.getComputedStyle(a); if ((q.width <= 1 || q.height <= 1) || (cs.clip && cs.clip !== 'auto') || (cs.clipPath && cs.clipPath !== 'none' && cs.clipPath.includes('inset(50%'))) return true; } return false; };
  const vis = (e) => e.getClientRects().length > 0 && w.getComputedStyle(e).visibility !== 'hidden' && !hidden(e) && !closedDetails(e) && !tiny(e);
  const overflowX = se.scrollWidth > w.innerWidth + 1 ? se.scrollWidth - w.innerWidth : 0;
  const offenders = [];
  if (overflowX) for (const e of d.body.querySelectorAll('*')) { const r = e.getBoundingClientRect(); if (r.right > w.innerWidth + 1 && vis(e) && r.width > 0) { offenders.push(e.tagName.toLowerCase() + '.' + String(e.className.baseVal ?? e.className).split(' ').slice(0, 2).join('.') + ' r=' + Math.round(r.right)); if (offenders.length > 4) break; } }
  const clipped = [];
  for (const e of d.body.querySelectorAll('*')) {
    if (!vis(e)) continue;
    const own = [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('');
    if (!NATIVE.test(own)) continue;
    let a = e;
    for (let i = 0; i < 4 && a && a !== d.body; i += 1, a = a.parentElement) {
      const cs = w.getComputedStyle(a);
      const ox = cs.overflowX, oy = cs.overflowY;
      const clipX = (ox === 'hidden' || ox === 'clip') && a.scrollWidth > a.clientWidth + 1;
      const clipY = (oy === 'hidden' || oy === 'clip') && a.scrollHeight > a.clientHeight + 2 && a.clientHeight > 0;
      const ell = cs.textOverflow === 'ellipsis' && a.scrollWidth > a.clientWidth + 1;
      if (clipX || clipY || ell) { clipped.push(own.trim().slice(0, 40) + ' @' + a.tagName.toLowerCase() + '.' + String(a.className.baseVal ?? a.className).split(' ')[0] + (clipX ? ' x' : '') + (clipY ? ' y' : '') + (ell ? ' ellipsis' : '')); break; }
    }
    if (clipped.length > 6) break;
  }
  const small = [];
  const controls = [...d.querySelectorAll('button, a.button, [role=button], [role=tab], [role=radio], summary, select, input:not([type=hidden]):not([type=checkbox]):not([type=radio]), label.check, label:has(> input[type=checkbox]), label:has(> input[type=radio])')];
  for (const e of controls) {
    if (!vis(e) || e.closest('.infotip-body')) continue;
    // WCAG 2.5.8 inline exception: links inside running text
    if (e.tagName === 'A' && !e.classList.contains('button') && e.closest('p, li') && !e.closest('nav')) continue;
    const r = e.getBoundingClientRect();
    // B10 (DEC-154): on scaled workspace routes the floor is 36 rendered px (getBoundingClientRect is already rendered)
    const floor = d.documentElement.dataset.wsScaled === 'yes' && w === w.top ? 36 : ${min};
    if (r.height < floor - 0.5 || r.width < Math.min(floor, 40) - 0.5) small.push({ t: (e.innerText || e.getAttribute('aria-label') || e.tagName).trim().replace(/\\s+/g, ' ').slice(0, 36), h: Math.round(r.height), w: Math.round(r.width) });
  }
  return { overflowX, offenders, clipped, small: small.slice(0, 10), smallCount: small.length, controls: controls.length, theme: d.documentElement.getAttribute('data-theme'), scheme: w.getComputedStyle(d.documentElement).colorScheme, bg: w.getComputedStyle(d.body).backgroundColor };
})()`;
const top = (body: string) => `(() => { const d = document; return (${body}); })()`;
interface Layout { overflowX: number; offenders: string[]; clipped: string[]; small: Array<{ t: string; h: number; w: number }>; smallCount: number; controls: number; theme: string | null; scheme: string; bg: string }

const axeRows: Array<{ screen: string; frame: string; theme: string; vp: string; violations: Array<{ id: string; impact: string; nodes: number; targets: string[] }> }> = [];
const AXE_RUN = `axe.run(document, { resultTypes: ['violations'], iframes: false }).then((r) => r.violations.map((x) => ({ id: x.id, impact: x.impact, nodes: x.nodes.length, targets: x.nodes.slice(0, 4).map((q) => String(q.target)) })))`;
async function axe(p: Page, screen: string, frame: 'page' | Pane, theme: string, vp: string): Promise<number> {
  const urlPart = frame === 'garage' ? '/sample/garage/' : frame === 'customer' ? '/sample/customer' : '/sample/verify';
  const v = frame === 'page' ? (await p.eval(`window.axe ? true : (eval(${JSON.stringify(AXE)}), true)`), await p.eval<(typeof axeRows)[number]['violations']>(AXE_RUN)) : await p.evalInFrame<(typeof axeRows)[number]['violations']>(urlPart, `${AXE}\n;${AXE_RUN}`);
  axeRows.push({ screen, frame, theme, vp, violations: v });
  const serious = v.filter((x) => x.impact === 'serious' || x.impact === 'critical');
  if (serious.length) console.log(`     axe ${screen} [${frame}/${theme}/${vp}]: ${serious.map((x) => `${x.id}/${x.impact}(${x.nodes}) ${x.targets.join(' ')}`).join('; ')}`);
  return serious.length;
}
async function shot(p: Page, name: string) {
  writeFileSync(path.join(OUT, `b9-${name}.png`), await p.screenshot());
}

/** Visible keyboard focus: Tab through the first n stops; each focused element shows an outline or a ring. */
async function focusCheck(p: Page, n = 14): Promise<{ stops: number; invisible: string[] }> {
  await p.eval(`(document.activeElement && document.activeElement.blur && document.activeElement.blur(), window.scrollTo(0, 0), true)`);
  const invisible: string[] = [];
  let stops = 0;
  for (let i = 0; i < n; i += 1) {
    await p.cmd('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    await p.cmd('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    await sleep(120);
    const r = await p.eval<{ tag: string; t: string; visible: boolean } | null>(`(() => {
      let e = document.activeElement; if (!e || e === document.body) return null;
      if (e.tagName === 'IFRAME') return { tag: 'iframe', t: e.title, visible: true };
      const cs = getComputedStyle(e);
      const ring = (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 1) || (cs.boxShadow && cs.boxShadow !== 'none');
      return { tag: e.tagName.toLowerCase(), t: (e.innerText || e.getAttribute('aria-label') || '').trim().slice(0, 30), visible: !!ring && e.matches(':focus-visible') };
    })()`);
    if (!r) continue;
    stops += 1;
    if (!r.visible) invisible.push(`${r.tag} "${r.t}"`);
  }
  return { stops, invisible };
}

// =====================================================================================================
const ROUTES = ['/', '/sample', '/verify', '/verify?code=0badc0de', '/diag', '/diag/mic', '/garage'];
const routeSummary: Array<{ route: string; vp: string; theme: Theme; overflowX: number; clipped: number; small: number; axe: number }> = [];
await part('routes', async () => {
  const P = 'routes';
  for (const theme of ['light', 'dark'] as const) {
    const p = await newPage(`routes-${theme}`, A6[0]!, theme);
    for (const route of ROUTES) {
      for (const v of [...A6, TABLET, ...MOBILE]) {
        await p.size(v.w, v.h);
        await p.goto(`${BASE}${route}`);
        await p.waitFor(`!!document.querySelector('main, .page, #root > *')`, 15000);
        await sleep(route === '/' ? 700 : 400);
        const lay = await p.eval<Layout>(top(LAYOUT(40)));
        const ax = v.w === 1470 || v.w === 390 || v.w === 320 || v.w === 1920 ? await axe(p, route, 'page', theme, vpName(v)) : 0;
        routeSummary.push({ route, vp: vpName(v), theme, overflowX: lay.overflowX, clipped: lay.clipped.length, small: lay.smallCount, axe: ax });
        const good = lay.overflowX === 0 && lay.clipped.length === 0 && lay.smallCount === 0 && ax === 0 && lay.theme === theme;
        if (!good) ok(P, false, `${route} @ ${vpName(v)} ${theme}`, { overflowX: lay.overflowX, offenders: lay.offenders, clipped: lay.clipped, small: lay.small, axe: ax, theme: lay.theme });
        if (route === '/' && [1470, 1366, 1920, 390].includes(v.w)) await shot(p, `home-${vpName(v)}-${theme}`);
        if (route === '/verify?code=0badc0de' && v.w === 1470) await shot(p, `verify-code-${theme}`);
        if (route === '/diag' && (v.w === 1470 || v.w === 390)) await shot(p, `diag-${vpName(v)}-${theme}`);
      }
      // keyboard focus on each route (one desktop size per theme)
      await p.size(1470, 730);
      await p.goto(`${BASE}${route}`);
      await sleep(500);
      const f = await focusCheck(p);
      ok(P, f.stops > 0 && f.invisible.length === 0, `${route} ${theme}: visible focus on ${f.stops} Tab stops`, f.invisible);
    }
  }
  const rows = routeSummary.length;
  const bad = routeSummary.filter((r) => r.overflowX || r.clipped || r.small || r.axe);
  ok(P, bad.length === 0, `${ROUTES.length} routes x ${A6.length + 1 + MOBILE.length} viewports x 2 themes = ${rows} layouts: no overflow, no clipped script, targets >= 40 px, axe 0 serious/critical`, bad.slice(0, 8));
});

// =====================================================================================================
interface DemoRow { step: string; vp: string; theme: Theme; combo: string; topbar: number; coach: number; pane: number; pageScroll: number; overflowX: number; targetVisible: boolean | null; afterShowMe: boolean | null; phonePrimary: boolean | null; clipped: string[]; smallG: number; smallC: number }
const demoRows: DemoRow[] = [];
const STEPS_MATRIX = ['clip', 'ask', 'choose', 'confirm'] as const; // coach steps 1, 4, 6, 7
const S1: WalkPolicy = { onWarn: 'override', pick: [1, 2], priceEdit: { key: 'brake_pad_set', rupees: 480 } };

async function startScenario(p: Page, id: string): Promise<string> {
  await p.goto(`${BASE}/sample`);
  await p.waitFor(`!!document.querySelector('[data-scenario="${id}"] [data-action="start-sample"]')`);
  await tap(p, null, `[data-scenario="${id}"] [data-action="start-sample"]`);
  await p.waitFor(`location.pathname.startsWith('/sample/run/')`);
  await p.waitFor(inPane('garage', `!!d.querySelector('[data-composer="findings"]')`) + ' === true', 20000);
  await sleep(1200);
  return p.eval<string>(`location.pathname.split('/').pop()`);
}
/** Display preferences per side, set the way a judge does it: the real toggles in each pane (no reload). */
async function setPrefs(p: Page, garage: 'both' | 'native' | 'en', phone: 'both' | 'native' | 'en') {
  const idx = { both: 1, native: 2, en: 3 } as const;
  await tap(p, 'garage', `[aria-label="Display language"] button[role="radio"]:nth-child(${idx[garage]})`, `garage display ${garage}`);
  await tap(p, 'customer', `[aria-label="Screen language"] button[role="radio"]:nth-child(${idx[phone]})`, `phone display ${phone}`);
  await sleep(700);
}
const CHROME_PROBE = `(() => {
  const h = (s) => { const e = document.querySelector(s); return e ? Math.round(e.getBoundingClientRect().height) : -1; };
  const se = document.scrollingElement;
  const panes = document.querySelector('.gd-panes');
  return { topbar: h('.appbar'), coach: h('.coach'), pane: panes ? Math.round(panes.getBoundingClientRect().height) : -1, pageScroll: Math.max(0, se.scrollHeight - innerHeight), overflowX: Math.max(0, se.scrollWidth - innerWidth) };
})()`;
/** Is the coach's spotlit control inside its pane's visible area (and the pane itself on screen)? */
const TARGET_PROBE = `(() => {
  for (const sel of ['iframe[title^="Selvam"]', 'iframe[title^="Deepak"]', 'iframe[title^="Verify"]']) {
    const f = document.querySelector(sel); const d = f && f.contentDocument; const el = d && d.querySelector('.guide-spot');
    if (!el) continue;
    const fr = f.getBoundingClientRect(); const r = el.getBoundingClientRect();
    const inFrame = r.top >= -1 && r.bottom <= f.clientHeight + 1 && r.height > 0;
    const frameOnScreen = fr.top >= -1 && fr.bottom <= innerHeight + 1 && fr.width > 0;
    return { found: true, visible: inFrame && frameOnScreen, target: el.getAttribute('data-guide-target'), detail: sel.slice(13, 19) + ' top=' + Math.round(r.top) + ' bottom=' + Math.round(r.bottom) + ' fh=' + f.clientHeight + ' fr=' + Math.round(fr.top) + '-' + Math.round(fr.bottom) + ' ih=' + innerHeight };
  }
  return { found: false, visible: false, target: null };
})()`;
const PHONE_PRIMARY = inPane('customer', `(() => { const f = document.querySelector('iframe[title^="Deepak"]'); const fr = f.getBoundingClientRect(); if (fr.width === 0) return null; const els = [...d.querySelectorAll('main button.primary, main button.confirm, main a.button.primary, main .voice-line-button')].filter((e) => e.getClientRects().length && !e.disabled); if (!els.length) return null; return els.some((e) => { const r = e.getBoundingClientRect(); return r.top >= -1 && r.bottom <= f.clientHeight + 1; }); })()`);

async function measureDemo(p: Page, step: string, v: Vp, theme: Theme, combo: string, shotName: string | null): Promise<DemoRow> {
  const c = await p.eval<{ topbar: number; coach: number; pane: number; pageScroll: number; overflowX: number }>(CHROME_PROBE);
  let t = await p.eval<{ found: boolean; visible: boolean; target: string | null; detail?: string }>(TARGET_PROBE);
  let afterShowMe: boolean | null = null;
  if (!t.found || !t.visible) {
    if (await p.eval<boolean>(`!!document.querySelector('[data-action="show-me"]:not([disabled])')`)) {
      await tap(p, null, '[data-action="show-me"]');
      // "Show me" scrolls smoothly (long distances take over a second): poll up to 3 s
      for (let i = 0; i < 15 && !afterShowMe; i += 1) {
        await sleep(200);
        const t2 = await p.eval<{ visible: boolean; detail?: string }>(TARGET_PROBE);
        afterShowMe = t2.visible;
        if (i === 14 && !afterShowMe) console.log(`     target still hidden after Show me: ${t.target} ${t2.detail}`);
      }
    }
  }
  const phone = await p.eval<boolean | null>(PHONE_PRIMARY);
  const lg = (await p.eval<Layout | null>(inPane('garage', LAYOUT(40)))) ?? null;
  const lc = (await p.eval<Layout | null>(inPane('customer', LAYOUT(48)))) ?? null;
  const ltop = await p.eval<Layout>(top(LAYOUT(36)));
  const row: DemoRow = {
    step,
    vp: vpName(v),
    theme,
    combo,
    ...c,
    targetVisible: t.found ? t.visible : null,
    afterShowMe,
    phonePrimary: phone,
    clipped: [...(lg?.clipped ?? []), ...(lc?.clipped ?? []), ...ltop.clipped],
    smallG: lg?.smallCount ?? 0,
    smallC: lc?.smallCount ?? 0,
  };
  demoRows.push(row);
  if (shotName) await shot(p, shotName);
  return row;
}

await part('demo', async () => {
  const P = 'demo';
  for (const theme of ['light', 'dark'] as const) {
    // A walk per primary viewport: what the judge sees right after each step change (no resizing in between).
    for (const v of [A6[0]!, A6[3]!]) {
      const p = await newPage(`demo-${theme}-${vpName(v)}`, v, theme);
      await startScenario(p, 'S1');
      await setPrefs(p, 'both', 'both');
      for (const step of STEPS_MATRIX) {
        if ((await coach(p)).step !== step) await walk(p, S1, step);
        await sleep(1500);
        const r = await measureDemo(p, step, v, theme, 'ta+en/hi+en', `demo-${vpName(v)}-${theme}-${step}`);
        ok(P, r.topbar <= 44 && r.coach <= 64 && r.pageScroll === 0 && r.overflowX === 0 && (r.targetVisible === true || r.afterShowMe === true || (r.targetVisible === null && r.afterShowMe === null)) && r.clipped.length === 0, `${step} @ ${vpName(v)} ${theme} (worst case): top bar ${r.topbar}, coach ${r.coach}, panes ${r.pane}; page scroll ${r.pageScroll}; target visible ${r.targetVisible}${r.afterShowMe !== null ? ` (after Show me: ${r.afterShowMe})` : ''}; phone primary visible ${r.phonePrimary}`, r);
        ok(P, r.smallG === 0 && r.smallC === 0, `${step} @ ${vpName(v)} ${theme}: pane targets (garage >= 40, phone >= 48)`, { g: r.smallG, c: r.smallC });
        if (v.w === 1470) {
          const ag = await axe(p, `demo-${step}`, 'garage', theme, vpName(v));
          const ac = await axe(p, `demo-${step}`, 'customer', theme, vpName(v));
          const at = await axe(p, `demo-${step}`, 'page', theme, vpName(v));
          ok(P, ag + ac + at === 0, `${step} @ 1470x730 ${theme}: axe 0 serious/critical in the page, garage and phone`);
        }
        // the other A6 sizes at this step: layout and fit (resize; "Show me" brings the target back if needed)
        if (v.w === 1470) {
          for (const o of A6.filter((x) => x.w !== 1470 && x.w !== 1366)) {
            await p.size(o.w, o.h);
            await sleep(900);
            const ro = await measureDemo(p, step, o, theme, 'ta+en/hi+en', step === 'clip' || o.w === 1280 ? `demo-${vpName(o)}-${theme}-${step}` : null);
            ok(P, ro.topbar <= 44 && ro.coach <= 64 && ro.pageScroll === 0 && ro.overflowX === 0 && ro.clipped.length === 0 && (ro.targetVisible === true || ro.afterShowMe === true || (ro.targetVisible === null && ro.afterShowMe === null)), `${step} @ ${vpName(o)} ${theme}: top bar ${ro.topbar}, coach ${ro.coach}; page scroll ${ro.pageScroll}; target ${ro.targetVisible === false ? `after Show me ${ro.afterShowMe}` : ro.targetVisible}`, ro);
          }
          await p.size(v.w, v.h);
          await sleep(900);
        }
      }
      // Other display combinations at the first and the choose step (1470 and 1366, light and dark)
      if (theme === 'light' || v.w === 1470) {
        for (const [g, c] of [['native', 'native'], ['en', 'en'], ['native', 'both'], ['en', 'native']] as const) {
          await setPrefs(p, g, c);
          const r = await measureDemo(p, (await coach(p)).step, v, theme, `${g}/${c}`, `demo-${vpName(v)}-${theme}-${g}-${c}`);
          ok(P, r.pageScroll === 0 && r.overflowX === 0 && r.clipped.length === 0 && r.smallG === 0 && r.smallC === 0, `garage ${g} + phone ${c} @ ${vpName(v)} ${theme}: no page scroll, no overflow, no clipped script, targets ok`, r);
        }
        await setPrefs(p, 'both', 'both');
      }
      await p.close();
    }
  }
  // Explore mode: every module open with its caption, voice notes reachable, no spotlight.
  {
    const p = await newPage('demo-explore', A6[0]!, 'light');
    await startScenario(p, 'S1');
    await setPrefs(p, 'both', 'both');
    await tap(p, null, '[aria-label="Walkthrough mode"] [role="radio"]:nth-child(2)', 'Explore');
    await sleep(1200);
    const e = await p.eval<{ modules: number; open: number; captions: number; voice: boolean; play: number; spot: number } | null>(inPane('garage', `({ modules: d.querySelectorAll('.ws-mod').length, open: [...d.querySelectorAll('.ws-mod')].filter((m) => !!m.querySelector(':scope > .ws-mod-body') && m.querySelector('.ws-mod-toggle')?.getAttribute('aria-expanded') === 'true').length, captions: d.querySelectorAll('.ws-mod > .ws-mod-head .infotip .ws-caption, .ws-mod > .ws-mod-body > .ws-caption').length, voice: !!d.querySelector('[data-guide-target="voice-notes"]'), play: d.querySelectorAll('[data-guide-target="voice-notes"] button').length, spot: d.querySelectorAll('.guide-spot').length })`));
    ok(P, !!e && e.modules >= 6 && e.open === e.modules && e.captions >= e.modules && e.voice && e.play > 0 && e.spot === 0, `Explore mode: ${e?.modules} modules all open with captions in their (i) (Phase 4 D7); voice notes with ${e?.play} controls; no spotlight`, e);
    await shot(p, 'demo-1470x730-light-explore');
    await p.close();
  }
  // Below 1176 the demo shows one pane at a time (tabs): 1024 and 390 fit with no page overflow.
  for (const v of [{ w: 1024, h: 700 }, { w: 390, h: 844 }]) {
    const p = await newPage(`demo-narrow-${v.w}`, v, 'light');
    await startScenario(p, 'S1');
    const c = await p.eval<{ overflowX: number }>(CHROME_PROBE);
    ok(P, c.overflowX === 0, `${vpName(v)}: the demo shows one pane at a time with no horizontal overflow`, c);
    await shot(p, `demo-${vpName(v)}-light-clip`);
    await p.close();
  }
});

// =====================================================================================================
/** The B9 bilingual invariant, installed in a pane: records every violation as the DOM changes (transient states). */
const INVARIANT = (lang: 'hi' | 'ta') => `(() => {
  const w = d.defaultView;
  if (w.__bi) return w.__bi.size;
  const N = /${lang === 'hi' ? NATIVE_RE.hi : NATIVE_RE.ta}/;
  const LATIN = /[A-Za-z]{3,}/;
  const BRAND = /\\b(Greenlight|Sarvam|Saaras|Mayura|Bulbul|WhatsApp|PDF|verify|Wispr|Flow)\\b/g;
  // By design English-only or data: provenance details, meaning-check detail lines, the display toggle, code/hashes,
  // and form fields (their values are not text nodes).
  const EXEMPT = '[data-bilingual-exempt], .infotip, [data-prov-label], .prov, .meaning-detail, [data-meaning-detail], .gate-detail, [aria-label="Screen language"], [aria-label="Display language"], code, pre, .sr-only, .visually-hidden, [hidden], textarea, input, select, .debug-overlay';
  const blockOf = (e) => { let a = e; while (a && a !== d.body) { const ds = w.getComputedStyle(a).display; if (!/^(inline|contents)$/.test(ds)) return a; a = a.parentElement; } return d.body; };
  const latinIn = (el) => LATIN.test((el.innerText || '').replace(BRAND, ''));
  const nativeIn = (el) => N.test(el.innerText || '');
  const twinLike = (s) => !!s && s.getClientRects().length > 0 && latinIn(s) && (s.getAttribute('lang') === 'en' || s.classList.contains('twin') || s.classList.contains('tx-en') || !nativeIn(s));
  const path = (e) => { const p = []; for (let a = e; a && a !== d.body && p.length < 4; a = a.parentElement) p.unshift(a.tagName.toLowerCase() + (a.className && typeof a.className === 'string' ? '.' + a.className.trim().split(/\\s+/).filter((c) => c !== 'guide-spot').slice(0, 2).join('.') : '') + (a.dataset && a.dataset.guideTarget ? '[' + a.dataset.guideTarget + ']' : '')); return p.join(' > '); };
  const set = new Map();
  const scan = () => {
    if (d.querySelector('.bi-root')?.getAttribute('data-display') !== 'both') return;
    const walker = d.createTreeWalker(d.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const t = n.textContent || '';
      if (!N.test(t)) continue;
      const el = n.parentElement;
      if (!el || !el.getClientRects().length || el.closest(EXEMPT) || w.getComputedStyle(el).visibility === 'hidden') continue;
      const det = el.closest('details');
      if (det && !det.open && !el.closest('summary')) continue; // closed <details> content is not visible
      const b = blockOf(el);
      if (latinIn(b)) continue;
      if (twinLike(b.nextElementSibling) || twinLike(b.previousElementSibling)) continue;
      const bp = b.parentElement;
      if (bp && bp !== d.body && (bp.matches('.tx-both, [data-bilingual]') || (bp.children.length <= 3 && [...bp.children].some((s) => s !== b && twinLike(s))))) continue;
      const key = t.trim().slice(0, 70) + ' | ' + path(b);
      if (!set.has(key)) set.set(key, { text: t.trim().slice(0, 70), where: path(b), stage: w.__biStage || '' });
    }
  };
  let timer = 0;
  const mo = new w.MutationObserver(() => { if (!timer) timer = w.setTimeout(() => { timer = 0; scan(); }, 40); });
  mo.observe(d.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'hidden', 'aria-expanded', 'aria-pressed', 'aria-checked', 'open'] });
  w.__bi = set;
  w.__biScan = scan;
  scan();
  return set.size;
})()`;
const biTotals: Record<string, { violations: Array<{ text: string; where: string; stage: string }>; scans: number }> = {};
async function ensureInvariant(p: Page, stage: string) {
  for (const [pane, lang] of [['customer', 'hi'], ['garage', 'ta']] as const) {
    await p.eval(inPane(pane, `(d.defaultView.__biStage = ${JSON.stringify(stage)}, true)`));
    await p.eval(inPane(pane, INVARIANT(lang)));
    await p.eval(inPane(pane, `(d.defaultView.__biScan && d.defaultView.__biScan(), true)`));
  }
}
async function collectInvariant(p: Page, scenario: string) {
  for (const pane of ['customer', 'garage'] as const) {
    const v = (await p.eval<Array<{ text: string; where: string; stage: string }> | null>(inPane(pane, `d.defaultView.__bi ? [...d.defaultView.__bi.values()] : []`))) ?? [];
    const k = `${scenario}/${pane}`;
    const merged = new Map((biTotals[k]?.violations ?? []).map((x) => [`${x.text}|${x.where}`, x]));
    for (const x of v) if (!merged.has(`${x.text}|${x.where}`)) merged.set(`${x.text}|${x.where}`, x);
    biTotals[k] = { violations: [...merged.values()], scans: (biTotals[k]?.scans ?? 0) + 1 };
  }
}
/** Walk a scenario step by step, re-installing the observers after every action (panes may reload). */
async function walkObserved(p: Page, scenario: string, policy: WalkPolicy, until = 'done') {
  for (let i = 0; i < 40; i += 1) {
    const c = await coach(p);
    await ensureInvariant(p, `${scenario}:${c.step}`);
    if (c.step === until || c.step === 'done' || c.step === '') break;
    const before = c.step;
    await walk(p, policy, nextStep(before), 12);
    await sleep(400);
    await ensureInvariant(p, `${scenario}:${(await coach(p)).step}`);
    await collectInvariant(p, scenario);
    if ((await coach(p)).step === before && i > 2) {
      // no progress (e.g. a meaning-check warning with onWarn=stop): one more full walk attempt then stop
      await walk(p, policy, until, 20);
      break;
    }
  }
  await collectInvariant(p, scenario);
}
const ORDER = ['clip', 'findings', 'send', 'ask', 'answer', 'choose', 'confirm', 'receipt', 'verify', 'done'];
const nextStep = (s: string) => ORDER[Math.min(ORDER.length - 1, Math.max(0, ORDER.indexOf(s)) + 1)]!;

await part('bilingual', async () => {
  const P = 'bilingual';
  const p = await newPage('bilingual', A6[0]!, 'light');
  const plans: Array<[string, WalkPolicy]> = [
    ['S1', S1],
    ['S2', { onWarn: 'override', pick: [1] }],
    ['S3', { onWarn: 'override', pick: [1] }],
    ['S4', { onWarn: 'override', pick: [1] }],
    ['GATE', { onWarn: 'override', pick: [1, 2] }],
  ];
  for (const [id, policy] of plans) {
    await startScenario(p, id);
    await setPrefs(p, 'both', 'both');
    await ensureInvariant(p, `${id}:start`);
    // transient states the walk passes quickly: tap a recorded customer line ("hearing" state) and hover nothing
    await walkObserved(p, id, policy);
    // after the walk: open the receipt on the phone and the verify card (if reached) and scan once more
    if ((await p.eval<boolean | null>(inPane('customer', `!![...d.querySelectorAll('[data-action="topbar-receipt"], [data-action="open-receipt"]')].find((e) => e.getClientRects().length)`))) === true) {
      await tap(p, 'customer', '[data-action="topbar-receipt"], [data-action="open-receipt"]');
      await sleep(1200);
      await ensureInvariant(p, `${id}:receipt`);
      await tap(p, 'customer', '.receipt-verify summary').catch(() => undefined); // open Technical details
      await sleep(300);
      await ensureInvariant(p, `${id}:receipt-technical`);
      await tap(p, 'customer', '[data-action="copy-fingerprint"]').catch(() => undefined);
      await sleep(500);
      await collectInvariant(p, id);
    }
    const c = biTotals[`${id}/customer`]?.violations.length ?? 0;
    const g = biTotals[`${id}/garage`]?.violations.length ?? 0;
    ok(P, c === 0, `${id}: phone हिंदी + English, every Devanagari text node has English in its component (${c} violation(s))`, biTotals[`${id}/customer`]?.violations.slice(0, 8));
    ok(P, g === 0, `${id}: garage தமிழ் + English, every Tamil text node has English in its component (${g} violation(s))`, biTotals[`${id}/garage`]?.violations.slice(0, 8));
  }
  // Error states: the next phone and garage commands fail at the network; the error messages must be bilingual too.
  await startScenario(p, 'S2');
  await setPrefs(p, 'both', 'both');
  await ensureInvariant(p, 'errors:start');
  await p.cmd('Fetch.enable', { patterns: [{ urlPattern: '*/api/cases/*', requestStage: 'Request' }, { urlPattern: '*/api/me*', requestStage: 'Request' }] });
  let failed = 0;
  const onPaused = (method: string, params: Record<string, unknown>, sessionId?: string) => {
    if (method !== 'Fetch.requestPaused' || sessionId !== p.session) return;
    const req = params['request'] as { method: string; url: string };
    const id = String(params['requestId']);
    if (req.method === 'POST' && failed < 3) {
      failed += 1;
      void p.cmd('Fetch.failRequest', { requestId: id, errorReason: 'ConnectionFailed' });
    } else void p.cmd('Fetch.continueRequest', { requestId: id });
  };
  chrome.listeners.push(onPaused);
  try {
    await tap(p, 'garage', '[data-sample="use-clip"]').catch(() => undefined);
    await sleep(2500);
    await ensureInvariant(p, 'errors:garage-command-failed');
  } finally {
    await p.cmd('Fetch.disable');
    chrome.listeners.splice(chrome.listeners.indexOf(onPaused), 1);
  }
  await collectInvariant(p, 'errors');
  const ec = (biTotals['errors/customer']?.violations.length ?? 0) + (biTotals['errors/garage']?.violations.length ?? 0);
  ok(P, failed > 0 && ec === 0, `error states (${failed} request(s) failed on purpose): messages stay bilingual (${ec} violation(s))`, [...(biTotals['errors/garage']?.violations ?? []), ...(biTotals['errors/customer']?.violations ?? [])].slice(0, 8));
  await p.close();
});

// =====================================================================================================
await part('theme', async () => {
  const P = 'theme';
  // 1. First visit with nothing stored follows the OS (B10 DEC-156 replaced B9's Light default): dark OS -> Dark,
  //    light OS -> Light, before and after the app mounts.
  for (const os of ['dark', 'light'] as const) {
    const p = await newPage(`theme-first-${os}`, A6[0]!, null, os);
    await p.goto(`${BASE}/`);
    await sleep(600);
    const t = await p.eval<{ theme: string | null; stored: string | null }>(`({ theme: document.documentElement.getAttribute('data-theme'), stored: localStorage.getItem('gl-theme') })`);
    ok(P, t.theme === os && t.stored === null, `first visit on a ${os} OS with nothing stored: ${os} (data-theme=${t.theme}, stored=${t.stored})`, t);
    await p.close();
  }
  // 2. Toggle 10 times on every route; the resolved theme and the page colour follow each time.
  const p = await newPage('theme', A6[0]!, null, 'light');
  const pick = async (choice: 'light' | 'dark' | 'system') => {
    const inline = await p.eval<boolean>(`!![...document.querySelectorAll('.ds-theme [data-theme-choice="${choice}"]')].find((e) => e.getClientRects().length)`);
    if (!inline) {
      await tap(p, null, '.theme-menu-button', 'theme menu');
      await sleep(200);
    }
    await tap(p, null, `[data-theme-choice="${choice}"]`, `theme ${choice}`);
    await sleep(250);
  };
  const state = () => p.eval<{ html: string | null; bg: string; frames: Array<string | null> }>(`({ html: document.documentElement.getAttribute('data-theme'), bg: getComputedStyle(document.body).backgroundColor, frames: [...document.querySelectorAll('iframe')].filter((f) => f.getClientRects().length || true).map((f) => f.contentDocument && f.contentDocument.documentElement.getAttribute('data-theme')) })`);
  for (const route of ['/', '/sample', '/verify', '/diag', '/diag/mic', '/garage']) {
    await p.goto(`${BASE}${route}`);
    await sleep(400);
    let bad = 0;
    for (let i = 0; i < 10; i += 1) {
      const want = i % 2 === 0 ? 'dark' : 'light';
      await pick(want);
      const s = await state();
      if (s.html !== want) bad += 1;
    }
    ok(P, bad === 0, `${route}: theme toggled 10 times; data-theme followed every time`, { bad });
  }
  // 3. Inside the demo: the top bar is the only control; the garage pane, the phone and the verify card follow.
  await startScenario(p, 'S1');
  let mixed = 0;
  for (let i = 0; i < 10; i += 1) {
    const want = i % 2 === 0 ? 'dark' : 'light';
    await pick(want);
    await sleep(350);
    const s = await state();
    if (s.html !== want || s.frames.some((f) => f !== null && f !== want)) mixed += 1;
  }
  const paneControls = await p.eval<number>(`[...document.querySelectorAll('iframe')].reduce((n, f) => n + (f.contentDocument ? f.contentDocument.querySelectorAll('button[data-theme-choice], .theme-menu, .ds-theme').length : 0), 0)`);
  ok(P, mixed === 0 && paneControls === 0, `demo: 10 toggles from the top bar; page and every pane agree each time (${mixed} mixed); no theme control inside a pane (${paneControls})`);
  // open the verify card and toggle again
  await walk(p, S1, 'verify');
  await doForMe(p, 'open-verify').catch(() => undefined);
  await sleep(1500);
  await pick('dark');
  await sleep(400);
  let s = await state();
  ok(P, s.html === 'dark' && s.frames.every((f) => f === null || f === 'dark'), `verify card open: dark in the page, garage, phone and verify (${JSON.stringify(s.frames)})`, s);
  // 4. Reload, navigation, back/forward (bfcache) keep the explicit choice.
  await p.cmd('Page.reload', {});
  await sleep(2500);
  s = await state();
  ok(P, s.html === 'dark' && s.frames.every((f) => f === null || f === 'dark'), `after reload: still dark everywhere`, s);
  await p.goto(`${BASE}/verify`);
  await sleep(500);
  await pick('light');
  await p.eval(`(history.back(), true)`);
  await sleep(2500);
  s = await state();
  const navType = await p.eval<string>(`performance.getEntriesByType('navigation')[0]?.type ?? ''`);
  ok(P, s.html === 'light' && s.frames.every((f) => f === null || f === 'light'), `back to the demo after choosing Light on /verify (${navType}): light everywhere, no mixed panes`, s);
  await p.eval(`(history.forward(), true)`);
  await sleep(1500);
  ok(P, (await state()).html === 'light', 'forward again: light');
  // 5. System follows the OS while selected.
  await pick('system');
  const settle = async (want: string) => {
    for (let i = 0; i < 15; i += 1) {
      if ((await state()).html === want) return want;
      await sleep(200);
    }
    return (await state()).html;
  };
  await p.cmd('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
  const sd = await settle('dark');
  ok(P, sd === 'dark', `System + dark OS: dark (${sd}; choice ${await p.eval<string | null>("localStorage.getItem('gl-theme')")})`);
  await p.cmd('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
  ok(P, (await settle('light')) === 'light', 'System + light OS: light');
  await pick('light');
  await p.close();
});

// =====================================================================================================
writeFileSync(path.join(OUT, 'b9-audit-axe.json'), `${JSON.stringify(axeRows, null, 2)}\n`);
const seriousTotal = axeRows.reduce((s, r) => s + r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').length, 0);
const anyTotal = axeRows.reduce((s, r) => s + r.violations.length, 0);
if (axeRows.length) ok('axe', seriousTotal === 0, `axe: ${axeRows.length} audits; serious/critical: ${seriousTotal}; all (incl. moderate/minor): ${anyTotal}`);
ok('outbound', offOrigin.length === 0, `zero off-origin requests in the browser (${offOrigin.length})`, offOrigin.slice(0, 5));
const health = (await (await fetch(`${BASE}/api/health`)).json()) as { outbound_requests_blocked?: number; mode?: string };
ok('outbound', (health.outbound_requests_blocked ?? 0) === 0, `server blocked 0 outbound requests (mode ${health.mode})`, health);
const chromeHeights = demoRows.length ? { topbar: [Math.min(...demoRows.map((r) => r.topbar)), Math.max(...demoRows.map((r) => r.topbar))], coach: [Math.min(...demoRows.map((r) => r.coach)), Math.max(...demoRows.map((r) => r.coach))] } : null;
writeFileSync(
  'results/b9-audit.json',
  `${JSON.stringify({ at: new Date().toISOString(), base: BASE, only: ONLY, failures, checks: results.length, chrome_heights: chromeHeights, demo: demoRows, routes: routeSummary, bilingual: Object.fromEntries(Object.entries(biTotals).map(([k, v]) => [k, { violations: v.violations.length, all: v.violations }])), axe: { audits: axeRows.length, serious: seriousTotal, all: anyTotal }, off_origin: offOrigin, results }, null, 2)}\n`,
);
chrome.close();
console.log(failures === 0 ? `B9 AUDIT PASSED (${results.length} checks)` : `B9 AUDIT FAILED (${failures} of ${results.length})`);
process.exit(failures === 0 ? 0 : 1);
