// B8 Task 6: measured checks for the guided walkthrough, the garage workspace, bilingual completeness, controls,
// reflow, the browser voice rule and the home page. Run against a RUNNING keyless app (sample mode, GL_DESIGN=1):
//   node scripts/b8-check.ts [base] [--only walk,layout,bilingual,reflow,controls,voice,touch,keyboard,home,reach]
// Writes results/b8-check.json, docs/screens/b8-axe.json and docs/screens/b8-*.png.
// The judge's own actions (accept or dismiss findings, send, budget, selection, override, the confirm tap, the price
// edit) are pressed here as REAL trusted mouse events inside the panes, exactly like a person; "Do this step for me"
// is pressed only where the coach offers it (the A1 whitelist).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Chrome, sleep, type Page } from './lib/cdp.ts';

const BASE = process.argv.find((a) => a.startsWith('http')) ?? 'http://localhost:3000';
const onlyIdx = process.argv.indexOf('--only');
const ONLY = (process.argv.find((a) => a.startsWith('--only='))?.slice(7) ?? (onlyIdx >= 0 ? process.argv[onlyIdx + 1] : '') ?? '').split(',').filter((x) => x && !x.startsWith('http'));
const run = (part: string) => ONLY.length === 0 || ONLY.includes(part);
const OUT = 'docs/screens';
const AXE = readFileSync('node_modules/axe-core/axe.min.js', 'utf8');
const ORIGIN = new URL(BASE).origin;
mkdirSync(OUT, { recursive: true });
mkdirSync('results', { recursive: true });

const results: Array<{ part: string; check: string; pass: boolean; detail?: unknown }> = [];
let failures = 0;
function ok(part: string, cond: unknown, check: string, detail?: unknown) {
  results.push({ part, check, pass: !!cond, ...(detail !== undefined ? { detail } : {}) });
  console.log(`${cond ? 'ok  ' : 'FAIL'} [${part}] ${check}${detail !== undefined && !cond ? ` -> ${JSON.stringify(detail).slice(0, 400)}` : ''}`);
  if (!cond) failures += 1;
}
const axeRows: Array<{ screen: string; frame: string; theme: string; violations: Array<{ id: string; impact: string; nodes: number; targets: string[] }> }> = [];

async function part(name: string, fn: () => Promise<void>) {
  if (!run(name)) return;
  try {
    await fn();
  } catch (e) {
    ok(name, false, `part stopped: ${(e as Error).message.slice(0, 600)}`);
  }
}

const chrome = new Chrome(9391);
await chrome.connect();
const offOrigin: string[] = [];
chrome.listeners.push((method, params) => {
  if (method !== 'Network.requestWillBeSent') return;
  const url = String((params['request'] as { url?: string } | undefined)?.url ?? '');
  if (/^(data|blob|about|chrome-extension):/.test(url)) return;
  if (!url.startsWith(ORIGIN)) offOrigin.push(url);
});

async function newPage(name: string, w: number, h: number, theme: 'light' | 'dark' = 'light'): Promise<Page> {
  const p = await chrome.page(name);
  // B9: Light is the default with nothing stored; these audits select System so the emulated colour scheme decides.
  await p.cmd('Page.addScriptToEvaluateOnNewDocument', { source: "try { if (!localStorage.getItem('gl-theme')) localStorage.setItem('gl-theme', 'system'); } catch (e) {}" });
  await p.cmd('Network.enable');
  await p.size(w, h);
  await p.cmd('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme }] });
  return p;
}
async function setTheme(p: Page, theme: 'light' | 'dark') {
  await p.cmd('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme }] });
}

const FRAME: Record<string, string> = { garage: 'iframe[title^="Selvam"]', customer: 'iframe[title^="Deepak"]', verify: 'iframe[title^="Verify"]' };
type Pane = 'garage' | 'customer' | 'verify';
const inPane = (pane: Pane, body: string) => `(() => { const f = document.querySelector(${JSON.stringify(FRAME[pane])}); const d = f && f.contentDocument; if (!d || !d.body) return null; /* B10: a pane's CSS px -> the page's visual px (CSS zoom on the demo page) */ const z = (fr) => fr.contentWindow.devicePixelRatio / window.devicePixelRatio; return (${body}); })()`;
const paneHas = (p: Page, pane: Pane, sel: string) => p.eval<boolean>(inPane(pane, `!![...d.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.getClientRects().length)`)).then((x) => !!x);

/** A REAL click (trusted mouse events) on the first visible, enabled match inside a pane; fails if something covers it. */
async function tap(p: Page, pane: Pane | null, sel: string, label = sel) {
  const find = (scroll: boolean) =>
    pane
      ? inPane(pane, `(() => { const el = [...d.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.getClientRects().length && !e.disabled); if (!el) return null; ${scroll ? "el.scrollIntoView({ block: 'center', behavior: 'instant' }); { const q = el.getBoundingClientRect(); if (q.top < 0 || q.bottom > f.clientHeight) d.scrollingElement.scrollTop += q.top - f.clientHeight / 2; }" : ''} const r = el.getBoundingClientRect(); const fr = f.getBoundingClientRect(); const top = d.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { x: fr.left + f.clientLeft * (z(f)) + (r.left + r.width / 2) * z(f), y: fr.top + f.clientTop * (z(f)) + (r.top + r.height / 2) * z(f), covered: !(top && (el === top || el.contains(top))), top: top ? top.tagName + '.' + top.className + ' ' + (top.textContent || '').slice(0, 40) : 'none', rect: [r.top, r.left, r.width, r.height] }; })()`)
      : `(() => { const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.getClientRects().length && !e.disabled); if (!el) return null; ${scroll ? "el.scrollIntoView({ block: 'center' });" : ''} const r = el.getBoundingClientRect(); const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { x: r.left + r.width / 2, y: r.top + r.height / 2, covered: !(top && (el === top || el.contains(top))) }; })()`;
  await p.eval(find(true));
  await sleep(350);
  let pos = await p.eval<{ x: number; y: number; covered: boolean; top?: string; rect?: number[] } | null>(find(false));
  for (let i = 0; i < 4 && pos && pane && pos.covered && pos.rect && (pos.rect[0]! < 0 || pos.rect[0]! > 400); i += 1) {
    // Not in the pane's view yet: scroll the pane's own document by the exact offset, then measure again.
    await p.eval(inPane(pane, `(() => { const el = [...d.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.getClientRects().length && !e.disabled); const q = el.getBoundingClientRect(); d.scrollingElement.scrollTo({ top: Math.max(0, d.scrollingElement.scrollTop + q.top - f.clientHeight / 2 + q.height / 2), behavior: 'instant' }); return d.scrollingElement.scrollTop; })()`));
    await sleep(300);
    pos = await p.eval(find(false));
  }
  if (!pos) throw new Error(`tap: nothing to press for ${label} in ${pane ?? 'page'}`);
  if (pos.covered) {
    const dbg = pane ? await p.eval(inPane(pane, `({ st: d.scrollingElement.scrollTop, sh: d.scrollingElement.scrollHeight, ch: d.scrollingElement.clientHeight, fh: f.clientHeight, ov: getComputedStyle(d.body).overflow + '/' + getComputedStyle(d.documentElement).overflow, active: d.activeElement && d.activeElement.tagName })`)) : null;
    throw new Error(`tap: ${label} is covered at its centre by ${pos.top} ${JSON.stringify(pos.rect)} ${JSON.stringify(dbg)}`);
  }
  for (const type of ['mousePressed', 'mouseReleased'] as const) await p.cmd('Input.dispatchMouseEvent', { type, x: pos.x, y: pos.y, button: 'left', clickCount: 1 });
  await sleep(500);
}
async function typeInto(p: Page, pane: Pane, sel: string, text: string) {
  await p.eval(inPane(pane, `(() => { const el = d.querySelector(${JSON.stringify(sel)}); el.focus(); el.select && el.select(); return true; })()`));
  await p.cmd('Input.insertText', { text });
  await sleep(300);
}
async function axe(p: Page, screen: string, frame: 'page' | Pane, theme: string) {
  const runAxe = `axe.run(document, { resultTypes: ['violations'], iframes: false }).then((r) => r.violations.map((x) => ({ id: x.id, impact: x.impact, nodes: x.nodes.length, targets: x.nodes.slice(0, 4).map((q) => String(q.target)) })))`;
  const urlPart = frame === 'garage' ? '/sample/garage/' : frame === 'customer' ? '/sample/customer' : '/sample/verify';
  const v = frame === 'page' ? (await p.eval(`window.axe ? true : (eval(${JSON.stringify(AXE)}), true)`), await p.eval<(typeof axeRows)[number]['violations']>(runAxe)) : await p.evalInFrame<(typeof axeRows)[number]['violations']>(urlPart, `${AXE}\n;${runAxe}`);
  axeRows.push({ screen, frame, theme, violations: v });
  const serious = v.filter((x) => x.impact === 'serious' || x.impact === 'critical');
  if (v.length) console.log(`     axe ${screen} [${frame}/${theme}]: ${v.map((x) => `${x.id}/${x.impact}(${x.nodes}) ${x.targets.join(' ')}`).join('; ')}`);
  return serious.length;
}
async function shot(p: Page, name: string) {
  writeFileSync(path.join(OUT, `b8-${name}.png`), await p.screenshot());
}

interface Coach {
  step: string;
  instruction: string;
  doForMe: string | null;
  doForMeEnabled: boolean;
  realTap: boolean;
  spot: { pane: string; target: string } | null;
  done: Record<string, string>;
}
const coach = (p: Page) =>
  p.eval<Coach>(`(() => {
    const c = document.querySelector('.coach');
    const dfm = document.querySelector('[data-action="do-for-me"]');
    let spot = null;
    for (const [pane, sel] of Object.entries(${JSON.stringify(FRAME)})) {
      const d = document.querySelector(sel)?.contentDocument;
      const el = d && d.querySelector('.guide-spot');
      if (el) spot = { pane, target: el.getAttribute('data-guide-target') };
    }
    return {
      step: c?.getAttribute('data-coach-step') ?? '',
      instruction: document.querySelector('[data-coach-instruction]')?.textContent ?? '',
      doForMe: dfm?.getAttribute('data-do-for-me') ?? null,
      doForMeEnabled: !!dfm && !dfm.disabled,
      realTap: !!document.querySelector('[data-coach="real-tap-only"]'),
      spot,
      done: Object.fromEntries([...document.querySelectorAll('.coach-map li')].map((l) => [l.dataset.step, l.dataset.done])),
    };
  })()`);
async function waitStep(p: Page, step: string, ms = 20000) {
  await p.waitFor(`document.querySelector('.coach')?.getAttribute('data-coach-step') === ${JSON.stringify(step)}`, ms);
  await sleep(900);
}
async function waitSpot(p: Page, targets: string[], ms = 8000) {
  const t0 = Date.now();
  let c = await coach(p);
  while (Date.now() - t0 < ms) {
    if (c.spot && targets.includes(c.spot.target)) return c;
    await sleep(250);
    c = await coach(p);
  }
  return c;
}
async function doForMe(p: Page, id: string) {
  await p.waitFor(`(() => { const b = document.querySelector('[data-action="do-for-me"][data-do-for-me="${id}"]'); return b && !b.disabled; })()`, 10000);
  await tap(p, null, `[data-action="do-for-me"][data-do-for-me="${id}"]`, `do-for-me ${id}`);
}
const views = (p: Page) =>
  p.eval<{ m: { selection: { status: string } | null; items: Array<{ key: string; state: string; item_id: string }>; has_receipt: boolean; findings: Array<{ status: string }> }; c: { selection: { status: string } | null } }>(`(async () => {
    const caseId = location.pathname.split('/').pop();
    const m = (await (await fetch('/api/cases/' + caseId)).json()).view;
    const c = (await (await fetch('/api/me')).json()).view;
    return { m, c };
  })()`);

// ---------------- bilingual audit of one pane at its current stage ----------------
const AUDIT = (native: 'hi' | 'ta') => `(() => {
  const NATIVE = ${native === 'hi' ? '/[\\u0900-\\u097F]/' : '/[\\u0B80-\\u0BFF]/'};
  const ALLOW_EN = /\\b(Greenlight|Sarvam|Saaras|Mayura|Bulbul|EN|English|Tanglish|https?|v\\d|QR|WhatsApp|hash|OK|S\\d|GATE|Demo|scooter|synthetic|Sample)\\b/g;
  const skip = (el) => el.closest('label.check, [aria-label="Screen language"], [aria-label="Display language"], .ds-theme, .theme-menu, [data-sample-line], .heard textarea, textarea, .prov, .chip-prov, .chip-computed, .gloss-block, .reason-pair, .qa .answer, .q-text, .item-price, .num, .ws-own-words, .transcript, [lang="ta"].hint, .review-transcript, .feed, .template, .masthead .muted, .case-meta, .ws-head h1, .crumb, pre, code, .money-input, .quick-chips, .item-label, .item-name, .option-card, .line-prov-note, .receipt, [data-guide-target="receipt"], .sr-only, [hidden], .debug-overlay');
  const els = [...d.querySelectorAll('button, h1, h2, h3, label, .status, .hint, .banner, .chip, .pill, .badge, .progress-label, .empty-title, .running-total, .neutral-line')].filter((e) => e.getClientRects().length && !skip(e));
  const pref = d.querySelector('.bi-root')?.getAttribute('data-display');
  const bad = [];
  for (const e of els) {
    const t = (e.innerText || '').trim();
    if (!t || /^[₹\\d\\s.,×+\\-:·/()%]+$/.test(t)) continue;
    const hasNative = NATIVE.test(t);
    const latin = t.replace(ALLOW_EN, '').match(/[A-Za-z]{3,}/);
    if (pref === 'both' && !(hasNative && latin) && e.querySelectorAll('.tx-both, [data-tx="both"]').length === 0 && !e.closest('.tx-both')) bad.push({ want: 'both', t: t.slice(0, 80) });
    if (pref === 'native' && latin) bad.push({ want: 'native only', t: t.slice(0, 80) });
    if (pref === 'en' && hasNative) bad.push({ want: 'English only', t: t.slice(0, 80) });
  }
  return { pref, checked: els.length, bad: bad.slice(0, 12), badCount: bad.length };
})()`;
async function setPref(p: Page, pane: 'garage' | 'customer', idx: 0 | 1 | 2) {
  const group = pane === 'customer' ? 'Screen language' : 'Display language';
  await tap(p, pane, `[aria-label="${group}"] button[role="radio"]:nth-child(${idx + 1})`, `${pane} display ${idx}`);
  await sleep(400);
}
const auditLog: Array<{ stage: string; pane: string; pref: string; checked: number; badCount: number; bad: unknown[] }> = [];
async function auditAll(p: Page, stage: string, pane: 'garage' | 'customer') {
  for (const idx of [0, 1, 2] as const) {
    await setPref(p, pane, idx);
    const r = await p.eval<{ pref: string; checked: number; bad: unknown[]; badCount: number }>(inPane(pane, AUDIT(pane === 'customer' ? 'hi' : 'ta')));
    auditLog.push({ stage, pane, ...r });
    ok('bilingual', r.badCount === 0, `${pane} @ ${stage}: display ${r.pref} correct (${r.checked} labels checked)`, r.bad);
  }
  await setPref(p, pane, 0);
}

// =====================================================================================================
await part('walk', async () => {
  const P = 'walk';
  const p = await newPage('walk', 1280, 720, 'light');
  await p.goto(`${BASE}/sample`);
  await p.waitFor(`!!document.querySelector('[data-scenario="S1"] [data-action="start-sample"]')`);
  await tap(p, null, '[data-scenario="S1"] [data-action="start-sample"]');
  await p.waitFor(`location.pathname.startsWith('/sample/run/')`);
  await p.waitFor(inPane('garage', `!!d.querySelector('[data-composer="findings"]')`) + ' === true', 20000);
  await waitStep(p, 'clip');
  let c = await waitSpot(p, ['play-clip', 'use-clip']);
  ok(P, c.spot?.pane === 'garage' && ['play-clip', 'use-clip'].includes(c.spot.target), 'step 1 spotlights the real Play / Use-clip control in Selvam\'s pane', c.spot);
  ok(P, c.doForMe === 'use-mechanic-clip', 'step 1 offers only "use the recorded mechanic clip"', c.doForMe);
  ok(P, c.done['clip'] === 'no', 'step 1 is not done before the transcript exists');
  await shot(p, 'walk-1-clip');
  await axe(p, 'walk-1', 'page', 'light');
  await axe(p, 'walk-1', 'garage', 'light');
  await axe(p, 'walk-1', 'customer', 'light');
  await auditAll(p, 'clip', 'garage');
  await auditAll(p, 'waiting', 'customer');
  await doForMe(p, 'use-mechanic-clip');
  await p.waitFor(inPane('garage', `!!d.querySelector('[data-composer="findings"] .review-transcript')`) + ' === true', 15000);
  c = await waitSpot(p, ['transcript-findings', 'use-transcript']);
  ok(P, c.step === 'clip' && c.done['clip'] === 'no', 'a transcript draft on screen does not complete step 1');
  ok(P, c.spot?.target === 'transcript-findings' || c.spot?.target === 'use-transcript', 'the coach moves to the transcript review', c.spot);
  await tap(p, 'garage', '[data-action="use-transcript"]');
  await waitStep(p, 'findings');
  c = await waitSpot(p, ['finding']);
  ok(P, c.spot?.target === 'finding', 'step 2 spotlights the first real finding card', c.spot);
  ok(P, c.doForMe === null, 'step 2 has no shortcut (finding decisions are the judge\'s)');
  await shot(p, 'walk-2-findings');
  await auditAll(p, 'findings', 'garage');
  for (let i = 0; i < 6 && (await paneHas(p, 'garage', '[data-action="accept-finding"]')); i += 1) await tap(p, 'garage', '[data-action="accept-finding"]');
  while (await paneHas(p, 'garage', '[data-guide-target="dismiss-finding"]')) await tap(p, 'garage', '[data-guide-target="dismiss-finding"]');
  await waitStep(p, 'send');
  c = await waitSpot(p, ['send']);
  ok(P, c.spot?.target === 'send' && c.doForMe === null, 'step 3 spotlights the real Send (no shortcut)', c);
  await tap(p, 'garage', '[data-action="send"]');
  await waitStep(p, 'ask');
  c = await waitSpot(p, ['sample-line-question', 'ask-mic']);
  ok(P, c.spot?.pane === 'customer', 'step 4 moves attention to Deepak\'s phone', c.spot);
  ok(P, c.doForMe === 'submit-question-line', 'step 4 offers only the recorded question line', c.doForMe);
  const lines = await p.eval<string[]>(inPane('customer', `[...d.querySelectorAll('[data-sample-line]')].filter((e) => e.getClientRects().length).map((e) => e.dataset.sampleLine)`));
  ok(P, JSON.stringify(lines) === '["question"]', 'at Ask, the phone offers only the question line', lines);
  await shot(p, 'walk-4-ask');
  await auditAll(p, 'items', 'customer');
  await axe(p, 'walk-4', 'customer', 'light');
  await doForMe(p, 'submit-question-line');
  await p.waitFor(inPane('customer', `!!d.querySelector('.heard[data-intent]')`) + ' === true', 15000);
  c = await waitSpot(p, ['send-question', 'heard']);
  ok(P, c.step === 'ask' && c.done['ask'] === 'no', '"What I heard" on screen does not complete step 4');
  ok(P, c.spot?.target === 'send-question' || c.spot?.target === 'heard', 'the coach spotlights the real Send question', c.spot);
  const heardText = await p.eval<string>(inPane('customer', `d.querySelector('.heard textarea').value`));
  if (process.env['B8_DEBUG']) await p.eval(`(() => { const f = document.querySelector('iframe[title^="Deepak"]'); const d = f.contentDocument; const w = f.contentWindow; window.__log = []; const orig = w.Element.prototype.scrollIntoView; w.Element.prototype.scrollIntoView = function (...a) { window.__log.push('sIV ' + (this.getAttribute('data-guide-target') || this.className) + ' ' + new Error().stack.split('\\n').slice(2, 4).join(' | ')); return orig.apply(this, a); }; d.addEventListener('scroll', () => window.__log.push('scroll ' + d.scrollingElement.scrollTop)); return true; })()`);
  try {
    await auditAll(p, 'heard', 'customer');
  } finally {
    if (process.env['B8_DEBUG']) console.log(await p.eval(`JSON.stringify(window.__log.slice(0, 30))`));
  }
  await tap(p, 'customer', '[data-action="send-question"]');
  await waitStep(p, 'answer');
  c = await waitSpot(p, ['question-open', 'use-answer-clip', 'use-answer-text', 'go-questions', 'tab-conversation']);
  ok(P, c.spot?.pane === 'garage', 'step 5 returns attention to Selvam\'s answer area', c.spot);
  ok(P, c.doForMe === 'use-answer-clip', 'step 5 offers only the recorded answer clip', c.doForMe);
  // Narrow pane: the question lives in the Conversation tab; the judge opens it if the coach points there.
  if (!(await paneHas(p, 'garage', '[data-composer="answer"]'))) await tap(p, 'garage', '[data-guide-target="tab-conversation"]');
  await auditAll(p, 'question', 'garage');
  await doForMe(p, 'use-answer-clip');
  await p.waitFor(inPane('garage', `!!d.querySelector('[data-composer="answer"] .review-transcript')`) + ' === true', 15000);
  c = await waitSpot(p, ['transcript-answer', 'check-translation']);
  ok(P, c.doForMe === null, 'after the answer transcript, no shortcut: the preview is the judge\'s', c.doForMe);
  await tap(p, 'garage', '[data-guide-target="check-translation"]');
  await p.waitFor(inPane('garage', `!!d.querySelector('[data-gate]')`) + ' === true', 15000);
  await sleep(1200);
  c = await coach(p);
  const gate = await p.eval<string>(inPane('garage', `d.querySelector('[data-gate]').getAttribute('data-gate')`));
  ok(P, c.doForMe === null, `meaning check (${gate}): no shortcut; preview and override stay the judge's`, c.doForMe);
  await shot(p, 'walk-5-answer-preview');
  await axe(p, 'walk-5', 'garage', 'light');
  if (gate === 'warn') await tap(p, 'garage', '[data-action="override"]');
  await tap(p, 'garage', '[data-action="send-answer"]');
  await waitStep(p, 'choose');
  c = await waitSpot(p, ['budget', 'choose']);
  ok(P, c.spot?.pane === 'customer' && c.doForMe === null, 'step 6 points at Deepak\'s budget/choose controls (no shortcut)', c);
  const answerArrived = await p.eval<boolean>(inPane('customer', `[...d.querySelectorAll('.qa .answer')].length > 0`));
  ok(P, answerArrived, 'panes share state: Selvam\'s answer appears on Deepak\'s phone');
  const qArrived = await p.eval<boolean>(inPane('garage', `[...d.querySelectorAll('[data-question]')].length > 0`));
  ok(P, qArrived && heardText.length > 0, 'panes share state: Deepak\'s question appears in Selvam\'s workspace');
  await tap(p, 'customer', '[data-action="budget"]');
  c = await waitSpot(p, ['budget-input', 'sample-line-budget', 'save-budget']);
  ok(P, c.spot?.target === 'budget-input', 'the coach spotlights the real budget input', c.spot);
  const blines = await p.eval<string[]>(inPane('customer', `[...d.querySelectorAll('[data-sample-line]')].filter((e) => e.getClientRects().length).map((e) => e.dataset.sampleLine)`));
  ok(P, JSON.stringify(blines) === '["budget"]', 'at Budget, the phone offers only the budget line', blines);
  await auditAll(p, 'budget', 'customer');
  await typeInto(p, 'customer', '.money-input input', '700');
  await tap(p, 'customer', '[data-action="save-budget"]');
  await p.waitFor(inPane('customer', `!!d.querySelector('[data-guide-target="budget-options"]')`) + ' === true', 10000);
  await tap(p, 'customer', '[data-action="choose"]');
  c = await waitSpot(p, ['choose-items', 'sample-line-selection']);
  ok(P, c.spot?.target === 'choose-items', 'the coach spotlights the real item choices', c.spot);
  const slines = await p.eval<string[]>(inPane('customer', `[...d.querySelectorAll('[data-sample-line]')].filter((e) => e.getClientRects().length).map((e) => e.dataset.sampleLine)`));
  ok(P, JSON.stringify(slines) === '["selection"]', 'at Choose, the phone offers only the selection line', slines);
  await auditAll(p, 'choose', 'customer');
  const boxes = await p.eval<number>(inPane('customer', `d.querySelectorAll('[data-guide-target="choose-items"] input[type=checkbox]').length`));
  await tap(p, 'customer', '[data-guide-target="choose-items"] li:nth-child(1) input[type=checkbox]');
  if (boxes > 1) await tap(p, 'customer', '[data-guide-target="choose-items"] li:nth-child(2) input[type=checkbox]');
  c = await waitSpot(p, ['running-total', 'review']);
  ok(P, c.spot?.target === 'running-total' || c.spot?.target === 'review', 'the coach shows the computed total and guides to Review', c.spot);
  await tap(p, 'customer', '[data-action="review"]');
  await waitStep(p, 'confirm');
  c = await waitSpot(p, ['confirm', 'selection-snapshot']);
  ok(P, c.realTap && c.doForMe === null, 'step 7 is real-tap-only (no shortcut offered)', c);
  ok(P, c.spot?.target === 'confirm' || c.spot?.target === 'selection-snapshot', 'step 7 spotlights the exact selection and the real Confirm', c.spot);
  ok(P, /₹\d/.test(c.instruction), 'the coach states the exact total being approved', c.instruction);
  await shot(p, 'walk-7-confirm');
  await auditAll(p, 'review', 'customer');
  await axe(p, 'walk-7', 'customer', 'light');
  // A1 test 4: no walkthrough control can complete the confirm step.
  for (const b of await p.eval<string[]>(`[...document.querySelectorAll('.coach button')].filter((b) => !b.disabled && b.dataset.action !== 'restart-walkthrough').map((b, i) => b.dataset.action || b.getAttribute('aria-checked') !== null ? (b.dataset.action || 'mode:' + b.textContent) : 'btn' + i)`)) {
    if (b.startsWith('mode:')) await tap(p, null, `.coach [role="radio"]`, b);
    else await tap(p, null, `.coach [data-action="${b}"]`, b);
  }
  await tap(p, null, '.coach [role="radio"]:nth-child(1)', 'mode guided');
  await sleep(1500);
  let v = await views(p);
  ok(P, v.c.selection?.status === 'ACTIVE', 'A1: pressing every walkthrough control at the confirm step leaves the selection ACTIVE (not confirmed)', v.c.selection?.status);
  await tap(p, 'customer', 'button.confirm[data-selection]', 'the real Confirm tap');
  await sleep(1500);
  v = await views(p);
  ok(P, v.c.selection?.status === 'CONFIRMED', 'only the real tap confirms', v.c.selection?.status);
  await auditAll(p, 'done', 'customer');
  // S1: Selvam changes the brake price -> re-authorisation -> the real tap again.
  c = await waitSpot(p, ['edit-item-brake_pad_set', 'price-input', 'apply-change', 'tab-findings']);
  ok(P, c.step === 'confirm' && c.spot?.pane === 'garage', 'after the first confirmation the coach guides Selvam\'s price change (no shortcut)', c);
  if (!(await paneHas(p, 'garage', '[data-action="edit-item"][data-key="brake_pad_set"]'))) await tap(p, 'garage', '[data-guide-target="tab-findings"]');
  await tap(p, 'garage', '[data-action="edit-item"][data-key="brake_pad_set"]');
  await typeInto(p, 'garage', '[data-field="price"]', '480');
  await tap(p, 'garage', '[data-action="apply-change"]');
  c = await waitSpot(p, ['choose', 'review', 'choose-items'], 12000);
  ok(P, c.step === 'confirm' && c.realTap, 'the price change re-opens the confirm step for Deepak (real tap only)', c);
  await sleep(1500);
  if (await paneHas(p, 'customer', '[data-action="choose"]')) await tap(p, 'customer', '[data-action="choose"]');
  await sleep(800);
  if (!(await p.eval<boolean>(inPane('customer', `[...d.querySelectorAll('[data-guide-target="choose-items"] input:checked')].length > 0`)))) await tap(p, 'customer', '[data-guide-target="choose-items"] li:nth-child(1) input[type=checkbox]');
  await tap(p, 'customer', '[data-action="review"]');
  await p.waitFor(inPane('customer', `!!d.querySelector('button.confirm[data-selection]:not([disabled])')`) + ' === true', 10000);
  await tap(p, 'customer', 'button.confirm[data-selection]', 'the real Confirm tap (again)');
  await waitStep(p, 'receipt');
  c = await waitSpot(p, ['open-receipt']);
  ok(P, c.doForMe === 'open-receipt' && c.spot?.target === 'open-receipt', 'step 8 spotlights Open receipt; the shortcut opens it', c);
  await doForMe(p, 'open-receipt');
  await waitStep(p, 'verify');
  await shot(p, 'walk-8-receipt');
  await axe(p, 'walk-8', 'customer', 'light');
  await auditAll(p, 'receipt', 'customer');
  c = await coach(p);
  ok(P, c.doForMe === 'open-verify', 'step 9 offers "open /verify"', c.doForMe);
  await doForMe(p, 'open-verify');
  await p.waitFor(inPane('verify', `!!d.querySelector('[data-verdict="VALID"]')`) + ' === true', 15000);
  c = await waitSpot(p, ['tamper', 'verdict']);
  // the coach reads /verify every 600 ms: wait until it has seen VALID and offers the tamper step (not just the verdict)
  for (let i = 0; i < 20 && c.doForMe !== 'tamper-copy'; i += 1) {
    await sleep(300);
    c = await coach(p);
  }
  ok(P, c.spot?.pane === 'verify' && c.doForMe === 'tamper-copy', '/verify shows VALID; the coach offers the tamper demonstration on a copy', c);
  await shot(p, 'walk-9-verify-valid');
  await axe(p, 'walk-9', 'verify', 'light');
  await doForMe(p, 'tamper-copy');
  await p.waitFor(inPane('verify', `!!d.querySelector('[data-verdict="INVALID"]')`) + ' === true', 15000);
  await sleep(1500);
  c = await coach(p);
  ok(P, c.step === 'done' && Object.values(c.done).every((d) => d === 'yes'), 'all nine steps done, each from real state', c.done);
  await shot(p, 'walk-9-verify-invalid');
  v = await views(p);
  ok(P, v.m.selection?.status === 'CONFIRMED', 'the tamper demonstration did not touch the live case', v.m.selection?.status);
  // Dark mode axe on the final state.
  await setTheme(p, 'dark');
  await sleep(800);
  await shot(p, 'walk-final-dark');
  for (const f of ['page', 'garage', 'customer', 'verify'] as const) await axe(p, 'walk-final', f, 'dark');
});

// =====================================================================================================
await part('layout', async () => {
  const P = 'layout';
  // B9 (A6): real browser viewports at 100% zoom (screen minus browser chrome), never full-screen sizes.
  for (const [w, h] of [
    [1470, 730],
    [1366, 650],
    [1280, 600],
    [1920, 950],
    [900, 800],
  ] as const) {
    const p = await newPage(`layout-${w}`, w, h);
    await p.goto(`${BASE}/sample`);
    await p.waitFor(`!!document.querySelector('[data-scenario="S1"] [data-action="start-sample"]')`);
    await tap(p, null, '[data-scenario="S1"] [data-action="start-sample"]');
    await p.waitFor(`location.pathname.startsWith('/sample/run/')`);
    await sleep(3000);
    const m = await p.eval<{ docH: number; vh: number; scrollW: number; vw: number; coach: number[]; garage: number[]; phone: number[]; tabs: boolean; garageScrolls: boolean }>(`(() => {
      const r = (sel) => { const e = document.querySelector(sel); if (!e || !e.getClientRects().length) return []; const b = e.getBoundingClientRect(); return [b.top, b.bottom, b.left, b.right]; };
      const gd = document.querySelector('iframe[title^="Selvam"]').contentDocument;
      return { docH: document.documentElement.scrollHeight, vh: innerHeight, scrollW: document.documentElement.scrollWidth, vw: innerWidth, coach: r('.coach'), garage: r('.gd-pane-garage iframe'), phone: r('.gd-phone iframe'), tabs: getComputedStyle(document.querySelector('.gd-tabs')).display !== 'none', garageScrolls: gd.documentElement.scrollHeight <= gd.documentElement.clientHeight + 1 && ([...gd.querySelectorAll('.ws-col')].some((c) => c.scrollHeight > c.clientHeight) || gd.documentElement.scrollHeight > gd.documentElement.clientHeight) };
    })()`);
    const inView = (b: number[]) => b.length === 4 && b[0]! >= 0 && b[1]! <= m.vh + 1 && b[2]! >= 0 && b[3]! <= m.vw + 1;
    ok(P, m.docH <= m.vh + 1 && m.scrollW <= m.vw + 1, `${w}x${h}: the page itself does not scroll (doc ${m.docH} <= ${m.vh})`, m);
    if (w >= 1024) ok(P, inView(m.coach) && inView(m.garage) && inView(m.phone), `${w}x${h}: coach, mechanic workspace and phone all visible without page scrolling`, m);
    else ok(P, inView(m.coach) && m.tabs && (inView(m.garage) || inView(m.phone)), `${w}x${h}: stacked layout (tabs), coach pinned, one pane fills the rest`, m);
    ok(P, m.garageScrolls, `${w}x${h}: the workspace's columns scroll inside the pane; the pane document itself does not (no scroll trap)`, m.garageScrolls);
    await shot(p, `layout-${w}x${h}`);
  }
});

// =====================================================================================================
await part('reflow', async () => {
  const P = 'reflow';
  const p = await newPage('reflow', 320, 720);
  const check = async (label: string, url: string, setup?: () => Promise<void>) => {
    await p.goto(url);
    if (setup) await setup();
    await sleep(1200);
    const m = await p.eval<{ sw: number; iw: number; ow: number }>(`({ sw: document.documentElement.scrollWidth, iw: innerWidth, ow: [...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1 && getComputedStyle(e).position !== 'fixed' && e.getClientRects().length).length })`);
    ok(P, m.sw <= m.iw && m.iw === 320, `320 CSS px (= 400% zoom of 1280): ${label} has no horizontal scroll`, m);
    await shot(p, `reflow-320-${label}`);
  };
  await check('home', `${BASE}/`);
  await check('sample', `${BASE}/sample`);
  await check('guided-demo', `${BASE}/sample`, async () => {
    await tap(p, null, '[data-scenario="S1"] [data-action="start-sample"]');
    await p.waitFor(`location.pathname.startsWith('/sample/run/')`);
    await sleep(2500);
  });
  const caseId = await p.eval<string>(`location.pathname.split('/').pop()`);
  await check('garage', `${BASE}/sample/garage/${caseId}`);
  await check('customer', `${BASE}/sample/customer`);
  await check('verify', `${BASE}/verify`);
  const g = await newPage('reflow-garage', 320, 720);
  await check.call(null, 'garage-list', `${BASE}/garage`);
  void g;
});

// =====================================================================================================
await part('controls', async () => {
  const P = 'controls';
  for (const theme of ['light', 'dark'] as const) {
    const p = await newPage(`controls-${theme}`, 1280, 800, theme);
    await p.goto(`${BASE}/sample`);
    await tap(p, null, '[data-scenario="S1"] [data-action="start-sample"]');
    await p.waitFor(`location.pathname.startsWith('/sample/run/')`);
    const caseId = await p.eval<string>(`location.pathname.split('/').pop()`);
    for (const [label, url, group] of [
      ['customer', `${BASE}/sample/customer`, 'Screen language'],
      ['garage', `/garage-standalone`, 'Display language'],
    ] as const) {
      await p.goto(label === 'customer' ? url : `${BASE}/sample/garage/${caseId}`);
      await sleep(1200);
      const sel = label === 'garage' ? `.ws-bar [aria-label="${group}"]` : `[aria-label="${group}"]`;
      const contrast = await p.eval<Array<{ state: string; ratio: number }>>(`(() => {
        const lum = (c) => { const m = c.match(/\\d+(\\.\\d+)?/g).map(Number); const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); };
        const bgOf = (el) => { let e = el; while (e) { const b = getComputedStyle(e).backgroundColor; if (b && !/rgba\\(\\d+, \\d+, \\d+, 0\\)|transparent/.test(b)) return b; e = e.parentElement; } return 'rgb(255,255,255)'; };
        const ratio = (el) => { const a = lum(getComputedStyle(el).color), b = lum(bgOf(el)); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); };
        const g = document.querySelector(${JSON.stringify(sel)});
        return [...g.querySelectorAll('button')].map((b) => ({ state: b.getAttribute('aria-checked') === 'true' ? 'selected' : 'unselected', ratio: Math.round(ratio(b) * 100) / 100 }));
      })()`);
      ok(P, contrast.every((c) => c.ratio >= 4.5), `${label} language control (${theme}): selected and unselected text >= 4.5:1`, contrast);
      const box = await p.eval<{ x: number; y: number; width: number; height: number }>(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: Math.max(0, r.left - 8), y: Math.max(0, r.top - 8), width: r.width + 16, height: r.height + 16 }; })()`);
      writeFileSync(path.join(OUT, `b8-controls-${label}-${theme}-rest.png`), await p.screenshot(box));
      const b2 = await p.eval<{ x: number; y: number }>(`(() => { const r = document.querySelector(${JSON.stringify(sel)} + ' button:nth-child(2)').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
      await p.cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x: b2.x, y: b2.y });
      await sleep(300);
      writeFileSync(path.join(OUT, `b8-controls-${label}-${theme}-hover.png`), await p.screenshot(box));
      await p.cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5 });
      await p.eval(`document.querySelector(${JSON.stringify(sel)} + ' button:nth-child(2)').focus()`);
      await p.cmd('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
      await p.cmd('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
      await sleep(300);
      const focusRing = await p.eval<string>(`(() => { const s = getComputedStyle(document.activeElement); return s.outlineStyle !== 'none' ? 'outline ' + s.outlineStyle : s.boxShadow; })()`);
      writeFileSync(path.join(OUT, `b8-controls-${label}-${theme}-focus.png`), await p.screenshot(box));
      ok(P, /outline (solid|auto)|rgb/.test(focusRing) && focusRing !== 'none', `${label} language control (${theme}): keyboard focus shows a visible ring`, focusRing);
      const barSel = label === 'garage' ? '.ws-bar' : '.appbar';
      const bar = await p.eval<string>(`getComputedStyle(document.querySelector(${JSON.stringify(barSel)})).backgroundColor`);
      ok(P, !/rgba\(.*, 0\.\d+\)/.test(bar) && !/, 0\)$/.test(bar), `${label} (${theme}): the sticky bar is opaque (${bar})`, bar);
      const blur = await p.eval<string>(`getComputedStyle(document.querySelector(${JSON.stringify(barSel)})).backdropFilter`);
      ok(P, !blur || blur === 'none', `${label} (${theme}): no translucent blur behind the controls`, blur);
      await axe(p, `controls-${label}`, 'page', theme);
    }
  }
  // Phones: the System / Light / Dark choice stays reachable (0.6).
  const p = await newPage('theme-phone', 390, 800);
  // B9: framed demo panes have no theme control (one global theme); the phone-width menu is in every top-level app bar.
  await p.goto(`${BASE}/`);
  await sleep(1200);
  await tap(p, null, '.theme-menu > summary', 'theme menu');
  const vis = await p.eval<boolean>(`!![...document.querySelectorAll('.theme-menu [data-theme-choice="dark"]')].find((e) => e.getClientRects().length)`);
  ok('controls', vis, '390 px: the theme menu opens and offers System / Light / Dark next to the language toggle');
  await shot(p, 'theme-menu-390');
  await tap(p, null, '.theme-menu [data-theme-choice="dark"]', 'Dark');
  const dark = await p.eval<string>(`document.documentElement.dataset.theme ?? ''`);
  ok('controls', dark === 'dark', '390 px: choosing Dark from the menu applies it', dark);
});

// =====================================================================================================
await part('voice', async () => {
  const P = 'voice';
  for (const [label, local, expect] of [
    ['non-local Hindi voice', false, false],
    ['local Hindi voice', true, true],
  ] as const) {
    const p = await newPage(`voice-${local}`, 1280, 800);
    await p.cmd('Page.addScriptToEvaluateOnNewDocument', {
      source: `(() => { const v = [{ lang: 'hi-IN', name: 'Stub Hindi', voiceURI: 'stub', localService: ${local}, default: false }]; const fake = { getVoices: () => v, speak: () => {}, cancel: () => {}, addEventListener: () => {}, removeEventListener: () => {} }; Object.defineProperty(window, 'speechSynthesis', { value: fake, configurable: true }); })();`,
    });
    const before = offOrigin.length;
    await p.goto(`${BASE}/sample`);
    await tap(p, null, '[data-scenario="S1"] [data-action="start-sample"]');
    await p.waitFor(`location.pathname.startsWith('/sample/run/')`);
    await p.waitFor(inPane('garage', `!!d.querySelector('[data-sample="use-clip"]')`) + ' === true', 15000);
    await tap(p, 'garage', '[data-sample="use-clip"]');
    await p.waitFor(inPane('garage', `!!d.querySelector('[data-action="use-transcript"]')`) + ' === true', 15000);
    await tap(p, 'garage', '[data-action="use-transcript"]');
    await sleep(800);
    for (let i = 0; i < 6 && (await paneHas(p, 'garage', '[data-action="accept-finding"]')); i += 1) await tap(p, 'garage', '[data-action="accept-finding"]');
    await tap(p, 'garage', '[data-action="send"]');
    await p.waitFor(inPane('customer', `!!d.querySelector('[data-sample-audio="absent"], .item-row .audio-control')`) + ' === true', 15000);
    await sleep(800);
    const has = await paneHas(p, 'customer', '[data-action="browser-voice"]');
    const audioPresent = await paneHas(p, 'customer', '.item-row .audio-control');
    if (audioPresent) ok(P, true, `${label}: this copy has recorded Bulbul audio, so the browser voice is not needed (button only appears without audio)`);
    else ok(P, has === expect, `${label}: the "device voice" button is ${expect ? 'offered' : 'never offered'}`, has);
    ok(P, offOrigin.length === before, `${label}: zero off-origin requests with the feature present`, offOrigin.slice(before));
  }
});

// =====================================================================================================
await part('touch', async () => {
  const P = 'touch';
  const p = await newPage('touch', 390, 844);
  await p.goto(`${BASE}/sample`);
  await tap(p, null, '[data-scenario="S1"] [data-action="start-sample"]');
  await p.waitFor(`location.pathname.startsWith('/sample/run/')`);
  const caseId = await p.eval<string>(`location.pathname.split('/').pop()`);
  const measure = (min: number) => `(() => [...document.querySelectorAll('button, a.button, input:not([type=hidden]), select, summary, [role=radio], [role=tab]')].filter((e) => e.getClientRects().length && !e.closest('.sr-only') && !e.closest('[hidden]')).map((e) => { const r = e.getBoundingClientRect(); return { t: (e.innerText || e.getAttribute('aria-label') || e.type || e.tagName).trim().slice(0, 40), h: Math.round(r.height), w: Math.round(r.width) }; }).filter((x) => x.h < ${min} || x.w < ${min}))()`;
  await p.goto(`${BASE}/sample/customer`);
  await sleep(1200);
  const smallC = await p.eval<Array<{ t: string; h: number; w: number }>>(measure(48));
  ok(P, smallC.length === 0, 'customer phone (390 px): every control is at least 48 px', smallC);
  await p.size(1280, 800);
  await p.goto(`${BASE}/sample/garage/${caseId}`);
  await sleep(1200);
  const smallG = await p.eval<Array<{ t: string; h: number; w: number }>>(measure(40));
  ok(P, smallG.length === 0, 'mechanic workspace: every control is at least 40 px', smallG);
});

// =====================================================================================================
await part('keyboard', async () => {
  // The confirm flow by keyboard: Tab to the green Confirm, visible focus ring, Enter is the deliberate act.
  const P = 'keyboard';
  const p = await newPage('keyboard', 1280, 800);
  await p.goto(`${BASE}/sample`);
  await tap(p, null, '[data-scenario="S2"] [data-action="start-sample"]');
  await p.waitFor(`location.pathname.startsWith('/sample/run/')`);
  await p.waitFor(inPane('garage', `!!d.querySelector('[data-sample="use-clip"]')`) + ' === true', 15000);
  await tap(p, 'garage', '[data-sample="use-clip"]');
  await p.waitFor(inPane('garage', `!!d.querySelector('[data-action="use-transcript"]')`) + ' === true', 15000);
  await tap(p, 'garage', '[data-action="use-transcript"]');
  await sleep(800);
  for (let i = 0; i < 6 && (await paneHas(p, 'garage', '[data-action="accept-finding"]')); i += 1) await tap(p, 'garage', '[data-action="accept-finding"]');
  while (await paneHas(p, 'garage', '[data-guide-target="dismiss-finding"]')) await tap(p, 'garage', '[data-guide-target="dismiss-finding"]');
  await tap(p, 'garage', '[data-action="send"]');
  await sleep(1200);
  await p.goto(`${BASE}/sample/customer`);
  await p.waitFor(`!!document.querySelector('[data-action="choose"]')`);
  const pressTab = async () => {
    await p.cmd('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    await p.cmd('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    await sleep(60);
  };
  const pressKey = async (key: string, code: string, vk: number) => {
    await p.cmd('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: vk, ...(key === 'Enter' ? { text: '\r' } : key === ' ' ? { text: ' ' } : {}) });
    await p.cmd('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk });
    await sleep(400);
  };
  const tabTo = async (sel: string, max = 80) => {
    for (let i = 0; i < max; i += 1) {
      await pressTab();
      if (await p.eval<boolean>(`document.activeElement && document.activeElement.matches(${JSON.stringify(sel)})`)) return true;
    }
    return false;
  };
  ok(P, await tabTo('[data-action="choose"]'), 'Tab reaches "Choose the work"');
  await pressKey('Enter', 'Enter', 13);
  ok(P, await tabTo('[data-guide-target="choose-items"] input[type=checkbox]'), 'Tab reaches the first item checkbox');
  await pressKey(' ', 'Space', 32);
  ok(P, await tabTo('[data-action="review"]'), 'Tab reaches Review');
  await pressKey('Enter', 'Enter', 13);
  await p.waitFor(`!!document.querySelector('button.confirm[data-selection]:not([disabled])')`, 10000);
  ok(P, await tabTo('button.confirm[data-selection]'), 'Tab reaches the green Confirm');
  const ring = await p.eval<{ style: string; shadow: string }>(`({ style: getComputedStyle(document.activeElement).outlineStyle, shadow: getComputedStyle(document.activeElement).boxShadow })`);
  ok(P, ring.style !== 'none' || (ring.shadow !== 'none' && /rgb/.test(ring.shadow)), 'the focused Confirm shows a visible focus ring', ring);
  await shot(p, 'keyboard-confirm-focus');
  await pressKey('Enter', 'Enter', 13);
  await p.waitFor(`document.querySelector('main[data-customer-step]')?.getAttribute('data-customer-step') === 'done'`, 10000);
  ok(P, true, 'Enter on the focused Confirm confirms (the customer\'s own deliberate act)');
});

// =====================================================================================================
await part('phone', async () => {
  // Task 4 / criterion 4: the customer app on its own at phone widths, in every state, with mobile emulation (an
  // overflowing page would make the phone zoom out). Sticky total + primary action; targets >= 48 px.
  const P = 'phone';
  const p = await newPage('phone', 1280, 800);
  await p.goto(`${BASE}/sample`);
  await tap(p, null, '[data-scenario="S1"] [data-action="start-sample"]');
  await p.waitFor(`location.pathname.startsWith('/sample/run/')`);
  const id = await p.eval<string>(`location.pathname.split('/').pop()`);
  const api = (js: string) => p.eval(`(async () => { const id = ${JSON.stringify(id)}; const post = (u, b, m = 'POST') => fetch(u, { method: m, headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }).then((r) => r.json()); const cid = () => crypto.randomUUID(); ${js} })()`);
  await api(`const t = await post('/api/cases/' + id + '/sample/clip', { clip_id: 'a1-findings', command_id: 'p1' }); let v = (await post('/api/cases/' + id + '/turns', { command_id: cid(), text: t.transcript, draft_id: 'p1' })).view; for (const f of v.findings) v = (await post('/api/cases/' + id + '/findings/accept', { command_id: cid(), finding_id: f.finding_id })).view; await post('/api/cases/' + id + '/send', { command_id: cid() }); return true;`);
  const states: Array<{ name: string; setup: () => Promise<void> }> = [
    { name: 'items', setup: async () => {} },
    { name: 'budget', setup: async () => void (await p.eval(`document.querySelector('[data-action="budget"]').click()`)) },
    { name: 'choose', setup: async () => void (await p.eval(`(document.querySelector('[data-action="choose"]').click(), document.querySelector('[data-guide-target="choose-items"] input[type=checkbox]')?.click())`)) },
    { name: 'review', setup: async () => void (await api(`const v = (await (await fetch('/api/me')).json()).view; await post('/api/me/selection', { command_id: cid(), item_ids: v.items.filter((i) => i.key !== 'horn').map((i) => i.item_id), deferred_item_ids: [], basis: 'taps' }); return true;`)) },
    { name: 'done', setup: async () => void (await api(`const v = (await (await fetch('/api/me')).json()).view; await post('/api/me/confirm', { command_id: cid(), selection_id: v.selection.selection_id, expected_total_paise: v.selection.total_paise }); return true;`)) },
    { name: 'reauth', setup: async () => void (await api(`const m = (await (await fetch('/api/cases/' + id)).json()).view; const b = m.items.find((i) => i.key === 'brake_pad_set'); await post('/api/cases/' + id + '/items/' + b.item_id, { command_id: cid(), unit_price_paise: 48000 }, 'PATCH'); return true;`)) },
    { name: 'receipt', setup: async () => void (await p.eval(`document.querySelector('[data-action="topbar-receipt"]').click()`)) },
  ];
  for (const st of states) {
    for (const w of [320, 390, 430]) {
      await p.cmd('Emulation.setDeviceMetricsOverride', { width: w, height: 844, deviceScaleFactor: 2, mobile: true });
      if (w === 320) {
        await p.goto(`${BASE}/sample/customer`);
        await sleep(1200);
        await st.setup();
        await sleep(1500);
      } else await sleep(500);
      const m = await p.eval<{ iw: number; sw: number; step: string; small: string[]; stickyOk: boolean | null }>(`(() => {
        const vis = (e) => { const r = e.getBoundingClientRect(); return r.bottom <= innerHeight + 1 && r.top >= 0 && r.width > 0; };
        const step = document.querySelector('main[data-customer-step]')?.dataset.customerStep ?? '';
        const primary = step === 'review' ? document.querySelector('button.confirm') : step === 'choose' ? document.querySelector('[data-action="review"]') : null;
        const small = [...document.querySelectorAll('button, a.button, input:not([type=hidden]), summary, [role=radio]')].filter((e) => e.getClientRects().length && !e.closest('.sr-only, [hidden], .prov, .debug-overlay') && getComputedStyle(e).visibility !== 'hidden').filter((e) => { const r = e.getBoundingClientRect(); return r.height < 47.5 && !(e.type === 'checkbox'); }).map((e) => (e.innerText || e.getAttribute('aria-label') || e.type || '').trim().slice(0, 30) + ' ' + Math.round(e.getBoundingClientRect().height));
        return { iw: innerWidth, sw: document.documentElement.scrollWidth, step, small: small.slice(0, 8), stickyOk: primary ? vis(primary) : null };
      })()`);
      ok(P, m.iw === w && m.sw <= w, `${st.name} @ ${w}px: no zoom-out, no horizontal scroll (step ${m.step})`, m);
      if (m.stickyOk !== null) ok(P, m.stickyOk, `${st.name} @ ${w}px: the primary action (${m.step === 'review' ? 'Confirm' : 'Review with the total'}) is on screen without scrolling`, m);
      if (w === 390) ok(P, m.small.length === 0, `${st.name} @ 390px: customer controls at least 48 px tall`, m.small);
      if (w === 390) await shot(p, `phone-${st.name}-390`);
    }
  }
});

// =====================================================================================================
await part('home', async () => {
  const P = 'home';
  for (const theme of ['light', 'dark'] as const) {
    for (const [w, h] of [
      [1440, 900],
      [1280, 800],
      [390, 844],
      [320, 720],
    ] as const) {
      const p = await newPage(`home-${theme}-${w}`, w, h, theme);
      await p.goto(`${BASE}/`);
      await sleep(1500);
      const m = await p.eval<{ eyebrow: string; h1: string; cta: string; keychip: boolean; sw: number; iw: number; live: boolean }>(`({
        eyebrow: document.querySelector('.hero-eyebrow')?.textContent ?? '',
        h1: document.querySelector('#hero-title')?.textContent ?? '',
        cta: document.querySelector('.hero-ctas .button.primary')?.textContent ?? '',
        keychip: /key not set/i.test(document.querySelector('.hero')?.innerText ?? ''),
        sw: document.documentElement.scrollWidth, iw: innerWidth,
        live: !!document.querySelector('[data-action="open-live"]'),
      })`);
      if (w === 1440 && theme === 'light') {
        ok(P, m.eyebrow === "An explicit-consent protocol for India's two-wheeler garages", 'eyebrow copy (B9)', m.eyebrow);
        ok(P, m.h1 === 'India runs on two wheels. Repair conversations need to work both ways.', 'headline copy (B9)', m.h1);
        ok(P, /Explore the demo/.test(m.cta) && !/guided/i.test(m.cta), 'primary CTA is "Explore the demo"', m.cta);
        ok(P, !m.keychip, 'no "key not set" chip in the hero');
        ok(P, !m.live, 'no "Open live workspace" without GL_LIVE_DEMO_URL');
      }
      ok(P, m.sw <= m.iw, `${w}px ${theme}: no horizontal scroll`, m);
      await shot(p, `home-${theme}-${w}`);
      if (w === 1440) writeFileSync(path.join(OUT, `b8-hero-after-desktop-${theme}.png`), await p.screenshot());
      if (w === 390) writeFileSync(path.join(OUT, `b8-hero-after-phone-${theme}.png`), await p.screenshot());
      if (w === 1440 || w === 320) await axe(p, `home-${w}`, 'page', theme);
    }
  }
  // The two hero compositions explored (rendered from /design, GL_DESIGN=1).
  for (const theme of ['light', 'dark'] as const) {
    const p = await newPage(`hero-options-${theme}`, 1280, 900, theme);
    await p.goto(`${BASE}/design`);
    await sleep(1200);
    for (const v of ['flow', 'overlap'] as const) {
      const box = await p.eval<{ x: number; y: number; width: number; height: number } | null>(`(() => { const e = document.querySelector('[data-hero-option="${v}"]'); if (!e) return null; e.scrollIntoView(); const r = e.getBoundingClientRect(); return { x: r.left, y: r.top + scrollY, width: r.width, height: r.height }; })()`);
      ok(P, !!box, `hero option ${v} rendered in /design (${theme})`);
      if (box) writeFileSync(path.join(OUT, `b8-hero-options-${v}-${theme}.png`), await p.screenshot(box));
    }
  }
});

// =====================================================================================================
await part('reach', async () => {
  // Criterion 12: garage workspace at 1280x720, standalone: what each feature needs (tab clicks, page scrolls).
  const P = 'reach';
  const p = await newPage('reach', 1470, 730);
  await p.goto(`${BASE}/sample`);
  await tap(p, null, '[data-scenario="S1"] [data-action="start-sample"]');
  await p.waitFor(`location.pathname.startsWith('/sample/run/')`);
  const caseId = await p.eval<string>(`location.pathname.split('/').pop()`);
  await p.goto(`${BASE}/sample/garage/${caseId}`);
  await sleep(1500);
  const probe = async (name: string, sel: string, tabSel: string | null) => {
    const r = await p.eval<{ found: boolean; top: number; vh: number } | null>(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(sel)})].find((x) => x.getClientRects().length); if (!e) return null; const r = e.getBoundingClientRect(); return { found: true, top: Math.round(r.top + scrollY), vh: innerHeight }; })()`);
    const scrolls = r ? Math.max(0, Math.ceil((r.top + 40 - r.vh) / (r.vh * 0.8))) : null;
    return { name, clicks: tabSel ? 1 : 0, scrolls, visible: !!r };
  };
  const rows = [];
  rows.push(await probe('record (mic)', '[data-guide-target="record-findings"]', null));
  rows.push(await probe('type instead', '[data-guide-target="type-findings"]', null));
  rows.push(await probe('recorded clip (play + use)', '[data-guide-target="use-clip"]', null));
  await p.eval(`document.querySelector('[data-sample="use-clip"]').click()`);
  await p.waitFor(`!!document.querySelector('[data-action="use-transcript"]')`, 15000);
  rows.push(await probe('transcript review', '[data-guide-target="transcript-findings"]', null));
  await p.eval(`document.querySelector('[data-action="use-transcript"]').click()`);
  await p.waitFor(`!!document.querySelector('[data-action="accept-finding"]')`, 15000);
  rows.push(await probe('finding decisions (Accept/Edit/Dismiss)', '[data-action="accept-finding"]', null));
  // B9: in the wide workspace every module is open in one of two columns (no tab clicks); scrolls are per column.
  const colProbe = async (name: string, sel: string) => {
    const r = await p.eval<{ top: number; colTop: number; colH: number } | null>(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(sel)})].find((x) => x.getClientRects().length); if (!e) return null; const col = e.closest('.ws-col'); const r = e.getBoundingClientRect(); const c = col.getBoundingClientRect(); return { top: Math.round(r.top - c.top + col.scrollTop), colTop: Math.round(c.top), colH: Math.round(c.height) }; })()`);
    return { name, clicks: 0, scrolls: r ? Math.max(0, Math.ceil((r.top + 40 - r.colH) / (r.colH * 0.8))) : null, visible: !!r };
  };
  rows.push(await colProbe('customer link (create/regenerate/revoke)', '[data-guide-target="link-module"]'));
  rows.push(await colProbe('session facts (lifetime, retention)', '.ws-facts'));
  rows.push(await colProbe('questions and answers', '[data-guide-target="questions"]'));
  rows.push(await colProbe('add a repair item', '[data-guide-target="add-item"]'));
  rows.push(await colProbe('voice notes', '[data-guide-target="voice-notes"]'));
  rows.push(await colProbe('conversation log', '[data-guide-target="log"]'));
  rows.push(await probe('decision summary (sent, selection, authorised)', '[data-guide-target="decision-summary"]', null));
  // B9: record/type, the voice note, findings and "Add a repair item" must be on screen with no scroll; every other
  // module is open by default and reachable by scrolling its own column (counts reported as measured).
  const strict = ['record (mic)', 'type instead', 'recorded clip (play + use)', 'add a repair item'];
  for (const r of rows) ok(P, r.visible && r.clicks <= 1 && (strict.includes(r.name) ? r.scrolls === 0 : (r.scrolls ?? 99) <= 8), `${r.name}: ${r.clicks} tab click(s), ${r.scrolls} scroll(s) in its column at 1470x730${strict.includes(r.name) ? ' (must be 0)' : ' (open by default)'}`, r);
  results.push({ part: P, check: 'table', pass: true, detail: rows });
});

writeFileSync(path.join(OUT, 'b8-axe.json'), `${JSON.stringify(axeRows, null, 2)}\n`);
const seriousTotal = axeRows.reduce((s, r) => s + r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').length, 0);
const anyTotal = axeRows.reduce((s, r) => s + r.violations.length, 0);
ok('axe', seriousTotal === 0, `axe: ${axeRows.length} audits (${axeRows.filter((r) => r.theme === 'light').length} light, ${axeRows.filter((r) => r.theme === 'dark').length} dark); serious/critical: ${seriousTotal}; all violations: ${anyTotal}`);
ok('offline', offOrigin.length === 0, `zero off-origin requests (${offOrigin.length})`, offOrigin.slice(0, 5));
const health = (await (await fetch(`${BASE}/api/health`)).json()) as { outbound_requests_blocked?: number; mode?: string };
ok('offline', (health.outbound_requests_blocked ?? 0) === 0, `server blocked 0 outbound requests (mode ${health.mode})`, health);
writeFileSync('results/b8-check.json', `${JSON.stringify({ at: new Date().toISOString(), base: BASE, only: ONLY, failures, results, bilingual: auditLog, axe: { audits: axeRows.length, serious: seriousTotal, all: anyTotal }, off_origin: offOrigin }, null, 2)}\n`);
chrome.close();
console.log(failures === 0 ? `B8 CHECK PASSED (${results.length} checks)` : `B8 CHECK FAILED (${failures} of ${results.length})`);
process.exit(failures === 0 ? 0 : 1);
