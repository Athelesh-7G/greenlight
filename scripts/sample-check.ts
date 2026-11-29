// B6 Task 10: Sample mode in a real (headless) browser, against a RUNNING app (local server or the fresh-clone
// container). One fresh browser context: both session cookies live side by side and both panes work at once.
// S1 end to end through the step strip (record clip -> findings -> send -> question -> answer -> preview -> send ->
// budget -> selection -> confirm -> price edit -> re-confirm -> receipt -> /verify -> tamper -> INVALID), with
// provenance chips asserted at each stage; then S2, S3, S4 and GATE smoke runs. Screenshots go to
// docs/screens/sample-*.png and axe-core runs on every captured screen (parent page and both panes).
// Zero outbound Sarvam requests: /api/health must report outbound_requests_blocked 0 at the end (sample mode).
// Run: node scripts/sample-check.ts [base]   (default http://localhost:3000)
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Chrome, sleep, type Page } from './lib/cdp.ts';

const BASE = process.argv[2] ?? 'http://localhost:3000';
const OUT = 'docs/screens';
const AXE = readFileSync('node_modules/axe-core/axe.min.js', 'utf8');
mkdirSync(OUT, { recursive: true });
let n = 0;
const ok = (cond: unknown, what: string) => {
  n += 1;
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${n}. ${what}`);
  if (!cond) throw new Error(what);
};
const G = `document.querySelector('iframe[title^="Selvam"]')`;
const C = `document.querySelector('iframe[title^="Deepak"]')`;
const inPane = (frame: string, expr: string) => `(() => { const d = ${frame}?.contentDocument; if (!d || !d.body) return null; return (${expr}); })()`;
const paneText = (p: Page, frame: string) => p.eval<string>(inPane(frame, 'd.body.innerText')).then((t) => t ?? '');

interface AxeRow {
  screen: string;
  frame: string;
  violations: Array<{ id: string; impact: string; nodes: number; targets: string[] }>;
}
const axe: AxeRow[] = [];
async function runAxe(p: Page, screen: string, frame: 'page' | 'garage' | 'customer') {
  const run = `axe.run(document, { resultTypes: ['violations'], iframes: false }).then((r) => r.violations.map((x) => ({ id: x.id, impact: x.impact, nodes: x.nodes.length, targets: x.nodes.slice(0, 4).map((q) => String(q.target)) })))`;
  const v =
    frame === 'page'
      ? (await p.eval(`window.axe ? true : (eval(${JSON.stringify(AXE)}), true)`), await p.eval<AxeRow['violations']>(run))
      : await p.evalInFrame<AxeRow['violations']>(frame === 'garage' ? '/sample/garage/' : '/sample/customer', `${AXE}\n;${run}`);
  axe.push({ screen, frame, violations: v });
  console.log(`     axe ${screen} [${frame}]: ${v.length} violation(s)${v.length ? ` -> ${v.map((x) => `${x.id}/${x.impact}(${x.nodes}) ${x.targets.join(' ')}`).join('; ')}` : ''}`);
}
async function shot(p: Page, name: string, frames: Array<'page' | 'garage' | 'customer'> = ['page']) {
  const file = `sample-${name}.png`;
  writeFileSync(path.join(OUT, file), await p.screenshot());
  for (const f of frames) await runAxe(p, file, f);
}

/** Press "Do this step" until the given step is done (or the strip is finished). */
async function runUntil(p: Page, stepId: string | null, maxPresses = 40): Promise<void> {
  for (let i = 0; i < maxPresses; i += 1) {
    const state = await p.eval<{ done: Record<string, string>; label: string; disabled: boolean }>(`(() => ({
      paused: !!document.querySelector('[data-action="strip-override"]'),
      done: Object.fromEntries([...document.querySelectorAll('.sample-strip li')].map((l) => [l.dataset.step, l.dataset.done])),
      label: document.querySelector('[data-action="do-step"]')?.textContent ?? '',
      disabled: !document.querySelector('[data-action="do-step"]') || !!document.querySelector('[data-action="do-step"]')?.disabled,
    }))()`);
    if (stepId ? state.done[stepId] === 'yes' : Object.values(state.done).every((d) => d === 'yes')) return;
    // B6b: at a meaning-check warning the strip stops; the judge decides. Here the "judge" presses the override.
    if (await p.eval<boolean>(`!!document.querySelector('[data-action="strip-override"]')`)) {
      console.log('     strip: (paused at the meaning-check warning) judge presses "Selvam checks it and sends anyway"');
      await p.click('[data-action="strip-override"]');
      await sleep(1800);
      continue;
    }
    if (state.disabled) {
      await sleep(700);
      continue;
    }
    console.log(`     strip: ${state.label}`);
    await p.click('[data-action="do-step"]');
    await sleep(1400);
  }
  throw new Error(`step ${stepId ?? 'all'} did not finish`);
}

/** One press of "Do this step", waiting (up to 15 s) while it is disabled because the app is still working. */
async function press(p: Page) {
  await p.waitFor(`document.querySelector('[data-action="do-step"]') && !document.querySelector('[data-action="do-step"]').disabled`, 15000);
  await p.click('[data-action="do-step"]');
  await sleep(1500);
}

async function start(p: Page, scenario: string) {
  await p.goto(`${BASE}/sample`);
  await p.waitFor(`document.querySelector('[data-scenario="${scenario}"] [data-action="start-sample"]')`);
  await p.eval(`document.querySelector('[data-scenario="${scenario}"] [data-action="start-sample"]').click()`);
  await p.waitFor(`location.pathname.startsWith('/sample/run/')`);
  await p.waitFor(inPane(G, `d.querySelector('[data-composer="findings"]')`));
  await p.waitFor(inPane(C, `d.querySelector('.page.customer')`));
}

const chrome = new Chrome(9363);
const t0 = Date.now();
try {
  await chrome.connect();
  const health0 = (await (await fetch(`${BASE}/api/health`)).json()) as { mode: string; outbound_requests_blocked?: number };
  ok(health0.mode === 'sample', `server runs in sample mode (${JSON.stringify(health0)})`);
  const p = await chrome.page('judge');
  await p.size(1440, 900);

  // Home and picker.
  await p.goto(`${BASE}/`);
  await p.waitFor(`document.body.innerText.includes('Try it now (no key needed)')`);
  ok(true, 'home shows "Try it now (no key needed)"');
  await shot(p, 'home-1440');
  await p.goto(`${BASE}/sample`);
  await p.waitFor(`document.querySelectorAll('[data-scenario]').length === 5`);
  ok(true, 'picker lists S1, S2, S3, S4, GATE');
  await shot(p, 'picker-1440');

  // S1 end to end.
  await start(p, 'S1');
  const jar = await p.cookies();
  const g = jar.find((c) => c.name === 'gl_garage');
  const c = jar.find((x) => x.name === 'gl_customer');
  ok(g && c, 'both cookies (gl_garage, gl_customer) coexist in one browser context');
  ok(g!.httpOnly && c!.httpOnly && g!.path === '/' && c!.path === '/' && g!.sameSite === 'Lax' && c!.sameSite === 'Lax', `cookie attributes: HttpOnly, Path=/, SameSite=Lax, Secure=${g!.secure} (http), domain ${g!.domain}`);
  ok((await p.eval<string>(`document.querySelector('[data-banner="sample"]').textContent`)).includes("Sample mode: AI results are recorded real outputs; Greenlight's logic runs live here."), 'sample banner text');
  await shot(p, 's1-start-1440', ['page', 'garage', 'customer']);

  await runUntil(p, 'record');
  let gt = await paneText(p, G);
  ok(gt.includes('Recorded from Sarvam · Saaras v4'), 'garage: transcript chip "Recorded from Sarvam · Saaras v4"');
  ok(gt.includes('Recorded from Sarvam · Mayura v1') && gt.includes('Computed by Greenlight'), 'garage: reason chips "Recorded from Sarvam · Mayura v1" and "Computed by Greenlight"');
  await sleep(1800);
  let ct = await paneText(p, C);
  ok(ct.includes('Recorded from Sarvam · Mayura v1'), 'phone: reasons carry "Recorded from Sarvam · Mayura v1"');
  const audioHere = await p.eval<boolean>(inPane(C, `!!d.querySelector('.item-row .audio-control')`));
  ok(audioHere ? ct.includes('Recorded from Sarvam · Bulbul v4 Flash') : ct.includes('Hindi voice from Sarvam plays in Live mode and in the demo video'), `phone: audio ${audioHere ? 'present (recorded file in this copy): Bulbul chip' : 'absent (fresh clone): text + note'}`);
  await shot(p, 's1-sent-1440', ['page', 'garage', 'customer']);

  await runUntil(p, 'ask');
  await sleep(1500);
  ct = await paneText(p, C);
  ok(ct.includes('Synthetic customer voice'), 'phone: the question is labelled "Synthetic customer voice"');
  gt = await paneText(p, G);
  ok(gt.includes('Machine-translated from Hindi'), 'garage: the question arrived, machine-translated into Tamil');

  // The answer: the strip stops at the meaning check if it warns (it shows, never hides, the result).
  for (let i = 0; i < 6 && !(await p.eval<boolean>(inPane(G, `!!d.querySelector('[data-gate]')`))); i += 1) {
    await press(p);
  }
  const gate = await p.eval<string | null>(inPane(G, `d.querySelector('[data-gate]')?.dataset.gate ?? null`));
  ok(gate === 'warn' || gate === 'pass', `garage: answer preview with the meaning check (${gate}) on the recorded translation`);
  if (gate === 'warn') {
    // B6b Task 4: the strip pauses at the warning; nothing is sent until the judge presses the override button.
    await sleep(1500);
    const pause = await p.eval<{ caption: string; doStep: boolean; button: string; highlighted: boolean }>(`(() => ({
      caption: document.querySelector('[data-strip="override-pause"]')?.textContent ?? '',
      doStep: !!document.querySelector('[data-action="do-step"]'),
      button: document.querySelector('[data-action="strip-override"]')?.textContent ?? '',
      highlighted: !!${G}.contentDocument.querySelector('[data-gate="warn"].sample-highlight'),
    }))()`);
    ok(pause.caption.includes("Greenlight's check warns that the Hindi may not match the Tamil") && pause.button.includes('Selvam checks it and sends anyway (recorded as an override)') && !pause.doStep && pause.highlighted, 'S1: the strip PAUSES at the warning (highlighted, caption, explicit override button, no auto step)');
    await sleep(2500);
    const before = await p.eval<number>(`fetch('/api/cases/' + location.pathname.split('/').pop(), { credentials: 'same-origin' }).then((r) => r.json()).then((j) => j.view.questions[0].answers.length)`);
    ok(before === 0, 'S1: nothing was sent while paused (no automatic override)');
    await shot(p, 's1-answer-pause-1440', ['page', 'garage']);
    await p.click('[data-action="strip-override"]');
    await sleep(2000);
  } else {
    await shot(p, 's1-answer-preview-1440', ['page', 'garage']);
  }
  await runUntil(p, 'answer');
  await sleep(1500);
  ct = await paneText(p, C);
  ok(ct.includes("Selvam's answer") || ct.includes('सेल्वम का जवाब'), 'phone: the answer arrived, labelled machine-translated');

  await runUntil(p, 'choose');
  await sleep(1200);
  ct = await paneText(p, C);
  ok(ct.includes('Computed by Greenlight') && ct.includes('₹570'), 'phone: review of ₹570 with "Computed by Greenlight"');
  await shot(p, 's1-review-1440', ['page', 'customer']);
  await runUntil(p, 'confirm');
  const mv = await p.eval<{ total: number }>(`fetch('/api/cases/' + location.pathname.split('/').pop(), { credentials: 'same-origin' }).then((r) => r.json()).then((j) => ({ total: j.view.summary.total_paise }))`);
  ok(mv.total === 60000, `after the brake price change and the second confirm tap: authorised ₹${mv.total / 100} (expected ₹600)`);
  if (gate === 'warn') {
    const mc = await p.eval<string>(`fetch('/api/cases/' + location.pathname.split('/').pop() + '/receipt.json', { credentials: 'same-origin' }).then((r) => r.json()).then((j) => { const found = []; const walk = (o) => { if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) { if (k === 'meaning_check' && v && v.status) found.push(v.status); else walk(v); } }; walk(j); return found.join(',') || 'none'; })`);
    ok(mc.split(',').includes('override'), `S1: the judge's decision is in the record (ANSWER_SENT meaning_check: ${mc})`);
  }
  await shot(p, 's1-confirmed-1440', ['page', 'garage', 'customer']);
  await runUntil(p, 'receipt');
  await sleep(1500);
  ct = await paneText(p, C);
  ok(ct.includes('Computed by Greenlight') && /600/.test(ct), 'phone: Decision Receipt (computed) shows 600');
  await shot(p, 's1-receipt-1440', ['page', 'customer']);
  // Verify: the strip saves the record in this browser and opens /verify; we open that URL in this same tab.
  await p.eval(`window.open = (u) => { window.__opened = u; return null; }`);
  await runUntil(p, 'verify');
  ok((await p.eval<string>('window.__opened')) === '/verify?from=sample', 'strip opens /verify?from=sample');
  await p.goto(`${BASE}/verify?from=sample`);
  await p.waitFor(`document.querySelector('[data-verdict="VALID"]')`);
  ok(true, '/verify: the S1 record is VALID (checked in the browser)');
  await shot(p, 'verify-valid-1440');
  await p.click('[data-action="tamper"]');
  await p.waitFor(`document.querySelector('[data-verdict="INVALID"]')`);
  ok(true, '/verify: tampering one price makes it INVALID');
  await shot(p, 'verify-tampered-1440');

  // Narrow screen: one pane at a time with a toggle.
  await start(p, 'S1');
  await p.size(390, 844);
  await sleep(600);
  ok(await p.eval<boolean>(`getComputedStyle(document.querySelector('.pane-tabs')).display !== 'none' && getComputedStyle(document.querySelector('.pane-customer')).display === 'none'`), 'narrow screen: a toggle shows one pane at a time');
  await shot(p, 'run-390');
  await p.click('.pane-tabs button', 'Deepak');
  await sleep(500);
  await shot(p, 'run-390-phone', ['page', 'customer']);
  await p.size(1440, 900);

  // S2: the negation answer through the recorded Mayura result and the live meaning check.
  await start(p, 'S2');
  await runUntil(p, 'ask');
  for (let i = 0; i < 6 && !(await p.eval<boolean>(inPane(G, `!!d.querySelector('[data-gate]')`))); i += 1) {
    await press(p);
  }
  const s2gate = await p.eval<string>(inPane(G, `d.querySelector('[data-gate]').dataset.gate + ': ' + d.querySelector('.preview').innerText.slice(0, 400)`));
  ok(s2gate.startsWith('warn'), `S2 answer preview: ${s2gate.split('\n').slice(0, 1)} (the recorded "don't push" translation)`);
  // B6b Task 4 (pause): the strip stops at the warning and sends nothing until the judge presses the override button.
  await sleep(1500);
  const pause = await p.eval<{ caption: string; doStep: boolean; button: string; highlighted: boolean }>(`(() => ({
    caption: document.querySelector('[data-strip="override-pause"]')?.textContent ?? '',
    doStep: !!document.querySelector('[data-action="do-step"]'),
    button: document.querySelector('[data-action="strip-override"]')?.textContent ?? '',
    highlighted: !!${G}.contentDocument.querySelector('[data-gate="warn"].sample-highlight'),
  }))()`);
  ok(pause.caption.includes("Greenlight's check warns that the Hindi may not match the Tamil") && pause.button.includes('Selvam checks it and sends anyway (recorded as an override)') && !pause.doStep && pause.highlighted, 'S2: the strip PAUSES at the warning (highlighted, caption, explicit override button, no auto step)');
  await sleep(2500);
  const caseS2 = await p.eval<string>('location.pathname.split("/").pop()');
  ok((await p.eval<number>(`fetch('/api/cases/${caseS2}', { credentials: 'same-origin' }).then((r) => r.json()).then((j) => j.view.questions[0].answers.length)`)) === 0, 'S2: nothing was sent while paused (no automatic override)');
  await shot(p, 's2-answer-gate-1440', ['page', 'garage']);
  await runUntil(p, null);
  ok(true, 'S2: all eight steps done');
  const mcS2 = await p.eval<string>(`fetch('/api/cases/${caseS2}/receipt.json', { credentials: 'same-origin' }).then((r) => r.json()).then((j) => { const found = []; const walk = (o) => { if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) { if (k === 'meaning_check' && v && v.status) found.push(v.status); else walk(v); } }; walk(j); return found.join(',') || 'none'; })`);
  ok(mcS2.split(',').includes('override'), `S2: the judge's decision is in the record (ANSWER_SENT meaning_check: ${mcS2})`);

  // S3.
  await start(p, 'S3');
  await runUntil(p, 'record');
  gt = await paneText(p, G);
  ok(gt.includes('Front tyre') && gt.includes('Clutch cable') && gt.includes('Spark plug'), 'S3: tyre, clutch cable and spark plug extracted');
  await runUntil(p, null);
  ok(true, 'S3: all eight steps done');

  // S4: the unknown finding waits under Needs attention before anything can be sent.
  await start(p, 'S4');
  for (let i = 0; i < 8 && !(await p.eval<boolean>(inPane(G, `d.body.innerText.includes('Needs attention')`))); i += 1) {
    await press(p);
  }
  gt = await paneText(p, G);
  ok(gt.includes('Needs attention') && /oil leak|ஆயில் லீக்/.test(gt), 'S4: the oil leak is under Needs attention (not dropped, not priced)');
  await shot(p, 's4-needs-attention-1440', ['page', 'garage']);
  await runUntil(p, null);
  ok(true, 'S4: all steps done (no recorded answer: that step is skipped by the strip)');

  // GATE: the genuine recorded inversion, blocked by the meaning check.
  await start(p, 'GATE');
  await runUntil(p, 'ask');
  for (let i = 0; i < 6 && !(await p.eval<boolean>(inPane(G, `!!d.querySelector('[data-gate]')`))); i += 1) {
    await press(p);
  }
  const gateText = await p.eval<string>(inPane(G, `d.querySelector('.preview').innerText`));
  ok((await p.eval<string>(inPane(G, `d.querySelector('[data-gate]').dataset.gate`))) === 'warn' && gateText.includes('पहले ही'), 'GATE: the recorded "पहले ही" (already) inversion is blocked by the meaning check');
  ok((await p.eval<string>('document.body.innerText')).includes('It is not proof that the check catches every error'), 'GATE: the honest copy is shown');
  await sleep(1200);
  ok(await p.eval<boolean>(`!!document.querySelector('[data-action="strip-override"]') && !document.querySelector('[data-action="do-step"]')`), 'GATE: the strip pauses with the override button');
  await shot(p, 'gate-warn-1440', ['page', 'garage']);
  // B6b Task 4, no-warning run: Selvam rewords instead (the recorded simpler wording); the check passes and the strip
  // shows no override step at all.
  const clickPane = (sel: string) => p.eval<boolean>(inPane(G, `(() => { const e = d.querySelector('${sel}'); if (!e) return false; e.click(); return true; })()`));
  ok(await clickPane('[data-action="change-words"]'), 'GATE: Selvam presses "Change my words"');
  await sleep(600);
  ok(await clickPane('[data-composer="answer"] [data-action="discard"]'), 'GATE: discards the typed draft');
  await sleep(600);
  ok(await clickPane('[data-composer="answer"] [data-sample-text="gate-rephrase"]'), 'GATE: picks the recorded simpler wording (Tanglish)');
  await sleep(800);
  ok(await clickPane('[data-composer="answer"] [data-action="use-transcript"]'), 'GATE: checks the translation again');
  await p.waitFor(inPane(G, `d.querySelector('[data-gate="pass"]')`));
  await sleep(1500);
  const noPause = await p.eval<{ pause: boolean; label: string }>(`(() => ({ pause: !!document.querySelector('[data-action="strip-override"]'), label: document.querySelector('[data-action="do-step"]')?.textContent ?? '' }))()`);
  ok(!noPause.pause && noPause.label.includes('Send the answer'), `GATE reworded: the check passes and NO override step appears (strip offers "${noPause.label}")`);
  await shot(p, 'gate-pass-1440', ['page', 'garage']);
  await runUntil(p, 'answer');
  ok(true, 'GATE: the reworded answer was sent without an override');

  const health = (await (await fetch(`${BASE}/api/health`)).json()) as { outbound_requests_blocked?: number };
  ok(health.outbound_requests_blocked === 0, `zero outbound requests during the run (network guard count: ${health.outbound_requests_blocked})`);
  const bad = axe.filter((a) => a.violations.length > 0);
  writeFileSync(path.join(OUT, 'sample-axe.json'), `${JSON.stringify({ at: new Date().toISOString(), base: BASE, screens: axe }, null, 2)}\n`);
  ok(bad.length === 0, `axe-core: ${axe.length} screen/pane audits, ${bad.length} with violations (docs/screens/sample-axe.json)`);
  console.log(`SAMPLE CHECK PASSED (${n} checks, ${Math.round((Date.now() - t0) / 1000)} s)`);
} finally {
  chrome.close();
}
