// B11 Phase 1.5: the final-stretch script, the coach highlight and the English gloss, against a RUNNING keyless app.
//   stepper   the phone's five circles: all ticked after the confirm; back to Review (Confirmed pending) after a price
//             change; all ticked again after the new confirm
//   stretch   steps 7-9 in order: Confirm (arrow) -> open the record -> optional price change: Edit (arrow) -> price
//             field (arrow, "Try ₹400 or ₹500, or any price") -> Save (arrow) -> the new Confirm (arrow) -> Verify;
//             any price completes it (₹500 here, not the scenario's 480); the arrow appears on no earlier step; while
//             a target is lit the pane's other primary buttons step back; "Do this step for me" never confirms
//   gloss     English gloss under Selvam's transcript in English and Tamil + English (S1-S4), absent in Tamil-only
// Writes results/b11-check.json and docs/screens/b11-*.png. Usage: node scripts/b11-check.ts [base]
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Chrome, sleep, type Page } from './lib/cdp.ts';
import { act, coach, doForMe, inPane, paneHas, tap, typeInto, walk, type WalkPolicy } from './lib/walk.ts';

const BASE = (process.argv[2] ?? 'http://127.0.0.1:3100').replace(/\/$/, '');
const OUT = 'docs/screens';
mkdirSync(OUT, { recursive: true });
const results: Array<{ check: string; pass: boolean; detail?: unknown }> = [];
let failures = 0;
const ok = (c: unknown, check: string, detail?: unknown) => {
  results.push({ check, pass: !!c, ...(detail !== undefined ? { detail } : {}) });
  console.log(`${c ? 'ok  ' : 'FAIL'} ${check}${!c && detail !== undefined ? ` -> ${JSON.stringify(detail).slice(0, 400)}` : ''}`);
  if (!c) failures += 1;
};
let port = 9470;
async function page(theme: 'light' | 'dark', display: 'both' | 'en' | 'native', w = 1470, h = 730): Promise<{ c: Chrome; p: Page }> {
  const c = new Chrome(port++);
  await c.connect();
  const p = await c.page('b11');
  await p.cmd('Page.addScriptToEvaluateOnNewDocument', { source: `try { if (!sessionStorage.getItem('b11')) { localStorage.setItem('gl-theme', '${theme}'); localStorage.setItem('gl_display_mechanic', '${display}'); localStorage.setItem('gl_display_customer', '${display}'); sessionStorage.setItem('b11', '1'); } } catch (e) {}` });
  await p.size(w, h);
  return { c, p };
}
async function start(p: Page, id: string) {
  await p.goto(`${BASE}/sample`);
  await p.waitFor(`!!document.querySelector('[data-scenario="${id}"] [data-action="start-sample"]')`);
  await tap(p, null, `[data-scenario="${id}"] [data-action="start-sample"]`);
  await p.waitFor(`location.pathname.startsWith('/sample/run/')`);
  await p.waitFor(inPane('garage', `!!d.querySelector('[data-composer="findings"]')`) + ' === true', 20000);
  await sleep(1500);
}
const shot = async (p: Page, name: string) => writeFileSync(path.join(OUT, `b11-${name}.png`), await p.screenshot());
const spot = (p: Page) =>
  p.eval<{ pane: string; target: string | null; arrow: boolean; tag: string | null; deemph: number } | null>(`(() => {
    for (const sel of ['iframe[title^="Selvam"]', 'iframe[title^="Deepak"]', 'iframe[title^="Verify"]']) {
      const f = document.querySelector(sel); const d = f && f.contentDocument; const el = d && d.querySelector('.guide-spot');
      if (!el) continue;
      const others = [...d.querySelectorAll('.page button.primary')].filter((b) => b !== el && !el.contains(b) && !b.classList.contains('confirm') && b.getClientRects().length);
      const deemph = others.filter((b) => getComputedStyle(b).backgroundColor === getComputedStyle(d.body).backgroundColor || getComputedStyle(b).backgroundColor !== getComputedStyle(b).color).length;
      return { pane: sel.slice(13, 19), target: el.getAttribute('data-guide-target'), arrow: el.classList.contains('guide-arrow'), tag: el.getAttribute('data-guide-tag'), deemph: d.documentElement.dataset.coachActive === 'yes' ? 1 : 0 };
    }
    return null;
  })()`);
const waitSpot = async (p: Page, want: RegExp, ms = 8000) => {
  const t0 = Date.now();
  let s = await spot(p);
  while (Date.now() - t0 < ms && !(s && want.test(s.target ?? ''))) {
    await sleep(250);
    s = await spot(p);
  }
  return s;
};
const stepper = (p: Page) => p.eval<{ done: number; current: string | null } | null>(inPane('customer', `(() => { const li = [...d.querySelectorAll('nav.progress li')]; return li.length ? { done: li.filter((x) => x.classList.contains('done')).length, current: (li.find((x) => x.classList.contains('current'))?.innerText ?? '').replace(/\\s+/g, ' ').trim() || null } : null; })()`));

// ---------------------------------------------------------------- stepper + final stretch (S1, both themes)
for (const theme of ['light', 'dark'] as const) {
  const { c, p } = await page(theme, 'both');
  try {
    await start(p, 'S1');
    // steps 1-6 with the shared walk; the arrow must not appear on any of them
    let arrowEarly = 0;
    for (let i = 0; i < 40; i += 1) {
      const st = (await coach(p)).step;
      if (st === 'confirm') break;
      const s = await spot(p);
      if (s?.arrow) arrowEarly += 1;
      // the coach reads the case every 1.5 s; a control that just went away is retried after it catches up
      for (let attempt = 0; ; attempt += 1) {
        try {
          await act(p, { onWarn: 'override', pick: [1, 2] });
          break;
        } catch (e) {
          if (attempt >= 4) throw e;
          await sleep(1600);
        }
      }
      await sleep(900);
    }
    ok(arrowEarly === 0, `${theme}: no arrow on steps 1-6`);
    // 7: Confirm with the arrow; the phone is on Review
    let s = await waitSpot(p, /^confirm$/);
    const screen = await p.eval<string | null>(inPane('customer', `d.querySelector('main[data-customer-step]')?.getAttribute('data-customer-step') ?? null`));
    const dfm = await p.eval<string | null>(`document.querySelector('[data-action="do-for-me"]')?.getAttribute('data-do-for-me') ?? null`);
    ok(s?.target === 'confirm' && s.arrow && screen === 'review' && dfm === null, `${theme} step 7: the green Confirm is lit with the arrow, the phone is on Review, no shortcut (${JSON.stringify({ s, screen, dfm })})`);
    ok(s?.deemph === 1, `${theme} step 7: the pane is marked so its other primary buttons step back`);
    await shot(p, `step7-confirm-${theme}`);
    await tap(p, 'customer', 'button.confirm[data-selection]', 'the real Confirm tap');
    await sleep(1800);
    let st = await stepper(p);
    ok(st?.done === 5, `${theme}: after the confirm all five phone circles are ticked (${JSON.stringify(st)})`);
    // 8a: open the record (the only shortcut here)
    const c8 = await coach(p);
    ok(c8.step === 'receipt' && c8.doForMe === 'open-receipt', `${theme} step 8: open the record is next (${c8.step}, ${c8.doForMe})`);
    await doForMe(p, 'open-receipt');
    await sleep(1500);
    // 8b: optional price change: Edit (arrow) -> price (arrow, tag) -> Save (arrow); "Skip to the receipt" offered
    s = await waitSpot(p, /^edit-item-/);
    const skip = await p.eval<boolean>(`!!document.querySelector('[data-action="skip-price-change"]')`);
    ok(!!s && /^edit-item-brake_pad_set$/.test(s.target ?? '') && s.arrow && skip, `${theme} step 8: the brake pad's Edit is lit with the arrow; "Skip to the receipt" is offered (${JSON.stringify(s)})`);
    await shot(p, `step8-edit-${theme}`);
    await tap(p, 'garage', '[data-action="edit-item"][data-key="brake_pad_set"]');
    s = await waitSpot(p, /^price-input$/);
    ok(s?.target === 'price-input' && s.arrow && s.tag === 'Try ₹400 or ₹500, or any price', `${theme} step 8: the price field is lit with the arrow and "Try ₹400 or ₹500, or any price" (${JSON.stringify(s)})`);
    await shot(p, `step8-price-${theme}`);
    await typeInto(p, 'garage', '[data-field="price"]', '500');
    s = await waitSpot(p, /^apply-change$/);
    ok(s?.target === 'apply-change' && s.arrow, `${theme} step 8: after typing a price, Save is lit with the arrow (${JSON.stringify(s)})`);
    await tap(p, 'garage', '[data-action="apply-change"]');
    await sleep(2000);
    st = await stepper(p);
    ok(st?.done === 3 && /Review/.test(st.current ?? ''), `${theme}: after the price change the phone stepper is back at Review, Confirmed pending (${JSON.stringify(st)})`);
    // 8c: the new Confirm with the arrow (after Review)
    for (let i = 0; i < 6 && (await p.eval<string | null>(inPane('customer', `d.querySelector('main[data-customer-step]')?.getAttribute('data-customer-step') ?? null`))) !== 'review'; i += 1) {
      await act(p, { onWarn: 'override', pick: [1, 2], priceEdit: null });
      await sleep(1000);
    }
    s = await waitSpot(p, /^confirm$/);
    ok(s?.target === 'confirm' && s.arrow && (await coach(p)).doForMe === null, `${theme} step 8: the new Confirm is lit with the arrow; no shortcut (${JSON.stringify(s)})`);
    await shot(p, `step8-reconfirm-${theme}`);
    await tap(p, 'customer', 'button.confirm[data-selection]', 'the real re-Confirm tap');
    await sleep(1800);
    st = await stepper(p);
    ok(st?.done === 5, `${theme}: after the new confirm all five circles are ticked again (${JSON.stringify(st)})`);
    const total = await p.eval<number>(`(async () => { const id = location.pathname.split('/').pop(); return (await (await fetch('/api/cases/' + id)).json()).view.summary.total_paise; })()`);
    ok(total === 62000, `${theme}: any price completes the sub-step (₹500 brake + ₹120 chain = ₹620 authorised: ${total})`);
    // 9: verify, then done; the coach circles 7-9 ticked
    const c9 = await coach(p);
    ok(c9.step === 'verify' && c9.done['confirm'] === 'yes' && c9.done['receipt'] === 'yes', `${theme}: steps 7 and 8 ticked, Verify next (${JSON.stringify(c9.done)})`);
    await walk(p, { onWarn: 'override', pick: [1, 2] });
    const cd = await coach(p);
    ok(cd.step === 'done' && Object.values(cd.done).every((x) => x === 'yes'), `${theme}: all nine coach circles ticked from real state`);
  } catch (e) {
    ok(false, `${theme} stretch stopped: ${(e as Error).message.slice(0, 300)}`);
  } finally {
    c.close();
  }
}

// ---------------------------------------------------------------- skip path (S2)
{
  const { c, p } = await page('light', 'en');
  try {
    await start(p, 'S2');
    await walk(p, { onWarn: 'override', pick: [1] }, 'receipt');
    if ((await coach(p)).doForMe === 'open-receipt') await doForMe(p, 'open-receipt');
    await sleep(1500);
    await tap(p, null, '[data-action="skip-price-change"]');
    await sleep(1500);
    ok((await coach(p)).step === 'verify', 'S2: "Skip to the receipt" completes step 8 without a price change');
    await shot(p, 'phone-cards-en');
  } catch (e) {
    ok(false, `skip path stopped: ${(e as Error).message.slice(0, 300)}`);
  } finally {
    c.close();
  }
}

// ---------------------------------------------------------------- gloss under Selvam's transcript (S1-S4)
for (const display of ['en', 'both', 'native'] as const) {
  for (const id of ['S1', 'S2', 'S3', 'S4']) {
    const { c, p } = await page('light', display);
    try {
      await start(p, id);
      await tap(p, 'garage', '[data-composer="findings"] [data-sample="use-clip"]');
      await p.waitFor(inPane('garage', `!!d.querySelector('[data-action="use-transcript"]')`) + ' === true', 15000);
      await sleep(500);
      const g = await p.eval<{ gloss: boolean; label: string | null } | null>(inPane('garage', `(() => { const x = d.querySelector('[data-transcript-gloss]'); return { gloss: !!x && x.getClientRects().length > 0, label: x ? x.querySelector('.gloss-label')?.textContent ?? null : null }; })()`));
      const want = display !== 'native';
      ok(g?.gloss === want && (!want || g?.label === 'English gloss (for your understanding; not part of the record)'), `${id} ${display}: English gloss under the transcript ${want ? 'shown, labelled' : 'not shown (Tamil only)'}`, g);
      const label = await p.eval<string | null>(inPane('garage', `d.querySelector('[data-action="use-transcript"]')?.innerText ?? null`));
      ok(/Accept the transcript|எழுத்து வடிவை ஏற்று/.test(label ?? ''), `${id} ${display}: the garage action reads "Accept the transcript" (distinct from the phone's "Ask Selvam this question")`, label);
      if (id === 'S1' && display !== 'native') await shot(p, `transcript-gloss-${display}`);
    } catch (e) {
      ok(false, `${id} ${display} gloss stopped: ${(e as Error).message.slice(0, 300)}`);
    } finally {
      c.close();
    }
  }
}

// ---------------------------------------------------------------- the phone's line cards read as actions (both themes)
for (const theme of ['light', 'dark'] as const) {
  const { c, p } = await page(theme, 'both');
  try {
    await start(p, 'S1');
    await walk(p, { onWarn: 'override', pick: [1, 2] }, 'ask');
    await sleep(1500);
    const cta = await p.eval<string | null>(inPane('customer', `d.querySelector('[data-line-cta="question"]')?.innerText ?? null`));
    const s = await spot(p);
    ok(/Ask Selvam this question/.test(cta ?? '') && s?.target === 'sample-line-question' && s.tag === 'Next: tap here' && !s.arrow, `${theme}: the question card says "Ask Selvam this question" and is lit with the "Next: tap here" tag (no arrow before step 7)`, { cta, s });
    await shot(p, `ask-card-${theme}`);
  } catch (e) {
    ok(false, `${theme} card stopped: ${(e as Error).message.slice(0, 300)}`);
  } finally {
    c.close();
  }
}

mkdirSync('results', { recursive: true });
writeFileSync('results/b11-check.json', `${JSON.stringify({ at: new Date().toISOString(), base: BASE, failures, checks: results.length, results }, null, 2)}\n`);
console.log(failures === 0 ? `B11 CHECK PASSED (${results.length} checks)` : `B11 CHECK FAILED (${failures} of ${results.length})`);
process.exit(failures === 0 ? 0 : 1);
