// DEC-309: the narrow-layout voice controls never cover the page's bottom action bar. Boots the real app in-process
// (built client, GL_VOICE=1 + GL_VOICE_DEBUG=1, STUB translate/TTS, no speech-to-text, no provider calls, no spend),
// then at 390x844 and 360x740 on the mechanic narrow workspace (sticky Send bar), the customer findings screen and the
// customer budget screen asserts by bounding boxes that the mic button, the toast and the open sheet do not intersect
// the primary bottom action button or its bar, with the page scrolled to the top and to the bottom; also that a
// voice-highlighted tap-only button (Send) is not under the mic. Typed debug commands stand in for speech.
// Screenshots: /tmp/gl-mobile-voice/. Usage: npm run build && node scripts/voice-mobile-check.ts
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/app.ts';
import { loadConfig } from '../server/config.ts';
import { createServices } from '../server/services.ts';
import type { TranslateProvider } from '../src/speech/translate.ts';
import type { TtsProvider } from '../src/speech/tts.ts';
import { Chrome, sleep, type Page } from './lib/cdp.ts';

const OUT = '/tmp/gl-mobile-voice';
mkdirSync(OUT, { recursive: true });
const PASS = 'voice-mobile-passcode-01';
const SIZES = [
  [390, 844],
  [360, 740],
] as const;

const tts: TtsProvider = { label: () => 'stub/tts', synthesize: async () => new Uint8Array(44) };
const translate: TranslateProvider = {
  label: () => 'stub/mayura',
  async translate(text, _s, target) {
    if (target === 'hi-IN') return /brake/i.test(text) ? 'Front brake pad बहुत घिस गया है।' : /chain/i.test(text) ? 'Chain ढीली है।' : 'Horn काम नहीं कर रहा।';
    if (target === 'ta-IN') return /brake/i.test(text) ? 'Front brake pad ரொம்ப தேஞ்சிருக்கு.' : /chain/i.test(text) ? 'Chain லூசா இருக்கு.' : 'Horn வேலை செய்யல.';
    return text;
  },
};

type Rect = { x: number; y: number; w: number; h: number } | null;
const results: Array<{ check: string; pass: boolean; detail?: unknown }> = [];
let failures = 0;
const ok = (c: boolean, check: string, detail?: unknown) => {
  results.push({ check, pass: c, ...(detail !== undefined ? { detail } : {}) });
  console.log(`${c ? 'ok  ' : 'FAIL'} ${check}${!c && detail !== undefined ? ` -> ${JSON.stringify(detail)}` : ''}`);
  if (!c) failures += 1;
};
const rect = (p: Page, sel: string) =>
  p.eval<Rect>(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(sel)})].find((x) => x.getClientRects().length); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`);
const meets = (a: NonNullable<Rect>, b: NonNullable<Rect>) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Each present voice piece vs the primary bottom button and its bar. */
async function assertClear(p: Page, label: string, primary: string, pieces: string[]) {
  const btn = await rect(p, primary);
  const bar = await rect(p, '[data-gl-bottom-bar]');
  ok(btn !== null, `${label}: primary bottom button present (${primary})`);
  if (!btn) return;
  for (const piece of pieces) {
    const r = await rect(p, piece);
    ok(r !== null, `${label}: ${piece} present`);
    if (!r) continue;
    ok(!meets(r, btn) && (!bar || !meets(r, bar)), `${label}: ${piece} clear of the bottom button and bar`, { piece: r, button: btn, bar });
  }
}
/** The bar is really visible: inside the viewport and not clipped by its scroll container (the point above its centre
 *  hit-tests to the bar). */
async function barOnScreen(p: Page, label: string, h: number) {
  const bar = await rect(p, '[data-gl-bottom-bar]');
  const hit = await p.eval<boolean>(`(() => { const b = document.querySelector('[data-gl-bottom-bar]'); const r = b.getBoundingClientRect(); const e = document.elementFromPoint(r.x + 8, r.y + r.height / 2); return !!e && b.contains(e); })()`);
  ok(!!bar && bar.y >= 0 && bar.y + bar.h <= h + 1 && hit, `${label}: bottom bar visible on screen`, bar);
}
async function shot(p: Page, name: string) {
  writeFileSync(path.join(OUT, `${name}.png`), await p.screenshot());
}
async function typeCommand(p: Page, text: string) {
  if (!(await p.eval<boolean>(`!!document.querySelector('[data-voice="sheet"]')`))) await p.click('[data-voice="history"]');
  await p.eval(`(() => { const i = document.querySelector('[data-voice="debug-text"] input'); i.focus(); })()`);
  await p.cmd('Input.insertText', { text });
  await p.click('[data-voice="debug-text"] button[type=submit]');
  await p.waitFor(`document.querySelectorAll('[data-voice-entry]').length > 0 && !!document.querySelector('[data-voice-entry] [data-voice-note], [data-voice-entry] [data-voice-status]')`);
}
/** Scrolls the window and every scrollable ancestor of the bottom bar (the narrow workspace scrolls inside a container);
 *  'bottom' ends with the bar at the bottom of its scroller, where a person sees it while scrolling. */
const scrollTo = async (p: Page, where: 'top' | 'bottom') => {
  await p.eval(`(() => {
    const bar = document.querySelector('[data-gl-bottom-bar]');
    for (let e = bar?.parentElement; e; e = e.parentElement) if (e.scrollHeight > e.clientHeight + 1) e.scrollTop = ${where === 'top' ? 0 : 'e.scrollHeight'};
    window.scrollTo(0, ${where === 'top' ? 0 : 'document.documentElement.scrollHeight'});
    // The mechanic Send bar is sticky within its module (more panels follow it): bring it to the scroller's bottom.
    if (${where === 'bottom'} && bar) bar.scrollIntoView({ block: 'end' });
  })()`);
  await sleep(350);
};

/** The three states on one screen: collapsed (top and bottom scroll), toast, sheet open. */
async function screenStates(p: Page, name: string, primary: string, w: number, h: number) {
  await p.size(w, h);
  await sleep(500);
  const tag = `${name}-${w}x${h}`;
  for (const where of ['top', 'bottom'] as const) {
    await scrollTo(p, where);
    if (where === 'bottom') await barOnScreen(p, `${tag} collapsed`, h);
    await assertClear(p, `${tag} collapsed, scrolled ${where}`, primary, ['[data-voice="listen-toggle"]', '[data-voice="history"]']);
  }
  const mic = await rect(p, '[data-voice="listen-toggle"]');
  ok(!!mic && Math.round(mic.w) === 52 && Math.round(mic.h) === 52, `${tag} mic is 52x52`, mic);
  ok(!(await p.eval<boolean>(`!!document.querySelector('[data-voice="feed-toggle"]')`)), `${tag} no "Voice N" bar`);
  await shot(p, `${tag}-collapsed`);
  await typeCommand(p, 'hello there friend');
  await scrollTo(p, 'bottom');
  await barOnScreen(p, `${tag} sheet open`, h);
  await assertClear(p, `${tag} sheet open`, primary, ['[data-voice="sheet"]']);
  const sheet = await rect(p, '[data-voice="sheet"]');
  ok(!!sheet && sheet.h <= h * 0.45 + 1, `${tag} sheet height <= 45vh`, sheet);
  await shot(p, `${tag}-sheet`);
  await p.click('[data-voice="sheet-close"]');
  await p.waitFor(`!!document.querySelector('[data-voice="toast"]')`, 3000);
  await scrollTo(p, 'bottom');
  await barOnScreen(p, `${tag} toast`, h);
  await assertClear(p, `${tag} toast`, primary, ['[data-voice="toast"]', '[data-voice="listen-toggle"]']);
  ok((await p.eval<string>(`document.querySelector('[data-voice="toast"]').innerText`)).includes('Heard:'), `${tag} toast shows Heard:`);
  await shot(p, `${tag}-toast`);
  await p.waitFor(`!document.querySelector('[data-voice="toast"]')`, 6000);
  ok(true, `${tag} toast auto-hides`);
}

const dir = mkdtempSync(path.join(os.tmpdir(), 'gl-voice-mobile-'));
const config = loadConfig({ SARVAM_API_KEY: 'voice-mobile-fake-key-not-real', GARAGE_PASSCODE: PASS, DATA_DIR: path.join(dir, 'data'), CLIENT_DIST: path.resolve('client/dist'), GL_VOICE: '1', GL_VOICE_DEBUG: '1' });
const services = await createServices(config, { ttsProvider: tts, translateProvider: translate, sttProvider: null, log: () => {} });
const server = createApp(services).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const BASE = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
const chrome = new Chrome(9488);
try {
  await chrome.connect();
  const garage = await chrome.page('garage');
  await garage.size(1440, 900);
  await garage.goto(`${BASE}/garage`);
  await garage.waitFor(`document.body.innerText.includes('Garage passcode')`);
  await garage.eval(`document.querySelector('input[type=password]').focus()`);
  await garage.cmd('Input.insertText', { text: PASS });
  await garage.click('button', 'Open the garage');
  await garage.waitFor(`document.body.innerText.includes('Recent cases')`);
  await garage.eval(`document.querySelector('form input').focus()`);
  await garage.cmd('Input.insertText', { text: 'Voice mobile check (synthetic)' });
  await garage.click('button[type=submit]', 'New case');
  await garage.waitFor(`document.body.innerText.includes('What the mechanic found')`);
  await garage.click('.composer [data-action="type-instead"]');
  await garage.eval(`document.querySelector('.review-transcript textarea').focus()`);
  await garage.cmd('Input.insertText', { text: 'அண்ணா, front brake pad ரொம்ப தேஞ்சிருக்கு. இதை urgent மாற்றணும். chain loose-ஆக இருக்கு. chain set மாற்றினா ரொம்ப நல்லது. horn work ஆகல. அதை அப்புறம் பார்த்துக்கலாம்.' });
  await garage.click('button.primary', 'Accept the transcript');
  await garage.waitFor(`document.body.innerText.includes('Decide each finding')`);
  for (let i = 0; i < 6 && (await garage.eval<boolean>(`!!document.querySelector('.finding')`)); i += 1) {
    await garage.click('.finding button.primary', 'Accept');
    await sleep(300);
  }
  await garage.size(390, 844);
  await sleep(600);
  // The narrow workspace shows the sticky Send bar on the findings panel.
  if (await garage.eval<boolean>(`!document.querySelector('.sticky-bar [data-action="send"]')?.getClientRects().length && !!document.querySelector('[data-guide-target="tab-findings"]')`)) await garage.click('[data-guide-target="tab-findings"]');
  for (const [w, h] of SIZES) await screenStates(garage, 'mechanic', '.sticky-bar [data-action="send"]', w, h);

  // A voice-highlighted tap-only button (Send) is not under the mic.
  for (const [w, h] of SIZES) {
    await garage.size(w, h);
    await sleep(400);
    await typeCommand(garage, 'send');
    await garage.click('[data-voice="sheet-close"]');
    await garage.waitFor(`!!document.querySelector('[data-voice-highlight="true"]')`, 4000);
    await sleep(900);
    const hi = await rect(garage, '[data-voice-highlight="true"]');
    const mic = await rect(garage, '[data-voice="listen-toggle"]');
    ok(!!hi && !!mic && !meets(hi, mic), `mechanic-${w}x${h} highlighted Send is not under the mic`, { hi, mic });
    await shot(garage, `mechanic-${w}x${h}-highlight`);
  }

  // Send, create the customer link (wide, as screens.ts does), then the customer phone.
  await garage.size(1440, 900);
  await sleep(600);
  await garage.click('.sticky-bar button.primary', 'Send');
  await garage.waitFor(`document.querySelectorAll('.reason-pair .seen').length === 3`);
  await sleep(600);
  await garage.goto(`${BASE}${await garage.eval<string>('location.pathname')}`);
  await garage.waitFor(`!!document.querySelector('[data-action="create-link"]')`);
  {
    const tab = await garage.eval<string | null>(`document.querySelector('[data-action="create-link"]')?.closest('[data-panel]')?.getAttribute('data-panel') ?? null`);
    if (tab && (await garage.eval<boolean>(`!!document.querySelector('[data-guide-target="tab-${tab}"]')`))) await garage.click(`[data-guide-target="tab-${tab}"]`);
  }
  await garage.click('[data-action="create-link"]');
  await garage.waitFor(`document.querySelector('.link-once input')`);
  const link = await garage.eval<string>(`document.querySelector('.link-once input').value`);

  const phone = await chrome.page('customer');
  await phone.size(390, 844);
  await phone.goto(link.replace(/^https?:\/\/[^/]+/, BASE));
  await phone.waitFor(`!!document.querySelector('[data-action="choose"]')`);
  for (const [w, h] of SIZES) await screenStates(phone, 'customer-findings', '[data-gl-bottom-bar] [data-action="choose"]', w, h);
  await phone.click('[data-action="budget"]');
  await phone.waitFor(`!!document.querySelector('[data-action="save-budget"]')`);
  for (const [w, h] of SIZES) await screenStates(phone, 'customer-budget', '[data-gl-bottom-bar] [data-action="save-budget"]', w, h);
} finally {
  chrome.close();
  server.close();
}
writeFileSync(path.join(OUT, 'voice-mobile-check.json'), JSON.stringify({ failures, results }, null, 2));
console.log(`\n${results.length - failures}/${results.length} checks passed; screenshots and JSON in ${OUT}`);
process.exit(failures ? 1 : 0);
