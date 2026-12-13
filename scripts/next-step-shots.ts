// taps-and-stats Task B check: against a RUNNING keyless sample-mode app, open S1 in the guided demo, render the
// garage workspace at 1440x900 and the customer phone at 390x844 (Choose with the S1 ticks), and check that the
// next-step bar never overlaps the Confirm button at any scroll position. Screenshots -> out/next-step/ (git-ignored).
// Usage: node scripts/next-step-shots.ts [base]
import { mkdirSync, writeFileSync } from 'node:fs';
import { Chrome, sleep } from './lib/cdp.ts';
import { FRAME, inPane, tap, walk } from './lib/walk.ts';

const BASE = process.argv[2] ?? 'http://localhost:3000';
const OUT = 'out/next-step';
mkdirSync(OUT, { recursive: true });
let failed = 0;
const ok = (cond: unknown, what: string) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`);
  if (!cond) failed += 1;
};

const chrome = new Chrome(9371);
try {
  await chrome.connect();
  const p = await chrome.page('next-step');
  await p.size(1440, 900);
  await p.goto(`${BASE}/sample`);
  await p.waitFor(`!!document.querySelector('[data-scenario="S1"] [data-action="start-sample"]')`);
  await tap(p, null, '[data-scenario="S1"] [data-action="start-sample"]');
  await p.waitFor(`location.pathname.startsWith('/sample/run/')`);
  await p.waitFor(inPane('garage', `!!d.querySelector('[data-composer="findings"]')`) + ' === true', 20000);
  const src = (pane: 'garage' | 'customer') => p.eval<string>(`document.querySelector(${JSON.stringify(FRAME[pane])}).src`);
  const garageUrl = await src('garage');
  const customerUrl = await src('customer');
  const run = await p.eval<string>('location.href');

  // Garage workspace on its own at 1440x900 (same cookies).
  await p.goto(garageUrl);
  await p.waitFor(`!!document.querySelector('[data-next-step]')`);
  await sleep(1200);
  const g = await p.eval<{ target: string; text: string; h: number }>(`(() => { const b = document.querySelector('[data-next-step]'); return { target: b.dataset.nextStep, text: b.innerText, h: b.getBoundingClientRect().height }; })()`);
  ok(g.target !== 'none' && g.h <= 48, `garage 1440x900: bar points at ${g.target} ("${g.text.replace(/\s+/g, ' ')}"), height ${g.h}px`);
  writeFileSync(`${OUT}/garage-1440x900.png`, await p.screenshot());

  // Walk S1 in the demo to the confirm step (budget ₹700, brake + chain ticked on Choose).
  await p.goto(run);
  await p.waitFor(inPane('garage', `!!d.querySelector('[data-composer="findings"]')`) + ' === true', 20000);
  const step = await walk(p, { onWarn: 'override', pick: [1, 2], priceEdit: null }, 'confirm');
  ok(step === 'confirm', `S1 walked to the confirm step (${step})`);
  const picked = await p.eval<number>(inPane('customer', `d.querySelectorAll('[data-guide-target="choose-items"] input:checked').length`));
  ok(picked > 0, `phone on Choose with ${picked} ticked`);

  // Customer phone on its own at 390x844 (same cookies; the ticks are local, so re-tick the same rows).
  await p.size(390, 844);
  await p.goto(customerUrl);
  await p.waitFor(`!!document.querySelector('main[data-customer-step]')`);
  await sleep(800);
  const stepNow = await p.eval<string>(`document.querySelector('main[data-customer-step]').dataset.customerStep`);
  if (stepNow !== 'choose') await p.click('[data-action="choose"]');
  await p.waitFor(`!!document.querySelector('[data-guide-target="choose-items"]')`);
  for (const n of [1, 2]) {
    const sel = `[data-guide-target="choose-items"] li:nth-child(${n}) input[type=checkbox]`;
    if (!(await p.eval<boolean>(`document.querySelector(${JSON.stringify(sel)}).checked`))) await p.click(sel);
  }
  await sleep(900);
  const c = await p.eval<{ target: string; text: string; confirm: string }>(`(() => { const b = document.querySelector('[data-next-step]'); return { target: b.dataset.nextStep, text: b.innerText, confirm: document.querySelector('button.confirm').innerText }; })()`);
  ok(c.target === 'confirm', `phone 390x844: bar says "${c.text.replace(/\s+/g, ' ')}" and points at Confirm ("${c.confirm.replace(/\s+/g, ' ')}")`);
  const overlaps = await p.eval<number[]>(`(async () => {
    const hits = [];
    const max = document.documentElement.scrollHeight - innerHeight;
    for (let y = 0; y <= max + 1; y += 40) {
      scrollTo(0, y);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const a = document.querySelector('[data-next-step]').getBoundingClientRect();
      const b = document.querySelector('button.confirm').getBoundingClientRect();
      const inter = a.bottom > b.top && a.top < b.bottom && a.right > b.left && a.left < b.right && a.height > 0;
      if (inter) hits.push(y);
    }
    scrollTo(0, 0);
    return hits;
  })()`);
  ok(overlaps.length === 0, `phone 390x844: the bar never overlaps Confirm at any scroll position (overlaps at ${JSON.stringify(overlaps)})`);
  const confirmVisible = await p.eval<boolean>(`(() => { const b = document.querySelector('button.confirm').getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight; })()`);
  ok(confirmVisible, 'phone 390x844: Confirm is on screen without scrolling (sticky bar)');
  writeFileSync(`${OUT}/customer-390x844.png`, await p.screenshot());
} finally {
  await chrome.close?.();
}
console.log(failed ? `NEXT-STEP CHECK FAILED (${failed})` : 'NEXT-STEP CHECK PASSED');
process.exit(failed ? 1 : 0);
