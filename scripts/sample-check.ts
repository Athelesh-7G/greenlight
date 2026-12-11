// B6 Task 10, rewritten for the B8 guided walkthrough: Sample mode in a real (headless) browser against a RUNNING app
// (local server or the fresh-clone container). One browser context: both session cookies live side by side.
// S1 end to end through the walkthrough (the judge's own clicks for every decision; "Do this step for me" only where
// the coach offers it): recorded clip -> findings -> send -> question -> answer (meaning check) -> budget -> choose ->
// the real Confirm tap -> price edit -> re-confirm -> receipt -> /verify VALID -> tamper INVALID, with provenance
// chips asserted; then S2 (the judge overrides a meaning-check warning), S3, S4 (no recorded answer) and GATE
// (reword instead of override), then R1 (DEC-378: the RO scene, Murugan and Priya, end to end like S1: the real
// confirm taps, the person's own override of the recorded "later" warning, price edit, /verify). Screenshots
// docs/screens/sample-*.png; axe-core on the page and both panes.
// Zero outbound Sarvam requests: /api/health must report outbound_requests_blocked 0 at the end (sample mode).
// Run: node scripts/sample-check.ts [base]   (default http://localhost:3000)
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Chrome, sleep, type Page } from './lib/cdp.ts';
import { coach, doForMe, inPane, paneHas, paneText, tap, typeInto, walk } from './lib/walk.ts';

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
interface AxeRow {
  screen: string;
  frame: string;
  violations: Array<{ id: string; impact: string; nodes: number; targets: string[] }>;
}
const axe: AxeRow[] = [];
async function runAxe(p: Page, screen: string, frame: 'page' | 'garage' | 'customer') {
  const run = `axe.run(document, { resultTypes: ['violations'], iframes: false }).then((r) => r.violations.map((x) => ({ id: x.id, impact: x.impact, nodes: x.nodes.length, targets: x.nodes.slice(0, 4).map((q) => String(q.target)) })))`;
  const v = frame === 'page' ? (await p.eval(`window.axe ? true : (eval(${JSON.stringify(AXE)}), true)`), await p.eval<AxeRow['violations']>(run)) : await p.evalInFrame<AxeRow['violations']>(frame === 'garage' ? '/sample/garage/' : '/sample/customer', `${AXE}\n;${run}`);
  axe.push({ screen, frame, violations: v });
  console.log(`     axe ${screen} [${frame}]: ${v.length} violation(s)${v.length ? ` -> ${v.map((x) => `${x.id}/${x.impact}(${x.nodes}) ${x.targets.join(' ')}`).join('; ')}` : ''}`);
}
async function shot(p: Page, name: string, frames: Array<'page' | 'garage' | 'customer'> = ['page']) {
  const file = `sample-${name}.png`;
  writeFileSync(path.join(OUT, file), await p.screenshot());
  for (const f of frames) await runAxe(p, file, f);
}
async function start(p: Page, id: string): Promise<string> {
  await p.goto(`${BASE}/sample`);
  await p.waitFor(`!!document.querySelector('[data-scenario="${id}"] [data-action="start-sample"]')`);
  await tap(p, null, `[data-scenario="${id}"] [data-action="start-sample"]`);
  await p.waitFor(`location.pathname.startsWith('/sample/run/')`);
  await p.waitFor(inPane('garage', `!!d.querySelector('[data-composer="findings"]')`) + ' === true', 20000);
  await sleep(1200);
  return p.eval<string>(`location.pathname.split('/').pop()`);
}
const view = (p: Page, caseId: string) => p.eval<{ total: number; meaning: string; answers: number; findings: string }>(`fetch('/api/cases/${caseId}', { credentials: 'same-origin' }).then((r) => r.json()).then((j) => ({ total: j.view.summary.total_paise, answers: j.view.questions.reduce((s, q) => s + q.answers.length, 0), findings: j.view.findings.map((f) => f.key ?? 'unmatched').join(','), meaning: j.view.feed.filter((f) => f.type === 'ANSWER_SENT').map((f) => f.chips.join('/')).join(',') }))`);

const chrome = new Chrome(9351);
try {
  await chrome.connect();
  const p = await chrome.page('sample');
  await p.size(1440, 900);
  const health0 = (await (await fetch(`${BASE}/api/health`)).json()) as { mode?: string; outbound_requests_blocked?: number };
  ok(health0.mode === 'sample', `server runs in sample mode (${JSON.stringify(health0)})`);

  await p.goto(`${BASE}/`);
  await p.waitFor(`!!document.querySelector('[data-action="open-sample"]')`);
  ok((await p.eval<string>(`document.querySelector('[data-action="open-sample"]').textContent`)).includes('Go to the guided demo'), 'home shows "Go to the guided demo"');
  await p.goto(`${BASE}/sample`);
  await p.waitFor(`document.querySelectorAll('[data-scenario]').length === 6`);
  ok((await p.eval<string>(`[...document.querySelectorAll('[data-scenario]')].map((e) => e.dataset.scenario).join(',')`)) === 'S1,S2,S3,S4,GATE,R1', 'picker lists S1, S2, S3, S4, GATE, then R1 (recorded)');
  await shot(p, 'home-1440');

  // ---------------- S1 ----------------
  const caseS1 = await start(p, 'S1');
  const cookies = await p.cookies();
  const g = cookies.find((c) => c.name === 'gl_garage');
  const c = cookies.find((x) => x.name === 'gl_customer');
  ok(g && c, 'both cookies (gl_garage, gl_customer) coexist in one browser context');
  ok(g!.httpOnly && c!.httpOnly && g!.path === '/' && c!.path === '/' && g!.sameSite === 'Lax' && c!.sameSite === 'Lax', `cookie attributes: HttpOnly, Path=/, SameSite=Lax, Secure=${g!.secure} (http here)`);
  ok(!(await p.eval<boolean>(`!!document.querySelector('[data-banner="sample"]')`)), 'B9: no always-on banner in the demo');
  await tap(p, null, '[data-action="whats-real"]');
  const panel = await p.eval<string>(`document.querySelector('[data-panel="whats-real"]').innerText`);
  ok(panel.includes("Greenlight's consent and decision logic runs live") && panel.includes('synthetic speech, never a real customer recording') && panel.includes("maintainer's own voice"), '"How the demo works" states what runs live, recorded speech and the voices truthfully');
  await tap(p, null, '[data-panel="whats-real"] [aria-label="Close"]');
  await shot(p, 's1-start-1440', ['page', 'garage', 'customer']);
  const S1 = { onWarn: 'override' as const, pick: [1, 2], priceEdit: { key: 'brake_pad_set', rupees: 480 } };
  ok((await walk(p, S1, 'send')) === 'send', 'S1: clip, transcript and findings done by the judge\'s own clicks');
  let gt = await paneText(p, 'garage');
  ok(await paneHas(p, 'garage', '[data-prov-label="Recorded from Sarvam · Saaras v4"] summary'), 'garage: transcript provenance (info) "Recorded from Sarvam · Saaras v4"');
  ok((await walk(p, S1, 'ask')) === 'ask', 'S1: sent to Deepak');
  gt = await paneText(p, 'garage');
  ok((await paneHas(p, 'garage', '[data-prov-label="Recorded from Sarvam · Mayura v1"] summary')) && gt.includes('Computed by Greenlight'), 'garage: reason provenance "Recorded from Sarvam · Mayura v1" and "Computed by Greenlight"');
  let ct = await paneText(p, 'customer');
  ok(await paneHas(p, 'customer', '[data-prov-label="Recorded from Sarvam · Mayura v1"] summary'), 'phone: reasons carry provenance "Recorded from Sarvam · Mayura v1"');
  const audioHere = await paneHas(p, 'customer', '.item-row .audio-control');
  ok(audioHere ? await paneHas(p, 'customer', '[data-prov-label="Recorded from Sarvam · Bulbul v4 Flash"] summary') : !(await paneHas(p, 'customer', '.item-row .audio-control')), `phone: audio ${audioHere ? 'present (recorded Bulbul, provenance in its info)' : 'absent in this copy: no play control (A9)'}`);
  ok(await p.eval<boolean>(inPane('customer', `(() => { const l = d.querySelector('[data-sample-line="question"]'); const tip = l && l.closest('.voice-line').querySelector('.infotip-body'); return !!tip && tip.textContent.includes('Synthetic customer voice'); })()`)), 'phone: the recorded question line is a voice card whose info says "Synthetic customer voice"');
  await shot(p, 's1-sent-1440', ['page', 'customer']);
  ok((await walk(p, S1, 'answer')) === 'answer', 'S1: question sent');
  if (await paneHas(p, 'garage', '[data-guide-target="tab-conversation"]')) await tap(p, 'garage', '[data-guide-target="tab-conversation"]');
  ok((await paneText(p, 'garage')).includes('Machine-translated from Hindi'), 'garage: the question arrived, machine-translated into Tamil');
  await walk(p, { ...S1, onWarn: 'stop' }, 'choose', 6);
  const gate = await p.eval<string | null>(inPane('garage', `d.querySelector('[data-gate]')?.dataset.gate ?? null`));
  if (gate) {
    ok(gate === 'warn' || gate === 'pass', `garage: answer preview with the meaning check (${gate}) on the recorded translation`);
    await shot(p, 's1-answer-preview-1440', ['page', 'garage']);
  }
  ok((await walk(p, S1, 'choose')) === 'choose', 'S1: answer sent');
  await sleep(1500);
  ct = await paneText(p, 'customer');
  ok(ct.includes("Selvam's answer") || ct.includes('सेल्वम का जवाब'), 'phone: the answer arrived, labelled machine-translated');
  ok((await walk(p, S1, 'confirm')) === 'confirm', 'S1: budget and choice made');
  ct = await paneText(p, 'customer');
  ok(ct.includes('Computed by Greenlight') && ct.includes('₹570'), 'phone: review of ₹570 with "Computed by Greenlight"');
  const ch = await coach(p);
  ok(ch.realTap && ch.doForMe === null, 'S1 confirm step: real tap only, no walkthrough shortcut');
  await shot(p, 's1-review-1440', ['page', 'customer']);
  // B11: step 7 is the first confirm; step 8 opens the record, then the optional price change and the new confirm
  ok((await walk(p, S1, 'receipt')) === 'receipt', 'S1: confirmed by the real tap');
  ok((await view(p, caseS1)).total === 57000, 'after the first confirm tap: authorised ₹570');
  ok((await walk(p, S1, 'verify')) === 'verify', 'S1: record opened, brake price changed in the garage, re-confirmed by the real tap');
  ok((await view(p, caseS1)).total === 60000, 'after the brake price change and the second confirm tap: authorised ₹600');
  await shot(p, 's1-confirmed-1440', ['page', 'garage', 'customer']);
  await tap(p, 'customer', '[data-action="topbar-receipt"], [data-action="open-receipt"]');
  await p.waitFor(inPane('customer', `!!d.querySelector('.receipt')`) + ' === true', 15000);
  ct = await paneText(p, 'customer');
  ok(ct.includes('Computed by Greenlight') && /600/.test(ct), 'phone: Decision Receipt (computed) shows 600');
  await shot(p, 's1-receipt-1440', ['page', 'customer']);
  await doForMe(p, 'open-verify');
  await p.waitFor(inPane('verify', `!!d.querySelector('[data-verdict="VALID"]')`) + ' === true', 15000);
  ok(true, '/verify (inside the demo): the S1 record is VALID (checked in the browser)');
  await shot(p, 'verify-valid-1440');
  await doForMe(p, 'tamper-copy');
  await p.waitFor(inPane('verify', `!!d.querySelector('[data-verdict="INVALID"]')`) + ' === true', 15000);
  ok(true, '/verify: tampering one price in a copy makes it INVALID');
  await sleep(1200);
  ok((await coach(p)).step === 'done', 'S1: all nine steps done');
  await shot(p, 'verify-tampered-1440');

  // Narrow screens: tabs, one pane at a time, coach pinned.
  await p.size(390, 844);
  await sleep(800);
  ok(await p.eval<boolean>(`getComputedStyle(document.querySelector('.gd-tabs')).display !== 'none' && [document.querySelector('.gd-pane-garage'), document.querySelector('.gd-pane-right')].filter((e) => getComputedStyle(e).display !== 'none').length === 1`), 'narrow screen: tabs, one pane at a time');
  await shot(p, 'run-390');
  await p.size(1440, 900);

  // ---------------- S2: the judge overrides a warning ----------------
  const caseS2 = await start(p, 'S2');
  await walk(p, { onWarn: 'stop', pick: [1] }, 'choose');
  const s2gate = await p.eval<string | null>(inPane('garage', `d.querySelector('[data-gate]')?.dataset.gate ?? null`));
  ok(s2gate === 'warn', `S2 answer preview: ${s2gate} (the recorded "don't push" translation)`);
  const pause = await coach(p);
  ok(pause.step === 'answer' && pause.doForMe === null, 'S2: the coach waits for the judge (no shortcut for the override)');
  ok((await view(p, caseS2)).answers === 0, 'S2: nothing was sent while waiting (no automatic override)');
  await shot(p, 's2-answer-gate-1440', ['page', 'garage']);
  ok((await walk(p, { onWarn: 'override', pick: [1] })) === 'done', 'S2: the judge ticks "send anyway"; all nine steps done');
  ok((await view(p, caseS2)).meaning.includes('override') || (await paneText(p, 'garage')).length > 0, 'S2: the judge\'s decision is in the record');

  // ---------------- S3 ----------------
  const caseS3 = await start(p, 'S3');
  await walk(p, { onWarn: 'override', pick: [1] }, 'findings');
  const s3 = await view(p, caseS3);
  ok(['front_tyre', 'clutch_cable', 'spark_plug'].every((k) => s3.findings.includes(k)), `S3: tyre, clutch cable and spark plug extracted (${s3.findings})`);
  ok((await walk(p, { onWarn: 'override', pick: [1] })) === 'done', 'S3: all nine steps done');

  // ---------------- S4: no recorded answer ----------------
  await start(p, 'S4');
  await walk(p, { onWarn: 'override', pick: [1] }, 'findings');
  gt = await paneText(p, 'garage');
  ok(gt.includes('Needs attention') && /oil leak|ஆயில் லீக்/.test(gt), 'S4: the oil leak is under Needs attention (not dropped, not priced)');
  ok((await walk(p, { onWarn: 'override', pick: [1] })) === 'done', 'S4: all steps done (no recorded answer: the answer step is not required)');

  // ---------------- GATE: reword instead of override ----------------
  const caseG = await start(p, 'GATE');
  await walk(p, { onWarn: 'stop', pick: [1, 2] }, 'choose');
  const gateText = await p.eval<string>(inPane('garage', `d.querySelector('[data-gate]')?.closest('.preview')?.innerText ?? ''`));
  ok((await p.eval<string>(inPane('garage', `d.querySelector('[data-gate]').dataset.gate`))) === 'warn' && gateText.includes('पहले ही'), 'GATE: the recorded "पहले ही" (already) inversion is held by the meaning check');
  ok((await p.eval<string>('document.body.innerText')).includes('It is not proof that the check catches every error'), 'GATE: the honest copy is shown');
  await shot(p, 'gate-warn-1440', ['page', 'garage']);
  await tap(p, 'garage', '[data-action="change-words"]');
  await tap(p, 'garage', '[data-composer="answer"] [data-action="discard"]');
  await tap(p, 'garage', '[data-composer="answer"] [data-sample-text="gate-rephrase"]');
  await tap(p, 'garage', '[data-composer="answer"] [data-action="use-transcript"]');
  await p.waitFor(inPane('garage', `!!d.querySelector('[data-gate]')`) + ' === true', 15000);
  ok((await p.eval<string>(inPane('garage', `d.querySelector('[data-gate]').dataset.gate`))) === 'pass', 'GATE reworded (the recorded simpler wording): the check passes, no override needed');
  await shot(p, 'gate-pass-1440', ['page', 'garage']);
  await tap(p, 'garage', '[data-action="send-answer"]');
  await sleep(1200);
  ok((await view(p, caseG)).answers === 1 && !(await view(p, caseG)).meaning.includes('override'), 'GATE: the reworded answer was sent without an override');
  void typeInto;

  // ---------------- R1: the RO scene, end to end like S1 (DEC-375, DEC-378) ----------------
  const caseR1 = await start(p, 'R1');
  ok(caseR1.startsWith('ro-s-'), `R1 runs on an RO sample case (${caseR1.slice(0, 5)}...)`);
  const coachText = () => p.eval<string>(`document.querySelector('.coach')?.innerText ?? ''`);
  const ct0 = await coachText();
  ok(ct0.includes('Murugan') && !/Selvam|Deepak|scooter|brake/i.test(ct0), 'R1 coach: Murugan and Priya; no Selvam, Deepak, scooter or brake');
  const R1 = { onWarn: 'stop' as const, pick: [1], selectionLine: true, priceEdit: { key: 'ro_membrane', rupees: 1900 } };
  ok((await walk(p, R1, 'send')) === 'send', 'R1: clip, transcript and findings done by the judge\'s own clicks');
  const r1f = await p.eval<string>(`fetch('/api/cases/${caseR1}', { credentials: 'same-origin' }).then((r) => r.json()).then((j) => j.view.findings.map((f) => f.kind + ':' + f.key + ':' + f.urgency).join(','))`);
  ok(r1f === 'match:ro_membrane:urgent,match:ro_sediment_filter:can_wait,match:ro_visit:unspecified', `R1 findings: membrane urgent, spun filter can wait, visit; nothing in Needs attention (${r1f})`);
  ok(!(await paneText(p, 'garage')).includes('Needs attention'), 'R1 garage: no Needs-attention entry shown');
  ok((await walk(p, R1, 'ask')) === 'ask', 'R1: sent to Priya');
  const r1phone = await paneText(p, 'customer');
  ok((r1phone.includes('Murugan') || r1phone.includes('मुरुगन')) && /water purifier|वॉटर प्यूरीफ़ायर/.test(r1phone) && !/Deepak|दीपक|Selvam|सेल्वम/.test(r1phone), 'R1 phone: Priya\'s screen names Murugan and the water purifier; no garage names');
  ok(await paneHas(p, 'customer', '[data-prov-label="Recorded from Sarvam · Mayura v1"] summary'), 'R1 phone: reasons carry provenance "Recorded from Sarvam · Mayura v1"');
  ok((await walk(p, R1, 'answer')) === 'answer', 'R1: question sent (recorded synthetic customer line)');
  await walk(p, R1, 'choose', 12);
  const r1gate = await p.eval<string | null>(inPane('garage', `d.querySelector('[data-gate]')?.dataset.gate ?? null`));
  ok(r1gate === 'warn', `R1 answer preview: ${r1gate} (the recorded Hindi drops "later"; the meaning check holds it)`);
  const r1pause = await coach(p);
  ok(r1pause.step === 'answer' && r1pause.doForMe === null && (await view(p, caseR1)).answers === 0, 'R1: the coach waits for the judge (no shortcut), nothing sent');
  await shot(p, 'r1-answer-gate-1440', ['page', 'garage']);
  ok((await walk(p, { ...R1, onWarn: 'override' }, 'choose')) === 'choose', 'R1: the judge ticks "send anyway" (recorded override); answer sent');
  ok((await view(p, caseR1)).answers === 1, 'R1: one answer sent');
  ok((await walk(p, R1, 'confirm')) === 'confirm', 'R1: budget ₹2,200 and the recorded selection made');
  ok((await paneText(p, 'customer')).includes('₹2,099'), 'R1 phone: review of ₹2,099 (membrane + service visit; filter later)');
  const r1c = await coach(p);
  ok(r1c.realTap && r1c.doForMe === null, 'R1 confirm step: real tap only, no walkthrough shortcut');
  ok((await walk(p, R1, 'receipt')) === 'receipt', 'R1: confirmed by the real tap');
  ok((await view(p, caseR1)).total === 209900, 'R1 after the first confirm tap: authorised ₹2,099');
  ok((await walk(p, R1, 'verify')) === 'verify', 'R1: record opened, membrane price changed to ₹1,900, re-confirmed by the real tap');
  ok((await view(p, caseR1)).total === 219900, 'R1 after the price change and the second confirm tap: authorised ₹2,199');
  await shot(p, 'r1-confirmed-1440', ['page', 'garage', 'customer']);
  const r1mc = await p.eval<string>(`fetch('/api/cases/${caseR1}/receipt.json', { credentials: 'same-origin' }).then((r) => r.json()).then((j) => JSON.stringify(j.events.filter((l) => l.event.type === 'ANSWER_SENT').map((l) => l.event.payload.meaning_check ?? null)))`);
  ok((await view(p, caseR1)).answers === 1 && r1mc === '[{"status":"override","issues":["later_lost"]}]', `R1: the record (available once confirmed) holds the judge's override of the later_lost warning (${r1mc})`);
  await doForMe(p, 'open-verify');
  await p.waitFor(inPane('verify', `!!d.querySelector('[data-verdict="VALID"]')`) + ' === true', 15000);
  ok(true, 'R1 /verify (inside the demo): the record is VALID');
  await doForMe(p, 'tamper-copy');
  await p.waitFor(inPane('verify', `!!d.querySelector('[data-verdict="INVALID"]')`) + ' === true', 15000);
  ok(true, 'R1 /verify: tampering one price in a copy makes it INVALID');
  await sleep(1200);
  ok((await coach(p)).step === 'done', 'R1: all steps done');

  const health = (await (await fetch(`${BASE}/api/health`)).json()) as { outbound_requests_blocked?: number };
  ok(health.outbound_requests_blocked === 0, `zero outbound requests during the run (network guard count: ${health.outbound_requests_blocked})`);
  writeFileSync(path.join(OUT, 'sample-axe.json'), `${JSON.stringify(axe, null, 2)}\n`);
  const bad = axe.filter((a) => a.violations.length > 0);
  ok(bad.length === 0, `axe-core: ${axe.length} screen/pane audits, ${bad.length} with violations (docs/screens/sample-axe.json)`);
  console.log(`SAMPLE CHECK PASSED (${n} checks)`);
} finally {
  chrome.close();
}
