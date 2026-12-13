// taps-and-stats Task B check, inverted by guide-heroes-open (DEC-400): against a RUNNING keyless sample-mode app,
// open S1 in the guided demo and check that the blue next-step bar, its outline, the tour and the Guide switch never
// render there (run page, both panes, each sample page on its own). Screenshots -> out/next-step/ (git-ignored).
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

  // guide-heroes-open (DEC-400): the blue next-step bar, its outline and the tour never render in the Guided demo:
  // not in the run page, not in either pane, not on the sample case opened on its own.
  const none = `!document.querySelector('[data-next-step], .next-step-target, .tour-card, [data-action="guide-toggle"]')`;
  await p.goto(garageUrl);
  await p.waitFor(`!!document.querySelector('[data-composer="findings"]')`, 20000);
  await sleep(1500);
  ok(await p.eval<boolean>(none), 'sample garage 1440x900: no next-step bar, outline, tour or Guide switch');
  writeFileSync(`${OUT}/garage-1440x900.png`, await p.screenshot());

  await p.goto(run);
  await p.waitFor(inPane('garage', `!!d.querySelector('[data-composer="findings"]')`) + ' === true', 20000);
  const step = await walk(p, { onWarn: 'override', pick: [1, 2], priceEdit: null }, 'confirm');
  ok(step === 'confirm', `S1 walked to the confirm step (${step})`);
  ok(await p.eval<boolean>(none), 'guided run page: none of the blue guide');
  for (const pane of ['garage', 'customer'] as const) ok((await p.eval<boolean>(inPane(pane, `!d.querySelector('[data-next-step], .next-step-target, .tour-card')`))) === true, `guided ${pane} pane: none of the blue guide`);

  await p.size(390, 844);
  await p.goto(customerUrl);
  await p.waitFor(`!!document.querySelector('main[data-customer-step]')`);
  await sleep(1200);
  ok(await p.eval<boolean>(none), 'sample phone 390x844: no next-step bar, outline, tour or Guide switch');
  writeFileSync(`${OUT}/customer-390x844.png`, await p.screenshot());
} finally {
  await chrome.close?.();
}
console.log(failed ? `NEXT-STEP CHECK FAILED (${failed})` : 'NEXT-STEP CHECK PASSED');
process.exit(failed ? 1 : 0);
