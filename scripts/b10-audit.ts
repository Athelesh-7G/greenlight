// B10 (Phase 12): checks for the B10 behaviour, against a RUNNING keyless app (guided demo), real clicks only.
//   scale      workspace density: parity with the previous build at 1838x912 (--old <base>), the A6 viewports at
//              steps 1, 4, 6, 7, 9 in light and dark, rendered floors (English >= 12, Tamil/Hindi >= 13.5, targets >= 36
//              garage / >= 40 phone), no page scroll, no overflow
//   voicenotes title, duration and buttons of every voice-note card never overlap (several widths)
//   english    both panes start in English with the one-line hint; a change is remembered
//   highlight  S1-S4 walked with real clicks in two-pane and single-pane layouts; after every action the spotlit
//              control is the step's control, usable and in view, and it advances; play/pause, play/end, Send while
//              playing, never played; an out-of-order click
//   verify     every Verify entry point (phone receipt, fingerprint link, Verify tab, new tab) in Guided and Explore,
//              two-pane and single-pane: VALID, then INVALID after tamper; no console or blocked-frame errors
//   price      after the mechanic's price change the phone moves to the re-confirm screen by itself (two-pane and
//              single-pane) and the garage says it is waiting
//   theme      light OS, dark OS, explicit Light/Dark win; panes agree
//   home       no text of the evidence band, problem band or steps intersects the hero visual at 7 viewports x 2
//              themes; "View the code on GitHub" under the CTAs (left edges aligned, new tab, noopener noreferrer);
//              no "Live demo" link without GL_LIVE_DEMO_URL
// Writes results/b10-audit.json and docs/screens/b10-*.png.
// Usage: node scripts/b10-audit.ts [base] [--old <b9-base>] [--only scale,voicenotes,english,highlight,verify,price,theme,home]
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Chrome, sleep, type Page } from './lib/cdp.ts';
import { act, coach, doForMe, inPane, tap, walk, type Pane, type WalkPolicy } from './lib/walk.ts';

const BASE = (process.argv.find((a, i) => a.startsWith('http') && process.argv[i - 1] !== '--old') ?? 'http://127.0.0.1:3100').replace(/\/$/, '');
const oldIdx = process.argv.indexOf('--old');
const OLD = oldIdx >= 0 ? process.argv[oldIdx + 1]!.replace(/\/$/, '') : null;
const onlyIdx = process.argv.indexOf('--only');
const ONLY = (onlyIdx >= 0 ? (process.argv[onlyIdx + 1] ?? '') : '').split(',').filter(Boolean);
const run = (p: string) => ONLY.length === 0 || ONLY.includes(p);
const OUT = 'docs/screens';
const ORIGIN = new URL(BASE).origin;
mkdirSync(OUT, { recursive: true });
mkdirSync('results', { recursive: true });

const results: Array<{ part: string; check: string; pass: boolean; detail?: unknown }> = [];
let failures = 0;
function ok(part: string, cond: unknown, check: string, detail?: unknown) {
  results.push({ part, check, pass: !!cond, ...(detail !== undefined ? { detail } : {}) });
  console.log(`${cond ? 'ok  ' : 'FAIL'} [${part}] ${check}${detail !== undefined && !cond ? ` -> ${JSON.stringify(detail).slice(0, 600)}` : ''}`);
  if (!cond) failures += 1;
}
let chromePort = 9440;
const offOrigin: string[] = [];
const consoleErrors: string[] = [];
async function freshChrome(): Promise<Chrome> {
  const c = new Chrome(chromePort);
  chromePort += 1;
  await c.connect();
  c.listeners.push((method, params) => {
    if (method === 'Network.requestWillBeSent') {
      const url = String((params['request'] as { url?: string } | undefined)?.url ?? '');
      if (!/^(data|blob|about|chrome-extension):/.test(url) && !url.startsWith(ORIGIN) && !(OLD && url.startsWith(new URL(OLD).origin))) offOrigin.push(url);
    }
    if (method === 'Runtime.exceptionThrown') consoleErrors.push(String((params['exceptionDetails'] as { text?: string } | undefined)?.text ?? 'exception'));
    if (method === 'Log.entryAdded') {
      const e = params['entry'] as { level?: string; text?: string; url?: string } | undefined;
      if (e?.level === 'error' && !/favicon|\/api\/(cases|me)\/[^ ]*(401|404)/.test(e.text ?? '')) consoleErrors.push(`${e.text ?? ''} ${e.url ?? ''}`.slice(0, 200));
    }
  });
  return c;
}
let chrome = await freshChrome();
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
type Theme = 'light' | 'dark';
interface Vp { w: number; h: number }
const vpName = (v: Vp) => `${v.w}x${v.h}`;
async function newPage(name: string, v: Vp, opts: { theme?: Theme | 'system' | null; os?: Theme; display?: { garage: 'both' | 'native' | 'en'; phone: 'both' | 'native' | 'en' } | null } = {}): Promise<Page> {
  const p = await chrome.page(name);
  const set: string[] = [];
  if (opts.theme) set.push(`localStorage.setItem('gl-theme', '${opts.theme}');`);
  if (opts.display) set.push(`localStorage.setItem('gl_display_mechanic', '${opts.display.garage}'); localStorage.setItem('gl_display_customer', '${opts.display.phone}');`);
  if (set.length) await p.cmd('Page.addScriptToEvaluateOnNewDocument', { source: `try { if (!sessionStorage.getItem('b10-set')) { ${set.join(' ')} sessionStorage.setItem('b10-set', '1'); } } catch (e) {}` });
  await p.cmd('Network.enable');
  await p.cmd('Log.enable');
  await p.cmd('Runtime.enable');
  await p.size(v.w, v.h);
  await p.cmd('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: opts.os ?? 'light' }] });
  return p;
}
async function start(p: Page, base: string, id: string): Promise<string> {
  await p.goto(`${base}/sample`);
  await p.waitFor(`!!document.querySelector('[data-scenario="${id}"] [data-action="start-sample"]')`);
  await tap(p, null, `[data-scenario="${id}"] [data-action="start-sample"]`);
  await p.waitFor(`location.pathname.startsWith('/sample/run/')`);
  await p.waitFor(`(() => { const f = document.querySelector('iframe[title^="Selvam"]'); const d = f && f.contentDocument; return !!(d && d.querySelector('[data-composer="findings"]')); })()`, 20000);
  await sleep(1500);
  return p.eval<string>(`location.pathname.split('/').pop()`);
}
const shot = async (p: Page, name: string) => writeFileSync(path.join(OUT, `b10-${name}.png`), await p.screenshot());
const S1: WalkPolicy = { onWarn: 'override', pick: [1, 2], priceEdit: { key: 'brake_pad_set', rupees: 480 } };
const POLICY: Record<string, WalkPolicy> = { S1, S2: { onWarn: 'override', pick: [1] }, S3: { onWarn: 'override', pick: [1] }, S4: { onWarn: 'override', pick: [1] } };

// ---------------------------------------------------------------- probes
/** Rendered sizes (CSS px x the document's effective zoom) of text and controls in one document. */
const FLOORS = (min: { en: number; native: number; target: number }) => `(() => {
  const w = d.defaultView;
  const z = (w.devicePixelRatio / (w.top.devicePixelRatio || 1)) * (w === w.top ? (parseFloat(getComputedStyle(d.documentElement).zoom) || 1) : 1);
  const vis = (e) => { if (!e.getClientRects().length || e.closest('.sr-only, .visually-hidden, [hidden]') || w.getComputedStyle(e).visibility === 'hidden') return false; const det = e.closest('details'); if (det && !det.open && !e.closest('summary')) return false; const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1; };
  const NATIVE = /[\\u0900-\\u097F\\u0B80-\\u0BFF]/;
  const small = [];
  let texts = 0;
  for (const e of d.body.querySelectorAll('*')) {
    if (!vis(e)) continue;
    const own = [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim();
    if (!own) continue;
    texts += 1;
    const fs = parseFloat(w.getComputedStyle(e).fontSize) * z;
    const need = NATIVE.test(own) ? ${min.native} : /[A-Za-z]{2,}/.test(own) ? ${min.en} : 0;
    if (need && fs < need - 0.05) small.push({ t: own.slice(0, 30), px: Math.round(fs * 10) / 10, need });
  }
  const tiny = [];
  const controls = [...d.querySelectorAll('button, a.button, [role=tab], [role=radio], summary, select, input:not([type=hidden]):not([type=checkbox]):not([type=radio]), label.check')];
  for (const e of controls) {
    if (!vis(e) || e.closest('.infotip-body')) continue;
    if (e.tagName === 'A' && !e.classList.contains('button') && e.closest('p, li') && !e.closest('nav')) continue;
    const r = e.getBoundingClientRect();
    // in the top document getBoundingClientRect already returns zoomed (rendered) pixels; inside a frame it returns
    // the frame's CSS pixels, so only there the frame's zoom applies
    const rz = w === w.top ? 1 : z;
    const h = r.height * rz, wd = r.width * rz;
    if (h < ${min.target} - 0.5 || wd < Math.min(${min.target}, 24) - 0.5) tiny.push({ t: (e.innerText || e.getAttribute('aria-label') || e.tagName).trim().replace(/\\s+/g, ' ').slice(0, 30), h: Math.round(h), w: Math.round(wd) });
  }
  return { zoom: Math.round(z * 100) / 100, texts, small: small.slice(0, 6), smallCount: small.length, tiny: tiny.slice(0, 6), tinyCount: tiny.length };
})()`;
const top = (body: string) => `(() => { const d = document; return (${body}); })()`;
interface Floors { zoom: number; texts: number; small: unknown[]; smallCount: number; tiny: unknown[]; tinyCount: number }
const PAGE_FIT = `(() => { const se = document.scrollingElement; return { pageScroll: Math.max(0, se.scrollHeight - se.clientHeight), overflowX: Math.max(0, se.scrollWidth - se.clientWidth), zoom: getComputedStyle(document.documentElement).zoom }; })()`;
/** Every spotlit control, the frame it is in, and whether it is usable and fully in view. */
const SPOT = `(() => {
  const out = [];
  for (const sel of ['iframe[title^="Selvam"]', 'iframe[title^="Deepak"]', 'iframe[title^="Verify"]']) {
    const f = document.querySelector(sel); const d = f && f.contentDocument; if (!d) continue;
    for (const el of d.querySelectorAll('.guide-spot')) {
      const fr = f.getBoundingClientRect(); const r = el.getBoundingClientRect();
      const ctl = el.matches('button, input, a') ? [el] : [...el.querySelectorAll('button, input, a')];
      // in view: inside its own scroll area (a workspace column) and the pane: the top edge is visible and at least
      // min(height, 60) px of it shows (a target taller than the screen cannot be fully inside it)
      let vt = 0, vb = f.clientHeight;
      for (let a = el.parentElement; a; a = a.parentElement) { const oy = getComputedStyle(a).overflowY; if ((oy === 'auto' || oy === 'scroll') && a.clientHeight > 0 && a !== d.scrollingElement) { const q = a.getBoundingClientRect(); vt = Math.max(vt, q.top); vb = Math.min(vb, q.bottom); break; } }
      const shown = Math.min(r.bottom, vb) - Math.max(r.top, vt);
      out.push({ pane: sel.slice(13, 19), target: el.getAttribute('data-guide-target'), text: (el.innerText || '').trim().slice(0, 40), inView: r.height > 0 && r.top >= vt - 2 && r.top < vb - 20 && shown >= Math.min(r.height, 60) - 2 && fr.width > 0 && fr.top >= -2 && fr.bottom <= innerHeight + 2, enabled: ctl.length === 0 || ctl.some((c) => !c.disabled) });
    }
  }
  return out;
})()`;
interface Spot { pane: string; target: string; text: string; inView: boolean; enabled: boolean }
const ALLOWED: Record<string, RegExp> = {
  clip: /^(play-clip|use-clip|record-findings|transcript-findings|use-transcript|tab-findings)$/,
  findings: /^(finding|tab-findings)$/,
  send: /^(send|tab-findings)$/,
  ask: /^(send-question|heard|customer-items|back-to-items|sample-line-question|ask-mic)$/,
  answer: /^(answer-preview|override|send-answer|transcript-answer|check-translation|question-open|use-answer-clip|use-answer-text|go-questions|tab-conversation)$/,
  choose: /^(set-budget|heard|review-these|budget-input|sample-line-budget|save-budget|choose-items|sample-line-selection|running-total|review|selection-snapshot|budget|choose|budget-options)$/,
  confirm: /^(apply-change|price-input|edit-item-.+|confirm|selection-snapshot|choose|review|choose-items|tab-findings)$/,
  // B11: the optional price change (Edit, price field, Save) and the re-confirm path (Review, Choose, Confirm) are sub-steps here
  receipt: /^(open-receipt|receipt|edit-item-.+|price-input|apply-change|review|choose-items|choose|confirm)$/,
  verify: /^(verdict|tamper)$/,
};
async function spotNow(p: Page, ms = 4000): Promise<{ step: string; spots: Spot[] }> {
  const t0 = Date.now();
  let c = await coach(p);
  let s = await p.eval<Spot[]>(SPOT);
  while (Date.now() - t0 < ms && (s.length !== 1 || !s[0]!.inView)) {
    await sleep(250);
    c = await coach(p);
    s = await p.eval<Spot[]>(SPOT);
  }
  return { step: c.step, spots: s };
}

// =====================================================================================================
const A6: Vp[] = [{ w: 1470, h: 730 }, { w: 1366, h: 650 }, { w: 1512, h: 790 }, { w: 1440, h: 700 }, { w: 1280, h: 600 }, { w: 1920, h: 950 }];
const scaleRows: unknown[] = [];
await part('scale', async () => {
  const P = 'scale';
  // Parity: the previous build at 1838x912 (what 80% browser zoom gives at 1470x730) vs this build at 1470x730.
  const structure = `(() => { const se = document.scrollingElement; const g = document.querySelector('iframe[title^="Selvam"]'); const ph = document.querySelector('iframe[title^="Deepak"]'); const d = g.contentDocument; const cols = [...d.querySelectorAll('.ws-col')].filter((x) => x.getClientRects().length && !x.hidden); const fh = g.contentWindow.innerHeight; return { pageScroll: se.scrollHeight - se.clientHeight, cols: cols.length, ratio: Math.round(g.getBoundingClientRect().width / ph.getBoundingClientRect().width * 10) / 10, layoutW: g.contentWindow.innerWidth, mods: [...d.querySelectorAll('.ws-mod')].map((m) => { const r = m.getBoundingClientRect(); const col = m.closest('.ws-col'); return m.dataset.module + '@' + (col ? cols.indexOf(col) : '-') + (r.top < fh && r.bottom > 0 ? '+' : ''); }) }; })()`;
  if (OLD) {
    const po = await newPage('scale-old', { w: 1838, h: 912 }, { theme: 'light', display: { garage: 'both', phone: 'both' } });
    await start(po, OLD, 'S1');
    const o = await po.eval<{ pageScroll: number; cols: number; ratio: number; layoutW: number; mods: string[] }>(structure);
    await shot(po, 'scale-old-1838x912');
    await po.close();
    const pn = await newPage('scale-new', { w: 1470, h: 730 }, { theme: 'light', display: { garage: 'both', phone: 'both' } });
    await start(pn, BASE, 'S1');
    const n = await pn.eval<typeof o>(structure);
    await shot(pn, 'scale-new-1470x730');
    await pn.close();
    ok(P, o.cols === n.cols && o.ratio === n.ratio && o.mods.join() === n.mods.join() && n.pageScroll === 0 && Math.abs(o.layoutW - n.layoutW) <= 8, `parity: previous build at 1838x912 vs this build at 1470x730: ${n.cols} columns, pane ratio ${n.ratio}, garage layout width ${o.layoutW} vs ${n.layoutW}, modules ${n.mods.join(' ')}`, { old: o, now: n });
  } else ok(P, true, 'parity skipped (no --old base given)');
  // Viewports x themes x display combinations at steps 1, 4, 6, 7, 9 (a walk per theme at 1470, resizes at each step)
  for (const theme of ['light', 'dark'] as const) {
    for (const disp of [{ garage: 'both', phone: 'both' }, { garage: 'en', phone: 'en' }] as const) {
      if (theme === 'dark' && disp.garage === 'en') continue;
      const p = await newPage(`scale-${theme}-${disp.garage}`, A6[0]!, { theme, display: { ...disp } });
      await start(p, BASE, 'S1');
      for (const step of ['clip', 'ask', 'choose', 'confirm', 'verify']) {
        if ((await coach(p)).step !== step) await walk(p, S1, step);
        if (step === 'verify') await doForMe(p, 'open-verify').catch(() => undefined);
        await sleep(1500);
        for (const v of disp.garage === 'both' && theme === 'light' ? A6 : [A6[0]!, A6[1]!]) {
          await p.size(v.w, v.h);
          await sleep(700);
          const fit = await p.eval<{ pageScroll: number; overflowX: number; zoom: string }>(PAGE_FIT);
          const fg = (await p.eval<Floors | null>(inPane('garage', FLOORS({ en: 12, native: 13.5, target: 36 })))) as Floors | null;
          const fc = (await p.eval<Floors | null>(inPane('customer', FLOORS({ en: 12, native: 13.5, target: 40 })))) as Floors | null;
          const ft = await p.eval<Floors>(top(FLOORS({ en: 12, native: 13.5, target: 36 })));
          const row = { theme, display: `${disp.garage}/${disp.phone}`, step, vp: vpName(v), ...fit, garage: fg, phone: fc, page: ft };
          scaleRows.push(row);
          const good = fit.pageScroll <= 1 && fit.overflowX <= 1 && fit.zoom === '0.8' && (fg?.smallCount ?? 0) === 0 && (fg?.tinyCount ?? 0) === 0 && (fc?.smallCount ?? 0) === 0 && (fc?.tinyCount ?? 0) === 0 && ft.smallCount === 0 && ft.tinyCount === 0;
          ok(P, good, `${step} @ ${vpName(v)} ${theme} ${disp.garage}/${disp.phone}: zoom ${fit.zoom}, page scroll ${fit.pageScroll}, overflow ${fit.overflowX}; rendered text/targets above the floors (garage ${fg?.zoom}, phone ${fc?.zoom})`, good ? undefined : row);
          if (v.w === 1470 || (v.w === 1366 && step === 'clip')) await shot(p, `scale-${vpName(v)}-${theme}-${disp.garage}-${step}`);
        }
        await p.size(A6[0]!.w, A6[0]!.h);
        await sleep(700);
      }
      await p.close();
    }
  }
  // Standalone garage on desktop is scaled too; the customer page and home are not.
  const pg = await newPage('scale-garage', { w: 1470, h: 730 }, { theme: 'light' });
  await pg.goto(`${BASE}/garage`);
  await sleep(800);
  const zg = await pg.eval<string>(`getComputedStyle(document.documentElement).zoom`);
  await pg.goto(`${BASE}/`);
  await sleep(500);
  const zh = await pg.eval<string>(`getComputedStyle(document.documentElement).zoom`);
  await pg.size(900, 800);
  await start(pg, BASE, 'S1');
  const zs = await pg.eval<string>(`getComputedStyle(document.documentElement).zoom`);
  ok(P, zg === '0.8' && zh === '1' && zs === '1', `scaled only where intended: /garage at 1470 = ${zg}, home = ${zh}, single-pane demo at 900 = ${zs}`);
  await pg.close();
});

// =====================================================================================================
await part('voicenotes', async () => {
  const P = 'voicenotes';
  for (const v of [{ w: 1470, h: 730 }, { w: 1280, h: 600 }, { w: 1024, h: 760 }, { w: 900, h: 800 }, { w: 390, h: 844 }]) {
    const p = await newPage(`vn-${v.w}`, v, { theme: 'light', display: { garage: 'both', phone: 'both' } });
    await start(p, BASE, 'S1');
    if (v.w < 1024) await tap(p, null, '.gd-tabs button[role="tab"]:nth-child(1)').catch(() => undefined);
    // narrow workspaces show modules in tabs: Voice notes lives with the conversation
    if (!(await p.eval<boolean | null>(inPane('garage', `!![...d.querySelectorAll('[data-guide-target="voice-notes"]')].find((e) => e.getClientRects().length)`)))) await tap(p, 'garage', '[data-guide-target="tab-conversation"]').catch(() => undefined);
    await sleep(400);
    await p.eval(inPane('garage', `(d.querySelector('[data-guide-target="voice-notes"]')?.scrollIntoView({ block: 'center' }), true)`));
    await sleep(500);
    const r = await p.eval<{ cards: number; overlaps: string[]; narrowTitle: number } | null>(inPane('garage', `(() => {
      const cards = [...d.querySelectorAll('[data-guide-target="voice-notes"] .vn')].filter((c) => c.getClientRects().length);
      const overlaps = []; let narrow = 9999;
      const hit = (a, b) => a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1;
      for (const c of cards) {
        const main = c.querySelector('.vn-main'); const acts = [...c.querySelectorAll('.vn-actions button, .vn-actions .button, .vn-actions summary')].filter((b) => b.getClientRects().length);
        const texts = [...main.querySelectorAll('*')].filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && e.getClientRects().length);
        narrow = Math.min(narrow, Math.round(main.getBoundingClientRect().width));
        for (const t of texts) for (const b of acts) if (hit(t.getBoundingClientRect(), b.getBoundingClientRect())) overlaps.push((t.textContent || '').trim().slice(0, 20) + ' x ' + (b.textContent || '').trim().slice(0, 20));
        for (let i = 0; i < acts.length; i++) for (let j = i + 1; j < acts.length; j++) if (hit(acts[i].getBoundingClientRect(), acts[j].getBoundingClientRect())) overlaps.push('buttons overlap: ' + (acts[i].textContent || '').trim().slice(0, 15));
      }
      return { cards: cards.length, overlaps: overlaps.slice(0, 6), narrowTitle: narrow };
    })()`));
    ok(P, !!r && r.cards > 0 && r.overlaps.length === 0 && r.narrowTitle >= 120, `${vpName(v)}: ${r?.cards} voice-note cards, no overlap, narrowest title block ${r?.narrowTitle} px`, r);
    if (v.w === 1470 || v.w === 390) await shot(p, `voicenotes-${vpName(v)}`);
    await p.close();
  }
});

// =====================================================================================================
await part('english', async () => {
  const P = 'english';
  const p = await newPage('english', { w: 1470, h: 730 }, { theme: 'light' });
  await start(p, BASE, 'S1');
  const g = await p.eval<{ display: string | null; hint: boolean; tamil: number } | null>(inPane('garage', `({ display: d.querySelector('.bi-root')?.getAttribute('data-display') ?? null, hint: !!d.querySelector('[data-display-hint]'), tamil: [...d.querySelectorAll('.ws-mod-head, .ws-caption, button, h1, h2, h3, label')].filter((e) => e.getClientRects().length && /[\\u0B80-\\u0BFF]/.test(e.innerText) && !e.closest('[aria-label="Display language"], [data-bilingual-exempt], .infotip')).length })`));
  const c = await p.eval<{ display: string | null; hint: boolean; hindi: number } | null>(inPane('customer', `({ display: d.querySelector('.bi-root')?.getAttribute('data-display') ?? null, hint: !!d.querySelector('[data-display-hint]'), hindi: [...d.querySelectorAll('button, h1, h2, h3, label, .hint, .status')].filter((e) => e.getClientRects().length && /[\\u0900-\\u097F]/.test(e.innerText) && !e.closest('[aria-label="Screen language"], [data-sample-line], .infotip')).length })`));
  ok(P, g?.display === 'en' && g.hint && g.tamil === 0, `garage starts in English with the hint; Tamil only in content (${JSON.stringify(g)})`, g);
  ok(P, c?.display === 'en' && c.hint && c.hindi === 0, `phone starts in English with the hint; Hindi only in Deepak's own lines (${JSON.stringify(c)})`, c);
  await shot(p, 'english-default-1470x730');
  await tap(p, 'garage', '[aria-label="Display language"] button[role="radio"]:nth-child(1)');
  await p.eval(`(location.reload(), true)`);
  await sleep(3000);
  const after = await p.eval<{ display: string | null; hint: boolean } | null>(inPane('garage', `({ display: d.querySelector('.bi-root')?.getAttribute('data-display') ?? null, hint: !!d.querySelector('[data-display-hint]') })`));
  ok(P, after?.display === 'both' && !after.hint, `the garage choice (தமிழ் + English) is remembered after a reload and the hint is gone (${JSON.stringify(after)})`);
  await p.close();
});

// =====================================================================================================
const walkRows: Array<{ scenario: string; layout: string; actions: number; checks: number; bad: number }> = [];
await part('highlight', async () => {
  const P = 'highlight';
  const argList = (flag: string) => (process.argv.indexOf(flag) >= 0 ? (process.argv[process.argv.indexOf(flag) + 1] ?? '').split(',') : null);
  const onlyLayouts = argList('--layouts');
  const onlyScenarios = argList('--scenarios');
  const layouts: Array<[string, Vp]> = ([['two-pane', { w: 1470, h: 730 }], ['single-pane', { w: 900, h: 800 }]] as Array<[string, Vp]>).filter(([l]) => !onlyLayouts || onlyLayouts.includes(l));
  for (const [layout, v] of layouts) {
    for (const id of ['S1', 'S2', 'S3', 'S4'].filter((x) => !onlyScenarios || onlyScenarios.includes(x))) {
      // a fresh browser per walk (a long shared browser was seen to lag; each walk stands alone)
      chrome.close();
      chrome = await freshChrome();
      const p = await newPage(`hl-${id}-${layout}`, v, { theme: 'light', display: { garage: 'both', phone: 'both' } });
      await start(p, BASE, id);
      let prev = '';
      let actions = 0;
      let bad = 0;
      let checks = 0;
      for (let i = 0; i < 60; i += 1) {
        const before = await spotNow(p);
        if (before.step === 'done' || before.step === '') break;
        const verifyClosed = before.step === 'verify' && !(await p.eval<boolean>(`!!document.querySelector('.gd-verify:not([hidden]) iframe')`));
        if (!verifyClosed) {
          checks += 1;
          const s = before.spots;
          const good = s.length === 1 && s[0]!.inView && s[0]!.enabled && (ALLOWED[before.step]?.test(s[0]!.target) ?? false);
          if (!good) {
            bad += 1;
            const ctx = await p.eval<string>(`JSON.stringify({ tab: document.querySelector('.gd')?.getAttribute('data-tab'), frames: [...document.querySelectorAll('iframe')].map((f) => { const q = f.getBoundingClientRect(); return (f.title || '').slice(0, 6) + ':' + Math.round(q.top) + '-' + Math.round(q.bottom) + 'w' + Math.round(q.width); }) })`);
            ok(P, false, `${id} ${layout} step ${before.step}: one spotlit control, usable and in view`, { spots: s, ctx });
          }
        }
        const key = `${before.step}|${before.spots.map((x) => `${x.target}:${x.text}`).join()}`;
        // the coach reads the case every 1.5 s: right after an action it can still show the previous step, so (like
        // walk()) a control that just went away is retried after the coach catches up; repeated misses still fail
        let r: string | null = null;
        for (let attempt = 0; ; attempt += 1) {
          try {
            r = await act(p, POLICY[id]!);
            break;
          } catch (e) {
            if (attempt >= 4) throw e;
            await sleep(1600);
          }
        }
        actions += 1;
        if (r === null) break;
        // the spotlight advances after the real action (a new step, or a new control in the same step); then wait for
        // the coach and the spotlight to settle (the same reading twice, 700 ms apart) before checking again
        let advanced = false;
        for (let k = 0; k < 24 && !advanced; k += 1) {
          await sleep(250);
          const after = await spotNow(p, 0);
          advanced = `${after.step}|${after.spots.map((x) => `${x.target}:${x.text}`).join()}` !== key;
        }
        let last = '';
        for (let k = 0; k < 10; k += 1) {
          await sleep(700);
          const now = await spotNow(p, 0);
          const sig = `${now.step}|${now.spots.map((x) => `${x.target}:${x.text}`).join()}`;
          if (sig === last && now.spots.length === 1) break;
          last = sig;
        }
        if (!advanced && prev === key) {
          bad += 1;
          ok(P, false, `${id} ${layout}: the spotlight did not advance after acting on ${key}`);
        }
        prev = key;
      }
      walkRows.push({ scenario: id, layout, actions, checks, bad });
      ok(P, bad === 0 && (await coach(p)).step === 'done', `${id} ${layout}: walked to the end with real clicks (${actions} actions, ${checks} spotlight checks after every action, ${bad} bad)`);
      await p.close();
    }
  }
  // Audio cases at step 1 (AD1)
  const audioCase = async (label: string, fn: (p: Page) => Promise<string>) => {
    chrome.close();
    chrome = await freshChrome();
    const p = await newPage(`hl-audio-${label}`, { w: 1470, h: 730 }, { theme: 'light', display: { garage: 'both', phone: 'both' } });
    await p.cmd('Emulation.setAutoDarkModeOverride', {}).catch(() => undefined);
    await start(p, BASE, 'S1');
    const res = await fn(p);
    await p.close();
    return res;
  };
  const lit = async (p: Page) => (await spotNow(p, 2500)).spots.map((s) => s.target).join(',');
  const play = (p: Page) => tap(p, 'garage', '[data-composer="findings"] [data-guide-target="play-clip"] button');
  const audioState = (p: Page) => p.eval<string | null>(inPane('garage', `d.querySelector('[data-composer="findings"] [data-guide-target="play-clip"] [data-audio-state]')?.getAttribute('data-audio-state') ?? null`));
  const r1 = await audioCase('pause', async (p) => {
    const a = await lit(p);
    await play(p);
    await sleep(1500);
    const playing = await lit(p);
    const st1 = await audioState(p);
    await play(p); // pause
    await sleep(800);
    return `${a} -> playing(${st1}) ${playing} -> paused(${await audioState(p)}) ${await lit(p)}`;
  });
  ok(P, /^play-clip -> playing\((playing|starting)\) play-clip -> paused\(paused\) use-clip$/.test(r1), `start then pause: Hear Selvam stays lit while playing, then Send is lit (${r1})`);
  const r2 = await audioCase('end', async (p) => {
    await play(p);
    for (let i = 0; i < 40 && (await audioState(p)) !== 'ended'; i += 1) await sleep(500);
    return `${await audioState(p)} ${await lit(p)}`;
  });
  ok(P, r2 === 'ended use-clip', `start then end: Send is lit once the note has ended (${r2})`);
  const r3 = await audioCase('send-while-playing', async (p) => {
    await play(p);
    await sleep(1000);
    await tap(p, 'garage', '[data-composer="findings"] [data-sample="use-clip"]');
    await p.waitFor(inPane('garage', `!!d.querySelector('[data-action="use-transcript"]')`) + ' === true', 15000);
    return lit(p);
  });
  ok(P, /^(transcript-findings|use-transcript)$/.test(r3), `start then press Send while still playing: the transcript review is lit next (${r3})`);
  const r4 = await audioCase('never-played', async (p) => {
    const a = await lit(p);
    await tap(p, 'garage', '[data-composer="findings"] [data-sample="use-clip"]');
    await p.waitFor(inPane('garage', `!!d.querySelector('[data-action="use-transcript"]')`) + ' === true', 15000);
    return `${a} -> ${await lit(p)}`;
  });
  ok(P, /^play-clip -> (transcript-findings|use-transcript)$/.test(r4), `never played: Hear Selvam lit, Send still works, then the transcript is lit (${r4})`);
  // Out of order: at "ask", Deepak opens "Choose the work" first; the spotlight follows him back to the real next action.
  const r5 = await audioCase('out-of-order', async (p) => {
    await walk(p, S1, 'ask');
    await sleep(1000);
    await tap(p, 'customer', '[data-action="choose"]');
    await sleep(1500);
    const s = await spotNow(p, 3000);
    return `${s.step} ${s.spots.map((x) => `${x.target}:${x.inView}`).join(',')}`;
  });
  ok(P, /^ask back-to-items:true$/.test(r5), `out-of-order click (Choose the work before asking): the spotlight points at the way back to Deepak's list, in view (${r5})`);
});

// =====================================================================================================
await part('verify', async () => {
  const P = 'verify';
  for (const [layout, v] of [['two-pane', { w: 1470, h: 730 }], ['single-pane', { w: 900, h: 800 }]] as Array<[string, Vp]>) {
    for (const mode of ['guided', 'explore'] as const) {
      const p = await newPage(`verify-${layout}-${mode}`, v, { theme: 'light', display: { garage: 'both', phone: 'both' } });
      consoleErrors.length = 0;
      await start(p, BASE, 'S1');
      // B11: the record is opened after the optional price change and the re-confirm, so walk to the Verify step
      await walk(p, S1, 'verify');
      if (mode === 'explore') await tap(p, null, '[aria-label="Walkthrough mode"] [role="radio"]:nth-child(2)');
      if (v.w < 1024) await tap(p, null, '.gd-tabs button[role="tab"]:nth-child(2)').catch(() => undefined);
      await tap(p, 'customer', '[data-action="topbar-receipt"], [data-action="open-receipt"]');
      await p.waitFor(inPane('customer', `!!d.querySelector('[data-receipt="sealed"]')`) + ' === true', 15000);
      const checkPane = async (entry: string, expectCode: boolean) => {
        await p.waitFor(`(() => { const f = document.querySelector('.gd-verify:not([hidden]) iframe'); const d = f && f.contentDocument; return !!(d && d.querySelector('[data-verdict="VALID"]')); })()`, 20000);
        const src = await p.eval<string>(`document.querySelector('.gd-verify iframe').getAttribute('src')`);
        const codeOk = expectCode ? await p.eval<boolean>(`!!document.querySelector('.gd-verify iframe').contentDocument.querySelector('[data-code-match="yes"]')`) : true;
        await tap(p, 'verify', '[data-action="tamper"]');
        await p.waitFor(`!!document.querySelector('.gd-verify iframe').contentDocument.querySelector('[data-verdict="INVALID"]')`, 15000);
        ok(P, src.startsWith('/sample/verify') && codeOk, `${layout} ${mode}: ${entry} opens the demo's Verify module with this record: VALID${expectCode ? ', fingerprint matches' : ''}, then INVALID after tamper (${src.slice(0, 40)})`);
      };
      // the 'Verify the record' tab first (it re-shows an open module as it is), then the receipt's own buttons
      await tap(p, null, '[data-action="open-verify-pane"]');
      await checkPane("the 'Verify the record' tab", false);
      await tap(p, null, '.gd-right-switch button:nth-child(1)');
      await p.waitFor(inPane('customer', `!!d.querySelector('[data-action="verify-record"]')`) + ' === true', 10000);
      await tap(p, 'customer', '[data-action="verify-record"]');
      await checkPane("phone receipt 'Verify this record'", false);
      // back to the phone and the fingerprint link
      if (v.w >= 1024) await tap(p, null, '.gd-right-switch button:nth-child(1)');
      else await tap(p, null, '.gd-tabs button[role="tab"]:nth-child(2)').catch(() => undefined);
      await tap(p, null, '.gd-right-switch button:nth-child(1)').catch(() => undefined);
      await p.waitFor(inPane('customer', `!!d.querySelector('[data-action="verify-fingerprint"]')`) + ' === true', 10000);
      await tap(p, 'customer', '[data-action="verify-fingerprint"]');
      await checkPane("the fingerprint's 'Check it at /verify'", true);
      // and a new tab
      const before = (await chrome.send('Target.getTargets')) as { targetInfos: Array<{ targetId: string; url: string }> };
      await tap(p, null, '[data-action="open-verify-tab"]');
      let opened: { targetId: string; url: string } | undefined;
      for (let i = 0; i < 20 && !opened; i += 1) {
        await sleep(300);
        const now = (await chrome.send('Target.getTargets')) as { targetInfos: Array<{ targetId: string; url: string }> };
        opened = now.targetInfos.find((t) => !before.targetInfos.some((b) => b.targetId === t.targetId) && /\/verify/.test(t.url));
      }
      ok(P, !!opened && /\/verify\?from=sample/.test(opened.url), `${layout} ${mode}: 'Open in a new tab' opens the standalone /verify with the record (${opened?.url ?? 'none'})`);
      if (opened) await chrome.send('Target.closeTarget', { targetId: opened.targetId });
      const frameErrors = consoleErrors.filter((e) => /frame|refused|ancestors|X-Frame/i.test(e));
      ok(P, frameErrors.length === 0 && consoleErrors.length === 0, `${layout} ${mode}: no console errors and no blocked-frame errors (${consoleErrors.length})`, consoleErrors.slice(0, 5));
      if (layout === 'two-pane' && mode === 'guided') await shot(p, 'verify-from-phone-1470x730');
      await p.close();
    }
  }
});

// =====================================================================================================
await part('price', async () => {
  const P = 'price';
  for (const [layout, v] of [['two-pane', { w: 1470, h: 730 }], ['single-pane', { w: 900, h: 800 }]] as Array<[string, Vp]>) {
    for (const mode of ['guided', 'explore'] as const) {
      const p = await newPage(`price-${layout}-${mode}`, v, { theme: 'light', display: { garage: 'both', phone: 'both' } });
      await start(p, BASE, 'S1');
      // walk to the first confirmation (the walk edits the price right after it): stop before the edit
      await walk(p, { ...S1, priceEdit: null }, 'confirm');
      for (let i = 0; i < 20; i += 1) {
        const st = await p.eval<{ receipt: boolean }>(`(async () => { const id = location.pathname.split('/').pop(); const m = (await (await fetch('/api/cases/' + id)).json()).view; return { receipt: m.has_receipt }; })()`);
        if (st.receipt) break;
        await act(p, { ...S1, priceEdit: null });
        await sleep(800);
      }
      await act(p, S1); // B11: right after the confirm the coach opens the record first ('Do this step for me')
      await sleep(800);
      if (mode === 'explore') await tap(p, null, '[aria-label="Walkthrough mode"] [role="radio"]:nth-child(2)');
      if (v.w < 1024) await tap(p, null, '.gd-tabs button[role="tab"]:nth-child(1)');
      // the mechanic edits the brake price (real clicks in the garage pane)
      await act(p, S1); // opens the edit
      await act(p, S1); // types 480 and applies
      let phone: { step: string | null; banner: boolean; inView: boolean; cue: boolean } | null = null;
      for (let i = 0; i < 20; i += 1) {
        await sleep(300);
        phone = await p.eval(inPane('customer', `(() => { const b = d.querySelector('[data-banner="price_changed"]'); const r = b ? b.getBoundingClientRect() : null; return { step: d.querySelector('main[data-customer-step]')?.getAttribute('data-customer-step') ?? null, banner: !!b, inView: !!r && r.top >= -2 && r.bottom <= f.clientHeight + 2, cue: !!d.querySelector('[data-banner="price_changed"][data-attention="yes"]') }; })()`));
        if (phone?.step === 'choose' && phone.banner) break;
      }
      const garage = await p.eval<{ waiting: boolean; showPhone: boolean } | null>(inPane('garage', `({ waiting: !!d.querySelector('[data-reauth-status="waiting"]'), showPhone: !!d.querySelector('[data-action="show-phone"]') })`));
      const tabBadge = await p.eval<boolean>(`!!document.querySelector('.gd-tabs button[data-attention="yes"]') || document.querySelector('.gd')?.getAttribute('data-tab') === 'customer'`);
      ok(P, phone?.step === 'choose' && phone.banner && garage?.waiting === true, `${layout} ${mode}: the phone moved to the re-confirm screen by itself with the banner (${JSON.stringify(phone)}); the garage says it is waiting for Deepak`, { phone, garage });
      if (v.w < 1024) {
        ok(P, tabBadge && garage?.showPhone === true, `${layout} ${mode}: the phone tab is marked (or shown) and the garage offers 'Show on Deepak's phone'`, { tabBadge, garage });
        const shownTab = await p.eval<string | null>(`document.querySelector('.gd')?.getAttribute('data-tab') ?? null`);
        if (shownTab === 'customer') ok(P, true, `${layout} ${mode}: the single-pane view already shows Deepak's phone (the coach switched it)`);
        else if (garage?.showPhone) {
          await tap(p, 'garage', '[data-action="show-phone"]');
          await sleep(600);
          const t = await p.eval<string | null>(`document.querySelector('.gd')?.getAttribute('data-tab') ?? null`);
          ok(P, t === 'customer', `${layout} ${mode}: 'Show on Deepak's phone' switches the single-pane view to the phone (${t})`);
        }
      } else ok(P, phone?.inView === true, `${layout} ${mode}: the re-confirm banner is in view on the phone`);
      if (mode === 'guided') {
        const c = await coach(p);
        ok(P, (c.step === 'confirm' || c.step === 'receipt') && c.realTap, // B11: the re-confirm is a sub-step of step 8
           `${layout} guided: the coach explains the change and leaves the confirm to Deepak's own tap (${c.step}, real tap only: ${c.realTap})`);
      }
      // the old approval never approves the new price: the case is not confirmed until a new tap
      const st = await p.eval<{ sel: string | null; reauth: boolean }>(`(async () => { const id = location.pathname.split('/').pop(); const m = (await (await fetch('/api/cases/' + id)).json()).view; return { sel: m.selection?.status ?? null, reauth: m.items.some((i) => i.state === 'REAUTH_REQUIRED') }; })()`);
      ok(P, st.reauth, `${layout} ${mode}: the changed item needs a new confirmation (selection ${st.sel})`);
      if (layout === 'two-pane' && mode === 'guided') await shot(p, 'price-change-1470x730');
      await p.close();
    }
  }
});

// =====================================================================================================
await part('theme', async () => {
  const P = 'theme';
  const cases: Array<[string, Theme, 'light' | 'dark' | 'system' | null, Theme]> = [
    ['nothing stored, light OS', 'light', null, 'light'],
    ['nothing stored, dark OS', 'dark', null, 'dark'],
    ['explicit Light, dark OS', 'dark', 'light', 'light'],
    ['explicit Dark, light OS', 'light', 'dark', 'dark'],
  ];
  for (const [label, os, choice, want] of cases) {
    const p = await newPage(`theme-${label}`, { w: 1470, h: 730 }, { os, theme: choice });
    await p.goto(`${BASE}/`);
    await sleep(500);
    const home = await p.eval<string | null>(`document.documentElement.getAttribute('data-theme')`);
    await start(p, BASE, 'S1');
    const panes = await p.eval<Array<string | null>>(`[document.documentElement.getAttribute('data-theme'), ...[...document.querySelectorAll('iframe')].map((f) => f.contentDocument && f.contentDocument.documentElement.getAttribute('data-theme'))]`);
    const sel = await p.eval<string | null>(`(() => { const b = [...document.querySelectorAll('[data-theme-choice][aria-checked="true"]')].find((e) => e.tagName === 'BUTTON'); return b ? b.getAttribute('data-theme-choice') : null; })()`);
    ok(P, home === want && panes.every((x) => x === want) && sel === (choice ?? 'system'), `${label}: ${want} on home and in the demo page and every pane; selected control ${sel}`, { home, panes, sel });
    if (choice === null) {
      await p.cmd('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: os === 'light' ? 'dark' : 'light' }] });
      await sleep(600);
      const flipped = await p.eval<Array<string | null>>(`[document.documentElement.getAttribute('data-theme'), ...[...document.querySelectorAll('iframe')].map((f) => f.contentDocument && f.contentDocument.documentElement.getAttribute('data-theme'))]`);
      const other = os === 'light' ? 'dark' : 'light';
      ok(P, flipped.every((x) => x === other), `${label}: a live OS change is followed everywhere while on System (${flipped.join(',')})`);
    }
    await p.close();
  }
});

// =====================================================================================================
await part('home', async () => {
  const P = 'home';
  for (const theme of ['light', 'dark'] as const) {
    const p = await newPage(`home-${theme}`, { w: 1470, h: 730 }, { theme });
    for (const v of [{ w: 1470, h: 730 }, { w: 1366, h: 650 }, { w: 1176, h: 590 }, { w: 1920, h: 950 }, { w: 1024, h: 768 }, { w: 768, h: 1024 }, { w: 390, h: 844 }]) {
      await p.size(v.w, v.h);
      await p.goto(`${BASE}/`);
      await sleep(900);
      const r = await p.eval<{ hits: string[]; evidenceTop: number; visualBottom: number; link: { left: number; ctaLeft: number; href: string; target: string; rel: string } | null; live: boolean }>(`(() => {
        const vis = document.querySelector('.hero-visual');
        const vb = vis.getBoundingClientRect();
        const parts = [vis, ...vis.querySelectorAll('*')].map((e) => e.getBoundingClientRect()).filter((q) => q.width > 0 && q.height > 0 && q.top < vb.bottom + 12);
        const box = { top: Math.min(...parts.map((q) => q.top)), bottom: Math.min(Math.max(...parts.map((q) => q.bottom)), vb.bottom + 12), left: Math.min(...parts.map((q) => q.left)), right: Math.max(...parts.map((q) => q.right)) };
        const texts = [...document.querySelectorAll('.evidence *, .problem-band *, .how4 *, #how *')].filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()));
        const hits = texts.filter((e) => { const q = e.getBoundingClientRect(); return q.width > 0 && q.left < box.right && q.right > box.left && q.top < box.bottom && q.bottom > box.top; }).map((e) => e.textContent.trim().slice(0, 30));
        const a = document.querySelector('[data-action="view-code"]'); const cta = document.querySelector('.hero-ctas a, .hero-ctas button');
        return { hits: hits.slice(0, 4), evidenceTop: Math.round(document.querySelector('.evidence').getBoundingClientRect().top), visualBottom: Math.round(vb.bottom), link: a ? { left: Math.round(a.getBoundingClientRect().left), ctaLeft: Math.round(cta.getBoundingClientRect().left), href: a.getAttribute('href'), target: a.getAttribute('target'), rel: a.getAttribute('rel') } : null, live: !!document.querySelector('[data-action="open-live"]') };
      })()`);
      ok(P, r.hits.length === 0, `${vpName(v)} ${theme}: no evidence, problem or steps text intersects the hero visual (visual bottom ${r.visualBottom}, evidence top ${r.evidenceTop})`, r.hits);
      ok(P, !!r.link && r.link.href === 'https://github.com/Athelesh-7G/greenlight' && r.link.target === '_blank' && /noopener/.test(r.link.rel) && /noreferrer/.test(r.link.rel) && Math.abs(r.link.left - r.link.ctaLeft) <= 2 && !r.live, `${vpName(v)} ${theme}: 'View the code on GitHub' under the CTAs, left edges aligned (${r.link?.left} vs ${r.link?.ctaLeft}), new tab, noopener noreferrer; no 'Live demo' without GL_LIVE_DEMO_URL`, r.link);
      if (v.w === 1470 || v.w === 390) await shot(p, `home-${vpName(v)}-${theme}`);
    }
    await p.close();
  }
});

ok('outbound', offOrigin.length === 0, `zero off-origin requests in the browser (${offOrigin.length})`, offOrigin.slice(0, 5));
const health = (await (await fetch(`${BASE}/api/health`)).json()) as { outbound_requests_blocked?: number; mode?: string };
ok('outbound', (health.outbound_requests_blocked ?? 0) === 0, `server blocked 0 outbound requests (mode ${health.mode})`, health);
writeFileSync('results/b10-audit.json', `${JSON.stringify({ at: new Date().toISOString(), base: BASE, old: OLD, only: ONLY, failures, checks: results.length, walks: walkRows, scale: scaleRows, results }, null, 2)}\n`);
chrome.close();
console.log(failures === 0 ? `B10 AUDIT PASSED (${results.length} checks)` : `B10 AUDIT FAILED (${failures} of ${results.length})`);
process.exit(failures === 0 ? 0 : 1);
