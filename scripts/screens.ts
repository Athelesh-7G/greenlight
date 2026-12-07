// B5 screenshot + accessibility review: boots the real app (server + built client) on STUB speech providers with a
// synthetic seed case (no provider calls, no spend), drives both roles in headless Chrome, captures every screen at
// 390x844 (phone) and 1440x900 (laptop) into docs/screens/<name>.png, also checks long-text wrapping at 320 px, and
// runs axe-core on each screen (serious/critical issues are listed; results in docs/screens/axe.json).
// Run: npm run build && node scripts/screens.ts [round-label]
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/app.ts';
import { loadConfig } from '../server/config.ts';
import { createServices } from '../server/services.ts';
import type { TranslateProvider } from '../src/speech/translate.ts';
import type { TtsProvider } from '../src/speech/tts.ts';

const OUT = 'docs/screens';
const LABEL = process.argv[2] ?? 'final';
const CHROME = process.env['CHROME_BIN'] ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PASS = 'screens-passcode-0001';
const AXE = readFileSync('node_modules/axe-core/axe.min.js', 'utf8');
mkdirSync(OUT, { recursive: true });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
type Json = Record<string, unknown>;

// ---------------- stub providers (synthetic, deterministic) ----------------
function silentWav(ms = 600): Uint8Array {
  const rate = 16000;
  const n = Math.round((rate * ms) / 1000);
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + n * 2, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(n * 2, 40);
  return new Uint8Array(b);
}
const tts: TtsProvider = { label: () => 'stub/tts', synthesize: async () => silentWav() };
let answerCalls = 0;
const translate: TranslateProvider = {
  label: () => 'stub/mayura',
  async translate(text, _source, target) {
    if (target === 'hi-IN') {
      if (/இப்பவே மாத்திடுங்க/.test(text)) return (answerCalls += 1) === 1 ? 'आप brake पहले ही change कर सकते हैं। हम horn बाद में देख सकते हैं।' : 'अभी brake change कर दीजिए। हम horn बाद में देख सकते हैं।';
      if (/brake/i.test(text)) return 'Front brake pad बहुत घिस गया है, इसे अभी urgent बदलना ज़रूरी है।';
      if (/chain/i.test(text)) return 'Chain ढीली है, chain set बदलना अच्छा रहेगा।';
      if (/horn/i.test(text)) return 'Horn काम नहीं कर रहा, इसे बाद में देख लेंगे।';
      return 'ठीक है।';
    }
    if (target === 'ta-IN') {
      if (/पहले ही/.test(text)) return 'நீங்க brake-அ ஏற்கனவே மாத்திக்கலாம். horn-அ அப்புறம் பாக்கலாம்.';
      if (/अभी brake change/.test(text)) return 'Brake-அ இப்பவே மாத்திக்கோங்க. horn-அ அப்புறம் பாக்கலாம்.';
      if (/ब्रेक|brake/i.test(text) && /क्या/.test(text)) return 'பிரேக் இப்பவே மாத்தணுமா? ஹாரன் அப்புறம் பண்ணலாமா?';
      if (/brake/i.test(text)) return 'Front brake pad ரொம்ப தேஞ்சிருக்கு, இப்பவே மாத்தணும்.';
      if (/chain/i.test(text)) return 'Chain லூசா இருக்கு, chain set மாத்துனா நல்லது.';
      if (/horn/i.test(text)) return 'Horn வேலை செய்யல, அப்புறம் பாக்கலாம்.';
      return 'சரி.';
    }
    return text;
  },
};

// ---------------- minimal CDP client ----------------
class Chrome {
  ws!: WebSocket;
  next = 1;
  pending = new Map<number, (v: Json) => void>();
  profile = mkdtempSync(path.join(os.tmpdir(), 'gl-screens-'));
  proc = spawn(CHROME, ['--headless=new', '--remote-debugging-port=9351', `--user-data-dir=${this.profile}`, '--no-first-run', '--mute-audio', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
  async connect() {
    for (let i = 0; i < 50; i += 1) {
      try {
        const r = await fetch('http://127.0.0.1:9351/json/version');
        this.ws = new WebSocket(((await r.json()) as { webSocketDebuggerUrl: string }).webSocketDebuggerUrl);
        await new Promise((res) => this.ws.addEventListener('open', res, { once: true }));
        this.ws.addEventListener('message', (m) => {
          const msg = JSON.parse(String(m.data)) as { id?: number; result?: Json; error?: Json };
          if (msg.id && this.pending.has(msg.id)) {
            this.pending.get(msg.id)!(msg.error ? { __error: msg.error } : (msg.result ?? {}));
            this.pending.delete(msg.id);
          }
        });
        return;
      } catch {
        await sleep(200);
      }
    }
    throw new Error('Chrome did not start');
  }
  send(method: string, params: Json = {}, sessionId?: string): Promise<Json> {
    const id = this.next++;
    this.ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    return new Promise((resolve, reject) => this.pending.set(id, (v) => (v['__error'] ? reject(new Error(`${method}: ${JSON.stringify(v['__error'])}`)) : resolve(v))));
  }
  async page(name: string): Promise<Page> {
    const { browserContextId } = (await this.send('Target.createBrowserContext')) as { browserContextId: string };
    const { targetId } = (await this.send('Target.createTarget', { url: 'about:blank', browserContextId })) as { targetId: string };
    const { sessionId } = (await this.send('Target.attachToTarget', { targetId, flatten: true })) as { sessionId: string };
    const p = new Page(this, name, sessionId);
    await p.cmd('Page.enable');
    await p.cmd('Runtime.enable');
    // B10 (DEC-155): English is the default display; these screens show the bilingual display (stored once)
    await p.cmd('Page.addScriptToEvaluateOnNewDocument', { source: "try { if (!localStorage.getItem('gl_display_customer')) { localStorage.setItem('gl_display_customer', 'both'); localStorage.setItem('gl_display_mechanic', 'both'); } } catch (e) {}" });
    return p;
  }
  close() {
    this.proc.kill();
    setTimeout(() => rmSync(this.profile, { recursive: true, force: true }), 300);
  }
}

class Page {
  readonly c: Chrome;
  readonly name: string;
  readonly session: string;
  constructor(c: Chrome, name: string, session: string) {
    this.c = c;
    this.name = name;
    this.session = session;
  }
  cmd(method: string, params: Json = {}) {
    return this.c.send(method, params, this.session);
  }
  async size(width: number, height: number) {
    await this.cmd('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: width < 800 });
  }
  async eval<T>(expr: string): Promise<T> {
    const r = (await this.cmd('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })) as { result: { value: T }; exceptionDetails?: Json };
    if (r.exceptionDetails) throw new Error(`${this.name} eval failed: ${JSON.stringify(r.exceptionDetails).slice(0, 400)}`);
    return r.result.value;
  }
  async goto(url: string) {
    await this.cmd('Page.navigate', { url });
    await this.waitFor('document.readyState === "complete"');
    await sleep(400);
  }
  async waitFor(expr: string, ms = 15000) {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      if (await this.eval<boolean>(`Boolean(${expr})`).catch(() => false)) return;
      await sleep(100);
    }
    throw new Error(`${this.name}: timed out waiting for ${expr}\n${(await this.eval<string>('document.body.innerText').catch(() => '')).slice(0, 1200)}`);
  }
  waitText(s: string, ms = 15000) {
    return this.waitFor(`document.body.innerText.includes(${JSON.stringify(s)})`, ms);
  }
  async click(selector: string, text = '') {
    const ok = await this.eval<boolean>(`(() => {
      const el = [...document.querySelectorAll(${JSON.stringify(selector)})].find((e) => e.textContent.includes(${JSON.stringify(text)}) && e.getClientRects().length && !e.disabled);
      if (!el) return false;
      el.scrollIntoView({ block: 'center' });
      el.click();
      return true;
    })()`);
    if (!ok) throw new Error(`${this.name}: nothing to click for ${selector} "${text}"`);
    await sleep(250);
  }
  async type(selector: string, value: string) {
    await this.eval(`(() => { const el = [...document.querySelectorAll(${JSON.stringify(selector)})].filter((e) => e.getClientRects().length)[0]; el.scrollIntoView({ block: 'center' }); el.focus(); el.select && el.select(); })()`);
    await this.cmd('Input.insertText', { text: value });
    await sleep(150);
  }
}

// ---------------- capture + axe ----------------
interface AxeResult {
  screen: string;
  violations: Array<{ id: string; impact: string; help: string; nodes: number; targets: string[] }>;
}
const axeResults: AxeResult[] = [];
const shots: string[] = [];
async function capture(p: Page, name: string, width: number, height: number, opts: { full?: boolean; axe?: boolean } = {}) {
  await p.size(width, height);
  await p.eval('window.scrollTo(0, 0)');
  // Full-page: grow the viewport to the page height first, so sticky bars sit at the end of the content (where a
  // phone shows them after scrolling) instead of freezing mid-page.
  let shotHeight = height;
  if (opts.full !== false) {
    shotHeight = Math.max(height, await p.eval<number>('document.documentElement.scrollHeight'));
    await p.cmd('Emulation.setDeviceMetricsOverride', { width, height: shotHeight, deviceScaleFactor: 2, mobile: width < 800 });
    await sleep(300);
  }
  const { data } = (await p.cmd('Page.captureScreenshot', { format: 'png' })) as { data: string };
  if (opts.full !== false) await p.size(width, height);
  const file = `${name}-${width}x${height}.png`;
  writeFileSync(path.join(OUT, file), Buffer.from(data, 'base64'));
  shots.push(file);
  if (opts.axe !== false) {
    await p.eval(`window.axe ? true : (eval(${JSON.stringify(AXE)}), true)`);
    const v = await p.eval<AxeResult['violations']>(`axe.run(document, { resultTypes: ['violations'] }).then((r) => r.violations.map((x) => ({ id: x.id, impact: x.impact, help: x.help, nodes: x.nodes.length, targets: x.nodes.slice(0, 4).map((n) => String(n.target)) })))`);
    axeResults.push({ screen: file, violations: v });
    const bad = v.filter((x) => x.impact === 'serious' || x.impact === 'critical');
    console.log(`${file}: axe ${v.length} violation(s), ${bad.length} serious/critical${bad.length ? ` -> ${bad.map((b) => `${b.id}(${b.nodes})`).join(', ')}` : ''}`);
  } else console.log(file);
}
/** Elements wider than the viewport (text that does not wrap) at a given width. */
async function overflowAt(p: Page, width: number): Promise<string[]> {
  await p.size(width, 700);
  await sleep(300);
  return p.eval<string[]>(`[...document.querySelectorAll('body *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > window.innerWidth + 1 && getComputedStyle(e).position !== 'fixed'; }).slice(0, 8).map((e) => e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.split(' ').join('.') : ''))`);
}

// ---------------- run ----------------
const dir = mkdtempSync(path.join(os.tmpdir(), 'gl-screens-data-'));
const config = loadConfig({ SARVAM_API_KEY: 'screens-fake-key-not-real', GARAGE_PASSCODE: PASS, DATA_DIR: path.join(dir, 'data'), CLIENT_DIST: path.resolve('client/dist') });
const services = await createServices(config, { ttsProvider: tts, translateProvider: translate, sttProvider: null, log: () => {} });
const server = createApp(services).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const BASE = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
const chrome = new Chrome();
const overflow: Record<string, string[]> = {};
try {
  await chrome.connect();
  const visitor = await chrome.page('visitor');
  await visitor.size(390, 844);
  await visitor.goto(`${BASE}/`);
  await visitor.waitText('How it works');
  await capture(visitor, 'landing', 390, 844);
  await capture(visitor, 'landing', 1440, 900);
  overflow['landing'] = await overflowAt(visitor, 320);
  await visitor.goto(`${BASE}/diag/mic`);
  await capture(visitor, 'diag-mic', 390, 844);
  await visitor.goto(`${BASE}/verify`);
  await capture(visitor, 'verify-empty', 390, 844);
  await visitor.click('button[data-action="load-sample"]');
  await visitor.waitFor(`document.querySelector('[data-verdict="VALID"]')`);
  await capture(visitor, 'verify-valid', 390, 844);
  await capture(visitor, 'verify-valid', 1440, 900);
  overflow['verify-valid'] = await overflowAt(visitor, 320);
  await visitor.click('button[data-action="tamper"]');
  await visitor.waitFor(`document.querySelector('[data-verdict="INVALID"]')`);
  await capture(visitor, 'verify-tampered', 1440, 900);
  await capture(visitor, 'verify-tampered', 390, 844);

  // Garage: login screen, then sign in.
  const garage = await chrome.page('garage');
  await garage.size(1440, 900);
  await garage.goto(`${BASE}/garage`);
  await garage.waitText('Garage passcode');
  await capture(garage, 'garage-login', 1440, 900);
  await capture(garage, 'garage-login', 390, 844);
  await garage.type('input[type=password]', PASS);
  await garage.click('button', 'Open the garage');
  await garage.waitText('Recent cases');
  await capture(garage, 'garage-cases-empty', 390, 844);
  await garage.type('form input', 'Sample scooter (synthetic)');
  await garage.click('button[type=submit]', 'New case');
  await garage.waitText('What the mechanic found');
  await capture(garage, 'garage-case-new', 1440, 900);
  await capture(garage, 'garage-case-new', 390, 844);

  // Typed findings (the seed transcript), then decide.
  await garage.size(1440, 900);
  await garage.click('.composer [data-action="type-instead"]', 'Type instead');
  await garage.type('.review-transcript textarea', 'அண்ணா, front brake pad ரொம்ப தேஞ்சிருக்கு. இதை urgent மாற்றணும். chain loose-ஆக இருக்கு. chain set மாற்றினா ரொம்ப நல்லது. horn work ஆகல. அதை அப்புறம் பார்த்துக்கலாம்.');
  await capture(garage, 'garage-transcript', 390, 844);
  await garage.size(1440, 900);
  await garage.click('button.primary', 'Accept the transcript');
  await garage.waitText('Decide each finding');
  await capture(garage, 'garage-findings', 1440, 900);
  await capture(garage, 'garage-findings', 390, 844);
  overflow['garage-findings'] = await overflowAt(garage, 320);
  await garage.size(1440, 900);
  for (let i = 0; i < 6; i += 1) {
    const has = await garage.eval<boolean>(`Boolean(document.querySelector('.finding'))`);
    if (!has) break;
    await garage.click('.finding button.primary', 'Accept');
    await sleep(300);
  }
  await garage.click('.sticky-bar button.primary', 'Send');
  await garage.waitFor(`document.querySelectorAll('.reason-pair .seen').length === 3`);
  await sleep(600);
  await garage.goto(`${BASE}${await garage.eval<string>('location.pathname')}`);
  await garage.waitFor(`document.body.innerText.includes('Tamil check')`);
  {
    // Phase 2 (B5, DEC-174): in a Live case the link card sits in the findings panel (narrow) or at the top (wide); open
    // whichever tab holds the create-link button, if the layout has tabs at all.
    const linkTab = await garage.eval<string | null>(`document.querySelector('[data-action="create-link"]')?.closest('[data-panel="findings"], [data-panel="session"]')?.getAttribute('data-panel') ?? null`);
    if (linkTab && (await garage.eval<boolean>(`!!document.querySelector('[data-guide-target="tab-${linkTab}"]')`))) await garage.click(`[data-guide-target="tab-${linkTab}"]`);
  }
  await garage.click('button.primary', 'Create customer link');
  await garage.waitFor(`document.querySelector('.link-once input')`);
  const link = await garage.eval<string>(`document.querySelector('.link-once input').value`);
  await capture(garage, 'garage-sent', 1440, 900);
  await capture(garage, 'garage-sent', 390, 844);

  // Customer on the phone.
  const phone = await chrome.page('customer');
  await phone.size(390, 844);
  await phone.goto(link.replace(/^https?:\/\/[^/]+/, BASE));
  await phone.waitText('सेल्वम के बताए काम');
  await capture(phone, 'customer-findings', 390, 844);
  overflow['customer-findings'] = await overflowAt(phone, 320);
  await capture(phone, 'customer-findings', 320, 700, { axe: false });
  await phone.size(390, 844);
  await phone.click('.speak button.link-inline', 'लिखकर बताइए');
  await phone.type('.speak textarea', 'ब्रेक अभी बदलना ज़रूरी है क्या? हॉर्न बाद में हो सकता है?');
  await phone.click('.speak button.secondary', 'आगे');
  await phone.waitFor(`document.querySelector('.heard')`);
  await capture(phone, 'customer-ask-heard', 390, 844);
  await phone.size(390, 844);
  await phone.click('.heard button.primary', 'सवाल भेजिए');
  await phone.waitText('सेल्वम के जवाब का इंतज़ार');

  // Garage answers: the first preview trips the meaning gate (stub inversion), Translate again passes.
  await garage.size(1440, 900);
  if (await garage.eval<boolean>(`!!document.querySelector('[data-guide-target="tab-conversation"]')`)) await garage.click('[data-guide-target="tab-conversation"]');
  await garage.waitText('Machine-translated from Hindi', 20000);
  await garage.click('.qa [data-action="type-instead"]', 'Type instead');
  await garage.type('.qa textarea', 'பிரேக்கை இப்பவே மாத்திடுங்க. ஹாரனை அப்புறம் பார்த்துக்கலாம்.');
  await garage.click('.qa button.primary', 'Check translation');
  await garage.waitFor(`document.querySelector('[data-gate="warn"]')`);
  await capture(garage, 'garage-answer-gate', 1440, 900);
  await capture(garage, 'garage-answer-gate', 390, 844);
  await garage.size(1440, 900);
  await sleep(600); // the workspace re-lays out to two columns (ResizeObserver) before the gate is on screen
  await garage.click('.gate button', 'Translate again');
  await garage.waitFor(`document.querySelector('[data-gate="pass"]')`);
  await capture(garage, 'garage-answer-pass', 1440, 900, { full: false });
  await garage.click('.preview button.primary', 'Send answer');
  await phone.waitText('सेल्वम का जवाब', 20000);
  await capture(phone, 'customer-answer', 390, 844);

  // Budget, choose, review, confirm.
  await phone.size(390, 844);
  await phone.click('.action-bar button.secondary', 'बजट');
  await phone.waitText('आपका बजट');
  await phone.click('.quick-chips button', '₹700');
  await phone.waitText('आपका बजट 700 रुपये है।');
  await capture(phone, 'customer-budget', 390, 844);
  await phone.size(390, 844);
  await phone.click('.action-bar button', 'काम चुनिए');
  await phone.waitText('कौन से काम करवाने हैं?');
  await phone.eval(`[...document.querySelectorAll('.check input')].slice(0, 2).forEach((c) => c.click())`);
  await phone.eval(`(() => { const b = [...document.querySelectorAll('.later-toggle')][0]; b && b.click(); })()`);
  await sleep(300);
  await capture(phone, 'customer-choose', 390, 844);
  await phone.size(390, 844);
  await phone.click('.action-bar button.primary');
  await phone.waitFor(`document.querySelector('button.confirm') && !document.querySelector('button.confirm').disabled`, 20000);
  await sleep(800);
  await capture(phone, 'customer-review', 390, 844, { full: false });
  await capture(phone, 'customer-review-full', 390, 844);
  overflow['customer-review'] = await overflowAt(phone, 320);
  await capture(phone, 'customer-review', 320, 700, { full: false, axe: false });
  await phone.size(390, 844);
  await phone.click('button.confirm');
  await phone.waitText('सेल्वम आपकी पुष्टि देख सकते हैं।');
  await capture(phone, 'customer-confirmed', 390, 844);
  await phone.size(390, 844);
  await phone.click('button[data-action="open-receipt"]');
  await phone.waitFor(`document.querySelector('.receipt')`);
  await capture(phone, 'customer-receipt', 390, 844);
  overflow['customer-receipt'] = await overflowAt(phone, 320);

  await garage.size(1440, 900);
  await garage.waitText('confirmed work worth', 20000);
  await capture(garage, 'garage-confirmed', 1440, 900);
  await capture(garage, 'garage-confirmed', 390, 844);
  await garage.size(1440, 900);
  await garage.click('a[data-action="garage-receipt"]', 'Open the receipt');
  await garage.waitFor(`document.querySelector('.receipt')`);
  await capture(garage, 'garage-receipt', 1440, 900);

  // Price change after confirmation: the customer's banner and the updated record.
  await garage.goto(`${BASE}${(await garage.eval<string>('location.pathname')).replace(/\/receipt$/, '')}`);
  await garage.waitText('Repair items for');
  await garage.click('.item-card button.secondary', 'Edit');
  await garage.type('.edit input', '480');
  await garage.click('.edit button.primary', 'Apply change');
  await phone.waitFor(`document.querySelector('[data-banner="price_changed"]')`, 20000);
  await capture(phone, 'customer-price-changed', 390, 844);
  await garage.waitText('to confirm the new price', 20000); // B10 Phase 5 banner title
  await garage.click('a[data-action="garage-receipt"]', 'Open the receipt');
  await garage.waitText('Updated record');
  await capture(garage, 'garage-receipt-updated', 1440, 900);

  // Garage case list with a case.
  await garage.goto(`${BASE}/garage`);
  await garage.waitText('Recent cases');
  await capture(garage, 'garage-cases', 1440, 900);
  await capture(garage, 'garage-cases', 390, 844);

  // Expired customer link: a fresh context with a dead cookie gets the plain message, never a blank page.
  const stranger = await chrome.page('stranger');
  await stranger.size(390, 844);
  await stranger.goto(`${BASE}/c`);
  await stranger.waitFor(`document.querySelector('[data-neutral="link"]')`);
  await capture(stranger, 'customer-link-expired', 390, 844);

  const serious = axeResults.flatMap((r) => r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => ({ screen: r.screen, ...v })));
  writeFileSync(path.join(OUT, 'axe.json'), `${JSON.stringify({ script: 'scripts/screens.ts', round: LABEL, run_at: new Date().toISOString(), axe_version: '4.14.1', screens: axeResults, serious_or_critical: serious, overflow_at_320px: overflow }, null, 2)}\n`);
  console.log(`\nSCREENS (${LABEL}): ${shots.length} captured in ${OUT}/; axe serious/critical: ${serious.length}`);
  for (const [k, v] of Object.entries(overflow)) console.log(`overflow at 320 px, ${k}: ${v.length ? v.join(', ') : 'none'}`);
} finally {
  chrome.close();
  server.close();
  services.stop();
  rmSync(dir, { recursive: true, force: true });
}
process.exit(0);
