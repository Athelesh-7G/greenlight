// DEC-350: at 390x844 the price-sanity note (mechanic item card) never sits under the sticky Send bar or the voice mic
// button. Boots the real app in-process on port 3240 (built client, GL_VOICE=1 so the mic is shown, STUB translate/TTS,
// no speech-to-text, no provider calls, no spend), types the seed transcript, accepts the findings, then sets the brake
// pad price to ₹4,500 (card ₹450) through the edit form by taps and typing. With the note scrolled to the centre and to
// the nearest visible edge it asserts by bounding boxes and a hit test that the note is clear of the Send bar and the
// mic, and that Send stays enabled (the note never blocks). Reuses voice-mobile-check.ts tooling (scripts/lib/cdp.ts).
// Screenshots + JSON: /tmp/gl-price-sanity/. Usage: npm run build && node scripts/price-sanity-mobile-check.ts
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/app.ts';
import { loadConfig } from '../server/config.ts';
import { createServices } from '../server/services.ts';
import type { TranslateProvider } from '../src/speech/translate.ts';
import type { TtsProvider } from '../src/speech/tts.ts';
import { Chrome, sleep, type Page } from './lib/cdp.ts';

const OUT = '/tmp/gl-price-sanity';
mkdirSync(OUT, { recursive: true });
const PASS = 'price-sanity-passcode-01';
const PORT = 3240;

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
const results: Array<{ check: string; pass: boolean; info?: true; detail?: unknown }> = [];
let failures = 0;
/** Gated size: 390x844. 360x740 runs as information only: there the top chrome leaves the workspace scroller so short
 *  that its centre lies behind the Send bar for every element (a layout fact, not this note's), so its rows never fail
 *  the run but are reported as "info". */
let infoOnly = false;
const ok = (c: boolean, check: string, detail?: unknown) => {
  results.push({ check, pass: c, ...(infoOnly ? { info: true as const } : {}), ...(detail !== undefined ? { detail } : {}) });
  console.log(`${c ? 'ok  ' : infoOnly ? 'info' : 'FAIL'} ${check}${!c && detail !== undefined ? ` -> ${JSON.stringify(detail)}` : ''}`);
  if (!c && !infoOnly) failures += 1;
};
const rect = (p: Page, sel: string) =>
  p.eval<Rect>(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(sel)})].find((x) => x.getClientRects().length); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`);
const meets = (a: NonNullable<Rect>, b: NonNullable<Rect>) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const NOTE = '[data-price-sanity]';

async function assertClear(p: Page, tag: string, w: number, h: number) {
  const note = await rect(p, NOTE);
  const bar = await rect(p, '.sticky-bar');
  const send = await rect(p, '.sticky-bar [data-action="send"]');
  const mic = await rect(p, '[data-voice="listen-toggle"]');
  ok(note !== null, `${tag}: note present`);
  ok(bar !== null && send !== null, `${tag}: sticky Send bar present`);
  ok(mic !== null, `${tag}: mic button present`);
  if (!note) return;
  ok(note.y >= 0 && note.y + note.h <= h && note.x >= 0 && note.x + note.w <= w + 1, `${tag}: note inside the viewport`, note);
  if (bar) ok(!meets(note, bar), `${tag}: note clear of the sticky Send bar`, { note, bar });
  if (mic) ok(!meets(note, mic), `${tag}: note clear of the mic button`, { note, mic });
  const hit = await p.eval<boolean>(`(() => { const n = document.querySelector(${JSON.stringify(NOTE)}); const r = n.getBoundingClientRect(); const pts = [[r.x + 6, r.y + r.height / 2], [r.x + r.width / 2, r.y + r.height / 2], [r.x + r.width - 6, r.y + r.height / 2]]; return pts.every(([x, y]) => { const e = document.elementFromPoint(x, y); return !!e && n.contains(e); }); })()`);
  ok(hit, `${tag}: note hit-tests to itself (nothing on top of it)`);
  const sendOn = await p.eval<boolean>(`(() => { const b = document.querySelector('.sticky-bar [data-action="send"]'); return !!b && !b.disabled; })()`);
  ok(sendOn, `${tag}: Send stays enabled (the note never blocks)`);
}

const dir = mkdtempSync(path.join(os.tmpdir(), 'gl-price-sanity-'));
const config = loadConfig({ SARVAM_API_KEY: 'price-sanity-fake-key-not-real', GARAGE_PASSCODE: PASS, DATA_DIR: path.join(dir, 'data'), CLIENT_DIST: path.resolve('client/dist'), GL_VOICE: '1' });
const services = await createServices(config, { ttsProvider: tts, translateProvider: translate, sttProvider: null, log: () => {} });
const server = createApp(services).listen(PORT, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const BASE = `http://127.0.0.1:${PORT}`;
const chrome = new Chrome(9491);
try {
  await chrome.connect();
  const g = await chrome.page('garage');
  await g.size(1440, 900);
  await g.goto(`${BASE}/garage`);
  await g.waitFor(`document.body.innerText.includes('Garage passcode')`);
  await g.eval(`document.querySelector('input[type=password]').focus()`);
  await g.cmd('Input.insertText', { text: PASS });
  await g.click('button', 'Open the garage');
  await g.waitFor(`document.body.innerText.includes('Recent cases')`);
  await g.eval(`document.querySelector('form input').focus()`);
  await g.cmd('Input.insertText', { text: 'Price sanity check (synthetic)' });
  await g.click('button[type=submit]', 'New case');
  await g.waitFor(`document.body.innerText.includes('What the mechanic found')`);
  await g.click('.composer [data-action="type-instead"]');
  await g.eval(`document.querySelector('.review-transcript textarea').focus()`);
  await g.cmd('Input.insertText', { text: 'அண்ணா, front brake pad ரொம்ப தேஞ்சிருக்கு. இதை urgent மாற்றணும். chain loose-ஆக இருக்கு. chain set மாற்றினா ரொம்ப நல்லது. horn work ஆகல. அதை அப்புறம் பார்த்துக்கலாம்.' });
  await g.click('button.primary', 'Accept the transcript');
  await g.waitFor(`document.body.innerText.includes('Decide each finding')`);
  for (let i = 0; i < 6 && (await g.eval<boolean>(`!!document.querySelector('.finding')`)); i += 1) {
    await g.click('.finding button.primary', 'Accept');
    await sleep(300);
  }
  await g.waitFor(`!!document.querySelector('[data-action="edit-item"][data-key="brake_pad_set"]')`);
  ok(!(await g.eval<boolean>(`!!document.querySelector(${JSON.stringify(NOTE)})`)), 'no note while every price is the card price');
  // Type the classic typo: ₹4,500 for the ₹450 brake pad set.
  await g.click('[data-action="edit-item"][data-key="brake_pad_set"]');
  await g.waitFor(`!!document.querySelector('[data-field="price"]')`);
  await g.eval(`(() => { const i = document.querySelector('[data-field="price"]'); i.focus(); i.select(); })()`);
  await g.cmd('Input.insertText', { text: '4500' });
  await g.click('[data-action="apply-change"]');
  await g.waitFor(`!!document.querySelector(${JSON.stringify(NOTE)})`, 5000);
  const text = await g.eval<string>(`document.querySelector(${JSON.stringify(NOTE)}).innerText`);
  ok(text.includes('₹450') && text.includes('₹4,500'), 'note names the card price and the set price', text);
  ok((await g.eval<number>(`document.querySelectorAll(${JSON.stringify(NOTE)}).length`)) === 1, 'exactly one note (only the brake pad card)');

  for (const [w, h] of [[390, 844], [360, 740]] as const) {
    infoOnly = w === 360;
    await g.size(w, h);
    await sleep(600);
    if (await g.eval<boolean>(`!document.querySelector('.sticky-bar [data-action="send"]')?.getClientRects().length && !!document.querySelector('[data-guide-target="tab-findings"]')`)) await g.click('[data-guide-target="tab-findings"]');
    await sleep(400);
    for (const block of ['center', 'nearest', 'end'] as const) {
      // 'end' = the note scrolled as low as the scroller lets a person see it (its scroll container's bottom edge).
      await g.eval(`document.querySelector(${JSON.stringify(NOTE)}).scrollIntoView({ block: ${JSON.stringify(block)} })`);
      await sleep(400);
      await assertClear(g, `${w}x${h} note scrolled ${block}`, w, h);
      writeFileSync(path.join(OUT, `mechanic-${w}x${h}-${block}.png`), await g.screenshot());
    }
    // The note's horizontal extent never meets the mic's column, so no scroll position can put it under the mic.
    const n = await rect(g, NOTE);
    const m = await rect(g, '[data-voice="listen-toggle"]');
    ok(!!n && !!m && n.x + n.w <= m.x, `${w}x${h}: note ends left of the mic column (any scroll position)`, { note: n, mic: m });
    // Sweep the note's scroll container through every position: whenever the note is on screen, it never meets the mic.
    const sweep = await g.eval<{ steps: number; hits: number }>(`(() => {
      const n = document.querySelector(${JSON.stringify(NOTE)}); const m = document.querySelector('[data-voice="listen-toggle"]').getBoundingClientRect();
      let sc = n.parentElement; while (sc && !(sc.scrollHeight > sc.clientHeight + 1 && getComputedStyle(sc).overflowY !== 'visible')) sc = sc.parentElement;
      const el = sc ?? document.scrollingElement; let steps = 0, hits = 0;
      for (let y = 0; y <= el.scrollHeight; y += 8) { el.scrollTop = y; steps++; const r = n.getBoundingClientRect();
        if (r.x < m.x + m.width && m.x < r.x + r.width && r.y < m.y + m.height && m.y < r.y + r.height) hits++; }
      return { steps, hits }; })()`);
    ok(sweep.steps > 1 && sweep.hits === 0, `${w}x${h}: scroll sweep, note never under the mic`, sweep);
  }
} finally {
  chrome.close();
  server.close();
}
writeFileSync(path.join(OUT, 'price-sanity-mobile-check.json'), JSON.stringify({ failures, results }, null, 2));
const info = results.filter((r) => r.info && !r.pass).length;
console.log(`\n${failures} gated failures, ${info} informational (360x740) misses, ${results.length} checks; screenshots and JSON in ${OUT}`);
process.exit(failures ? 1 : 0);
