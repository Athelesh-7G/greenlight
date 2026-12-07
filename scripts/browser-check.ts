// Drives the real UI in headless Chrome through the DevTools Protocol: two isolated browser contexts (like two
// browser profiles), garage at laptop size and customer at iPhone size, trusted mouse/keyboard input.
// Run against a running app: node --env-file=.env scripts/browser-check.ts [base-url]
// Screenshots go to out/b2/ (git-ignored). Never prints the passcode or the link token.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const BASE = process.argv[2] ?? 'http://localhost:3000';
const PASSCODE = (process.env['GARAGE_PASSCODE'] ?? '').trim();
const CHROME = process.env['CHROME_BIN'] ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 9333;
const OUT = 'out/b2';
mkdirSync(OUT, { recursive: true });

type Json = Record<string, unknown>;
let step = 0;
function ok(cond: unknown, what: string): void {
  step += 1;
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${step}. ${what}`);
  if (!cond) throw new Error(what);
}

const profile = mkdtempSync(path.join(os.tmpdir(), 'gl-chrome-'));
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--mute-audio', 'about:blank'], { stdio: 'ignore' });

async function wsUrl(): Promise<string> {
  for (let i = 0; i < 50; i += 1) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/json/version`);
      return ((await r.json()) as { webSocketDebuggerUrl: string }).webSocketDebuggerUrl;
    } catch {
      await new Promise((r) => setTimeout(r, 200));
    }
  }
  throw new Error('Chrome did not start');
}

const ws = new WebSocket(await wsUrl());
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let nextId = 1;
const pending = new Map<number, (v: Json) => void>();
ws.addEventListener('message', (m) => {
  const msg = JSON.parse(String(m.data)) as { id?: number; result?: Json; error?: Json };
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)!(msg.error ? { __error: msg.error } : (msg.result ?? {}));
    pending.delete(msg.id);
  }
});
function send(method: string, params: Json = {}, sessionId?: string): Promise<Json> {
  const id = nextId++;
  ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
  return new Promise((resolve, reject) =>
    pending.set(id, (v) => {
      if (v['__error']) reject(new Error(`${method}: ${JSON.stringify(v['__error'])}`));
      else resolve(v);
    }),
  );
}

class Page {
  readonly name: string;
  readonly session: string;
  constructor(name: string, session: string) {
    this.name = name;
    this.session = session;
  }
  static async open(name: string, width: number, height: number, mobile: boolean): Promise<Page> {
    const { browserContextId } = (await send('Target.createBrowserContext')) as { browserContextId: string };
    const { targetId } = (await send('Target.createTarget', { url: 'about:blank', browserContextId })) as { targetId: string };
    const { sessionId } = (await send('Target.attachToTarget', { targetId, flatten: true })) as { sessionId: string };
    const p = new Page(name, sessionId);
    await p.cmd('Page.enable');
    await p.cmd('Runtime.enable');
    // B10 (DEC-155): English is the default display; these checks read Deepak's Hindi and Selvam's Tamil, so both
    // sides use the bilingual display (stored once, as a person choosing it would)
    await p.cmd('Page.addScriptToEvaluateOnNewDocument', { source: "try { if (!localStorage.getItem('gl_display_customer')) { localStorage.setItem('gl_display_customer', 'both'); localStorage.setItem('gl_display_mechanic', 'both'); } } catch (e) {}" });
    await p.cmd('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile });
    if (mobile) await p.cmd('Emulation.setTouchEmulationEnabled', { enabled: false });
    return p;
  }
  cmd(method: string, params: Json = {}) {
    return send(method, params, this.session);
  }
  async eval<T>(expr: string): Promise<T> {
    const r = (await this.cmd('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })) as { result: { value: T }; exceptionDetails?: Json };
    if (r.exceptionDetails) throw new Error(`eval failed: ${JSON.stringify(r.exceptionDetails).slice(0, 300)}`);
    return r.result.value;
  }
  async goto(url: string) {
    await this.cmd('Page.navigate', { url });
    await this.waitFor('document.readyState === "complete"');
  }
  async waitFor(expr: string, ms = 8000): Promise<void> {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      if (await this.eval<boolean>(`Boolean(${expr})`).catch(() => false)) return;
      await new Promise((r) => setTimeout(r, 100));
    }
    const seen = await this.eval<string>(`[...document.querySelectorAll('button')].filter((b) => b.getClientRects().length).map((b) => (b.disabled ? '[disabled] ' : '') + b.textContent.trim()).join(' | ')`).catch(() => '');
    const body = await this.eval<string>('document.body.innerText').catch(() => '');
    throw new Error(`${this.name}: timed out waiting for ${expr}\n  buttons: ${seen.slice(0, 900)}\n  text: ${body.replace(/\s+/g, ' ').slice(0, 1500)}`);
  }
  text(): Promise<string> {
    return this.eval<string>('document.body.innerText');
  }
  async waitText(s: string, ms = 8000) {
    await this.waitFor(`document.body.innerText.includes(${JSON.stringify(s)})`, ms);
  }
  /** Trusted click (real mouse events) on the first visible element matching selector + text. */
  async click(selector: string, text = '', nth = 0) {
    const rect = await this.eval<{ x: number; y: number } | null>(`(() => {
      const els = [...document.querySelectorAll(${JSON.stringify(selector)})].filter((e) => e.textContent.includes(${JSON.stringify(text)}) && e.getClientRects().length);
      const el = els[${nth}];
      if (!el) return null;
      el.scrollIntoView({ block: 'center' });
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      const hit = document.elementFromPoint(x, y);
      if (hit && !el.contains(hit)) console.warn('click target covered by', hit.outerHTML.slice(0, 160));
      return { x, y, covered: hit && !el.contains(hit) ? hit.outerHTML.slice(0, 160) : null };
    })()`);
    if (rect && (rect as { covered?: string | null }).covered) console.log(`     (${this.name}: ${selector} "${text}" is covered by ${(rect as { covered?: string | null }).covered})`);
    if (!rect) throw new Error(`${this.name}: nothing to click for ${selector} "${text}"`);
    for (const type of ['mousePressed', 'mouseReleased']) await this.cmd('Input.dispatchMouseEvent', { type, x: rect.x, y: rect.y, button: 'left', clickCount: 1 });
    await new Promise((r) => setTimeout(r, 150));
  }
  async type(selector: string, value: string) {
    await this.eval(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); el.focus(); el.select && el.select(); })()`);
    await this.cmd('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 });
    await this.cmd('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 });
    await this.cmd('Input.insertText', { text: value });
  }
  async shot(file: string) {
    const { data } = (await this.cmd('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true })) as { data: string };
    writeFileSync(path.join(OUT, file), Buffer.from(data, 'base64'));
  }
}

try {
  const garage = await Page.open('garage', 1280, 1000, false);
  const phone = await Page.open('customer', 390, 844, true);

  await garage.goto(`${BASE}/`);
  await garage.waitText('Greenlight');
  // B8: the home page leads with the positioning; in Live mode its primary action opens the garage workspace.
  ok((await garage.text()).includes('India runs on two wheels') && (await garage.text()).includes('Open the garage workspace'), 'landing page renders (headline, "Open the garage workspace" in Live mode)');
  await garage.goto(`${BASE}/garage`);
  await garage.waitFor(`document.body.innerText.includes('Garage passcode') || document.body.innerText.includes('New case')`);
  if (await garage.eval<boolean>('document.body.innerText.includes("Garage passcode")')) {
    await garage.type('input[type=password]', PASSCODE);
    await garage.click('button', 'Open the garage');
  }
  await garage.waitText('New case');
  ok(true, 'garage: logged in, case list shown');
  await garage.type('form input', 'Demo bike (browser check)');
  await garage.click('button[type=submit]', 'New case');
  await garage.waitText('What the mechanic found');
  ok(true, 'garage: new case opened');
  // B9: "Add a repair item" is an open module.
  for (const [label, urgency] of [['Brake pad set', 'Fix now'], ['Chain set', 'Not stated'], ['Horn', 'Can wait']] as const) {
    await garage.click('.pick', label);
    await garage.click('.segmented button', urgency);
    await garage.click('button.primary', `Add ${label}`);
    await garage.waitFor(`[...document.querySelectorAll('.item-card')].some((c) => c.textContent.includes(${JSON.stringify(label)}))`);
  }
  ok((await garage.text()).includes('பிரேக் பேட் செட்'), 'garage: 3 findings added; Tamil names beside English');
  await garage.click('button.primary', 'Send 3 to');
  await garage.waitFor(`![...document.querySelectorAll('.pill')].some((b) => b.textContent.includes('Draft'))`);
  // B8: the link is in the workspace's "Customer & session" module.
  {
    // Phase 2 (B5, DEC-174): in a Live case the link card sits in the findings panel (narrow) or at the top (wide); open
    // whichever tab holds the create-link button, if the layout has tabs at all.
    const linkTab = await garage.eval<string | null>(`document.querySelector('[data-action="create-link"]')?.closest('[data-panel="findings"], [data-panel="session"]')?.getAttribute('data-panel') ?? null`);
    if (linkTab && (await garage.eval<boolean>(`!!document.querySelector('[data-guide-target="tab-${linkTab}"]')`))) await garage.click(`[data-guide-target="tab-${linkTab}"]`);
  }
  await garage.click('button.primary', 'Create customer link');
  await garage.waitFor(`document.querySelector('.link-once input')`);
  const link = await garage.eval<string>(`document.querySelector('.link-once input').value`);
  ok(link.startsWith(`${BASE}/c/`) && (await garage.eval<boolean>(`Boolean(document.querySelector('.link-once img[src^="data:image/png"]'))`)), 'garage: link shown once with a QR code');
  await garage.shot('1-garage-sent.png');

  await phone.goto(link);
  await phone.waitText('ब्रेक पैड सेट');
  ok((await phone.eval<string>('location.pathname')) === '/c', 'customer: token exchanged, address bar shows /c only');
  ok((await phone.text()).includes('मैकेनिक ने इसे ज़रूरी बताया'), 'customer: Hindi items with the urgent chip on brake only');
  await phone.shot('2-customer-items.png');
  await phone.click('button', 'बजट बताइए');
  await phone.click('.chip-button', '₹700');
  await phone.waitText('आपका बजट 700 रुपये है।');
  ok((await phone.text()).includes('₹570'), 'customer: budget ₹700 -> options shown');
  await phone.shot('3-customer-budget.png');
  await phone.click('.option-card', '₹570');
  await phone.waitText('कौन से काम करवाने हैं?');
  await phone.click('.later-toggle', 'बाद में');
  await phone.click('button.primary', 'देखिए और पक्का कीजिए');
  await phone.waitFor(`document.querySelector('button.confirm') && !document.querySelector('button.confirm').disabled`);
  ok((await phone.eval<string>(`document.querySelector('button.confirm').textContent`)).includes('Confirm ₹570'), 'customer: review screen, Confirm ₹570 enabled');
  // B3: the read-back is prefetched; the button says "Preparing audio…" until it is ready.
  await phone.waitFor(`document.querySelector('[data-audio-state]')?.dataset.audioState === 'ready'`, 30000);
  await phone.click('button', 'सुनिए');
  await phone.waitFor(`(() => { const a = document.querySelector('audio'); return a && a.duration > 0 && !a.paused; })()`, 15000).then(
    () => ok(true, 'customer: spoken read-back plays (audio element playing, user-gesture click)'),
    async () => ok(false, `customer: audio did not play (${await phone.text().then((t) => t.slice(0, 120))})`),
  );
  // B7: the display toggle (हिंदी + English | हिंदी | English, radios in that order). The default shows Hindi with its
  // English twin; "English" shows English only.
  const reviewEn = 'Review your selection. Tap Confirm only if the selection and amount are correct.';
  ok((await phone.text()).includes('अपना चयन देखिए') && (await phone.text()).includes(reviewEn), 'customer: default display (हिंदी + English) shows the Hindi review line with its English twin');
  await phone.click('[aria-label="Screen language"] button[role="radio"]', '', 2);
  await phone.waitText(reviewEn);
  ok((await phone.eval<string>(`document.querySelector('[aria-label="Screen language"] [aria-checked="true"]').textContent`)).includes('English'), 'customer: English display selected; the English review line is shown');
  await phone.shot('4-customer-review-en.png');
  await phone.click('[aria-label="Screen language"] button[role="radio"]', '', 0);
  await phone.click('button.confirm');
  await phone.waitText('आपने ये काम पक्के किए');
  ok((await phone.text()).includes('आपने 570 रुपये के काम पक्के किए।'), 'customer: confirmed screen with the template');
  await phone.shot('5-customer-confirmed.png');

  await garage.waitText('Deepak confirmed work worth ₹570');
  ok((await garage.text()).includes('தீபக் ₹570 மதிப்புள்ள வேலைகளை உறுதி செய்தார்'), 'garage: live confirmed banner, third person, with the Tamil line');

  // Mechanic changes the brake price after confirmation.
  await garage.click('.item-card button', 'Edit', 0);
  ok((await garage.text()).includes('Changing a confirmed item asks Deepak to confirm again'), 'garage: warning before editing a confirmed item');
  await garage.type('.edit input', '480');
  await garage.click('button.primary', 'Apply change');
  await garage.waitText('Needs re-confirmation');
  await garage.shot('6-garage-reauth.png');
  await phone.waitText('सेल्वम ने कीमत या विवरण बदला है', 8000);
  ok((await phone.text()).includes('₹480'), 'customer: price-changed banner arrives live; new price shown');
  // B10 Phase 5: with no tap on the phone, it is already on the re-confirm screen with the banner (and its cue)
  const auto = await phone.eval<{ step: string | null; banner: boolean; cue: boolean; top: number }>(`({ step: document.querySelector('main[data-customer-step]')?.getAttribute('data-customer-step') ?? null, banner: !!document.querySelector('[data-banner="price_changed"]'), cue: !!document.querySelector('[data-banner="price_changed"][data-attention="yes"]'), top: Math.round(document.querySelector('[data-banner="price_changed"]').getBoundingClientRect().top) })`);
  ok(auto.step === 'choose' && auto.banner && auto.top >= 0 && auto.top < 844, `customer: moved to the re-confirm screen by itself, banner in view (${JSON.stringify(auto)})`);
  await phone.shot('7-customer-changed.png');
  await phone.waitText('कौन से काम करवाने हैं?');
  // The changed brake is pre-ticked (Deepak chose it before); tick it only if it is not.
  if (!(await phone.eval<boolean>(`document.querySelector('.check input').checked`))) await phone.click('.check input');
  await phone.click('button.primary', 'देखिए और पक्का कीजिए');
  await phone.waitFor(`document.querySelector('button.confirm') && !document.querySelector('button.confirm').disabled && document.querySelector('button.confirm').textContent.includes('₹480')`);
  await phone.click('button.confirm');
  await phone.waitText('आपने 600 रुपये के काम पक्के किए।');
  ok(true, 'customer: re-confirmed brake ₹480; total ₹600');
  await garage.waitText('Deepak confirmed work worth ₹600');
  ok(true, 'garage: total authorised ₹600');
  await garage.shot('8-garage-final.png');
  await phone.shot('9-customer-final.png');

  // Revoke: the phone shows the neutral page.
  await garage.click('button', 'Revoke link');
  await phone.waitText('यह लिंक अब मान्य नहीं है');
  ok(true, 'customer: revoked link -> neutral "link no longer valid" page');
  await garage.click('button.danger', 'Delete case');
  await garage.click('button.danger', 'Tap again to delete for good');
  await garage.waitText('Recent cases');
  ok(true, 'garage: case deleted');
  console.log(`BROWSER CHECK PASSED (screenshots in ${OUT}/)`);
} finally {
  ws.close();
  chrome.kill();
  await new Promise((r) => setTimeout(r, 300));
  rmSync(profile, { recursive: true, force: true });
}
