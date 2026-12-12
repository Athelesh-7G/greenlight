// B3 browser check: the spoken loop in real headless Chrome, driven through the DevTools Protocol.
// Two separate Chrome processes (like two devices), each with a FAKE MICROPHONE fed from a WAV file:
//   Selvam (laptop size) hears samples/a1_mechanic_ta.m4a (real recording, converted to 16 kHz WAV)
//   Deepak (390x844) speaks the synthetic Hindi A2 question (out/b3/a2_hi_synthetic.wav, Bulbul)
// Budget and selection go through the typed "What I heard" path (same intent parser). Uses the real providers of
// the running app. Writes results/b3-latency-<label>.json from the ?debug=1 overlay and screenshots to out/b3/.
// B5: the answer needs a preview (no Send before it); a passing preview enables Send; if the live meaning gate trips,
// Send stays disabled until Translate again passes or the override is ticked; the downloaded record shows which.
// B4: after the final confirm, both sides open the Decision Receipt, the customer downloads the record file (real
// download), /verify checks it (VALID, printed summary matches), the tampering demo fails, and the sample loads.
// Run: node --env-file=.env scripts/browser-check-b3.ts [base-url] [label]
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const BASE = process.argv[2] ?? 'http://localhost:3000';
const LABEL = process.argv[3] ?? 'local';
const PASSCODE = (process.env['GARAGE_PASSCODE'] ?? '').trim();
const CHROME = process.env['CHROME_BIN'] ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const OUT = 'out/b3';
mkdirSync(OUT, { recursive: true });
mkdirSync('results', { recursive: true });

type Json = Record<string, unknown>;
let step = 0;
function ok(cond: unknown, what: string): void {
  step += 1;
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${step}. ${what}`);
  if (!cond) throw new Error(what);
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

class Browser {
  proc: ChildProcess;
  profile: string;
  ws!: WebSocket;
  next = 1;
  pending = new Map<number, (v: Json) => void>();
  constructor(port: number, fakeAudio: string) {
    this.profile = mkdtempSync(path.join(os.tmpdir(), 'gl-chrome-'));
    this.proc = spawn(
      CHROME,
      ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${this.profile}`, '--no-first-run', '--no-default-browser-check', '--mute-audio', '--autoplay-policy=user-gesture-required', 'about:blank'],
      { stdio: 'ignore' },
    );
    this.port = port;
    this.fakeAudio = fakeAudio;
  }
  fakeAudio: string;
  port: number;
  async connect() {
    for (let i = 0; i < 50; i += 1) {
      try {
        const r = await fetch(`http://127.0.0.1:${this.port}/json/version`);
        const url = ((await r.json()) as { webSocketDebuggerUrl: string }).webSocketDebuggerUrl;
        this.ws = new WebSocket(url);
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
  async page(name: string, width: number, height: number, mobile: boolean): Promise<Page> {
    const { targetId } = (await this.send('Target.createTarget', { url: 'about:blank' })) as { targetId: string };
    const { sessionId } = (await this.send('Target.attachToTarget', { targetId, flatten: true })) as { sessionId: string };
    const p = new Page(this, name, sessionId);
    await p.cmd('Page.enable');
    await p.cmd('Runtime.enable');
    await p.cmd('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile });
    // Fake media stream: headless Chrome's file-backed fake microphone returns silence, so getUserMedia is replaced
    // by a WebAudio stream that plays this browser's WAV. MediaRecorder, upload, STT and review run unchanged.
    const b64 = readFileSync(this.fakeAudio).toString('base64');
    // B10 (DEC-155): English is the default display; this check reads Hindi and Tamil text, so both sides use the
    // bilingual display (stored once, as a person choosing it would)
    await p.cmd('Page.addScriptToEvaluateOnNewDocument', { source: "try { if (!localStorage.getItem('gl_display_customer')) { localStorage.setItem('gl_display_customer', 'both'); localStorage.setItem('gl_display_mechanic', 'both'); } } catch (e) {}" });
    await p.cmd('Page.addScriptToEvaluateOnNewDocument', {
      source: `(() => {
        const b64 = '${b64}';
        if (!navigator.mediaDevices) return;
        navigator.mediaDevices.getUserMedia = async () => {
          const ctx = new AudioContext();
          await ctx.resume();
          const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
          const buf = await ctx.decodeAudioData(bytes.buffer);
          const src = ctx.createBufferSource();
          src.buffer = buf;
          const dest = ctx.createMediaStreamDestination();
          src.connect(dest);
          src.start();
          window.__fakeMicSeconds = buf.duration;
          return dest.stream;
        };
      })();`,
    });
    return p;
  }
  close() {
    try {
      this.ws.close();
    } catch {
      /* ignore */
    }
    this.proc.kill();
    setTimeout(() => rmSync(this.profile, { recursive: true, force: true }), 300);
  }
}

class Page {
  readonly b: Browser;
  readonly name: string;
  readonly session: string;
  constructor(b: Browser, name: string, session: string) {
    this.b = b;
    this.name = name;
    this.session = session;
  }
  cmd(method: string, params: Json = {}) {
    return this.b.send(method, params, this.session);
  }
  async eval<T>(expr: string): Promise<T> {
    const r = (await this.cmd('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })) as { result: { value: T }; exceptionDetails?: Json };
    if (r.exceptionDetails) throw new Error(`${this.name} eval failed: ${JSON.stringify(r.exceptionDetails).slice(0, 300)}`);
    return r.result.value;
  }
  async goto(url: string) {
    await this.cmd('Page.navigate', { url });
    await this.waitFor('document.readyState === "complete"');
  }
  async waitFor(expr: string, ms = 15000): Promise<void> {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      if (await this.eval<boolean>(`Boolean(${expr})`).catch(() => false)) return;
      await sleep(100);
    }
    throw new Error(`${this.name}: timed out waiting for ${expr}\n--- page text ---\n${(await this.text().catch(() => '')).slice(0, 1500)}`);
  }
  text(): Promise<string> {
    return this.eval<string>('document.body.innerText');
  }
  waitText(s: string, ms = 15000) {
    return this.waitFor(`document.body.innerText.includes(${JSON.stringify(s)})`, ms);
  }
  async click(selector: string, text = '', nth = 0) {
    const rect = await this.eval<{ x: number; y: number } | null>(`(() => {
      const els = [...document.querySelectorAll(${JSON.stringify(selector)})].filter((e) => e.textContent.includes(${JSON.stringify(text)}) && e.getClientRects().length && !e.disabled);
      const el = els[${nth}];
      if (!el) return null;
      el.scrollIntoView({ block: 'center' });
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    if (!rect) throw new Error(`${this.name}: nothing to click for ${selector} "${text}"\n${(await this.text()).slice(0, 1200)}`);
    for (const type of ['mousePressed', 'mouseReleased']) await this.cmd('Input.dispatchMouseEvent', { type, x: rect.x, y: rect.y, button: 'left', clickCount: 1 });
    await sleep(150);
  }
  async typeInto(selector: string, value: string, nth = 0) {
    await this.eval(`(() => { const el = [...document.querySelectorAll(${JSON.stringify(selector)})].filter((e) => e.getClientRects().length)[${nth}]; el.scrollIntoView({ block: 'center' }); el.focus(); el.select && el.select(); })()`);
    await this.cmd('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 });
    await this.cmd('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 });
    await this.cmd('Input.insertText', { text: value });
  }
  async shot(file: string) {
    const { data } = (await this.cmd('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true })) as { data: string };
    writeFileSync(path.join(OUT, file), Buffer.from(data, 'base64'));
  }
}

const A3 = 'பிரேக்கை இப்பவே மாத்திடுங்க. ஹாரனை அப்புறம் பார்த்துக்கலாம்.';
const mechBrowser = new Browser(9341, 'out/b3/a1_mechanic_16k.wav');
const custBrowser = new Browser(9342, 'out/b3/a2_hi_synthetic.wav');
const t0 = Date.now();
try {
  await mechBrowser.connect();
  await custBrowser.connect();
  const garage = await mechBrowser.page('garage', 1280, 1000, false);
  const phone = await custBrowser.page('customer', 390, 844, true);

  await garage.goto(`${BASE}/garage?debug=1`);
  await garage.waitFor(`document.body.innerText.includes('Garage passcode') || document.body.innerText.includes('New case')`);
  if (await garage.eval<boolean>('document.body.innerText.includes("Garage passcode")')) {
    await garage.typeInto('input[type=password]', PASSCODE);
    await garage.click('button', 'Open the garage');
  }
  await garage.waitText('New case');
  await garage.typeInto('form input', `Demo bike (B3 ${LABEL})`);
  await garage.click('button[type=submit]', 'New case');
  await garage.waitText('What the mechanic found');
  ok(true, 'garage: case created (customer Deepak / தீபக்)');

  // Selvam records with the fake microphone (the real A1 clip).
  await garage.click('button.mic', 'Speak in Tamil');
  await garage.waitText('Stop ·');
  await sleep(11_000);
  await garage.click('button.mic', 'Stop');
  await garage.waitText('Check and correct the Tamil transcript', 30_000);
  const transcript = await garage.eval<string>(`document.querySelector('.review-transcript textarea').value`);
  ok(/brake|பிரேக்/i.test(transcript), `garage: real STT transcript from the fake mic: ${transcript}`);
  await garage.click('button.primary', 'Accept the transcript');
  await garage.waitText('Decide each finding');
  const findingsText = await garage.eval<string>(`[...document.querySelectorAll('.finding strong')].map((e) => e.textContent).join(' | ')`);
  ok(findingsText.includes('Brake pad set'), `garage: findings proposed: ${findingsText}`);
  await garage.shot('1-garage-findings.png');
  // Decide every finding: accept matches, dismiss anything that needs attention.
  for (let i = 0; i < 8; i += 1) {
    const kind = await garage.eval<string | null>(`(() => { const f = document.querySelector('.finding'); return f ? f.className : null; })()`);
    if (!kind) break;
    // The buttons are disabled while a previous decision is in flight (slower over the tunnel): wait for them.
    await garage.waitFor(`[...document.querySelectorAll('.finding button')].some((b) => !b.disabled)`, 20_000);
    if (kind.includes('unmatched')) await garage.click('.finding button.secondary', 'Dismiss');
    else await garage.click('.finding button.primary', 'Accept');
    await sleep(400);
  }
  await garage.waitFor(`!document.querySelector('.finding')`);
  await garage.click('button.primary', 'Send');
  // Wait for the translated reason chips themselves (not the "What Deepak sees" heading).
  await garage.waitFor(`[...document.querySelectorAll('.reason-pair')].length > 0 && [...document.querySelectorAll('.reason-pair')].every((e) => e.querySelector('.seen') || e.querySelector('.failed'))`, 30_000);
  const reasons = await garage.eval<string>(`[...document.querySelectorAll('.reason-pair')].map((e) => e.innerText.replace(/\\n/g, ' / ')).join('\\n')`);
  ok(!reasons.includes('when you send') && !/provider network/i.test(reasons), `garage: reasons translated for Deepak (or a plain "not shown" message):\n${reasons}`);
  // B8: the link lives in the workspace's "Customer & session" module (a tab on narrow screens or the right column).
  {
    // Phase 2 (B5, DEC-174): in a Live case the link card sits in the findings panel (narrow) or at the top (wide); open
    // whichever tab holds the create-link button, if the layout has tabs at all.
    const linkTab = await garage.eval<string | null>(`document.querySelector('[data-action="create-link"]')?.closest('[data-panel="findings"], [data-panel="session"]')?.getAttribute('data-panel') ?? null`);
    if (linkTab && (await garage.eval<boolean>(`!!document.querySelector('[data-guide-target="tab-${linkTab}"]')`))) await garage.click(`[data-guide-target="tab-${linkTab}"]`);
  }
  // Finale Phase 1: reasons may already be translated (at accept), so wait for Send itself to finish: the link button
  // becomes the primary action only once something has been sent.
  await garage.waitFor(`!!document.querySelector('[data-action="create-link"].primary')`, 30_000);
  await garage.click('button.primary', 'Create customer link');
  await garage.waitFor(`document.querySelector('.link-once input')`);
  const link = await garage.eval<string>(`document.querySelector('.link-once input').value`);
  ok(link.includes('/c/'), 'garage: customer link created');
  await garage.shot('2-garage-sent.png');

  // Deepak opens the link (debug overlay on).
  await phone.goto(`${link}?debug=1`);
  await phone.waitText('सेल्वम ने कहा · मशीन अनुवाद');
  ok(true, 'customer: items with Selvam\'s reasons, machine-translated chip');
  await phone.shot('3-customer-items.png');

  // Ask by voice: the fake mic plays the synthetic A2 question.
  await phone.click('button.mic', 'बोलिए');
  await phone.waitText('रोकिए ·');
  await sleep(5_000);
  await phone.click('button.mic', 'रोकिए');
  await phone.waitText('मैंने यह सुना', 30_000);
  const heard = await phone.eval<string>(`document.querySelector('.heard textarea').value`);
  ok(/ब्रेक|हॉर्न/.test(heard), `customer: "What I heard" from real STT: ${heard}`);
  ok((await phone.eval<string>(`document.querySelector('.heard').dataset.intent`)) === 'question', 'customer: understood as a question; nothing sent yet');
  await phone.click('button.primary', 'सवाल भेजिए');
  await phone.waitText('सेल्वम के जवाब का इंतज़ार');
  ok(true, 'customer: question sent, waiting for Selvam');

  // Selvam answers by typing Tamil, checks the back-translation, sends.
  if (await garage.eval<boolean>(`!!document.querySelector('[data-guide-target="tab-conversation"]')`)) await garage.click('[data-guide-target="tab-conversation"]');
  await garage.waitText('Machine-translated from Hindi', 20_000);
  await garage.click('.qa [data-action="type-instead"]', 'Type instead');
  await garage.typeInto('.qa textarea', A3);
  ok(!(await garage.eval<boolean>(`[...document.querySelectorAll('.qa button')].some((b) => b.textContent.includes('Send answer'))`)), 'garage: no Send button before the translation check (mandatory preview)');
  await garage.click('.qa button.primary', 'Check translation');
  await garage.waitText('Back into Tamil, so you can check the meaning', 30_000);
  const preview = await garage.eval<string>(`document.querySelector('.preview').innerText`);
  ok(true, `garage: back-translation preview shown:\n${preview}`);
  await garage.shot('4-garage-preview.png');
  const sendDisabled = () => garage.eval<boolean>(`[...document.querySelectorAll('.preview button.primary')].find((b) => b.textContent.includes('Send answer')).disabled`);
  let gateOutcome: 'passed' | 'passed_after_retry' | 'override' = 'passed';
  if (await garage.eval<boolean>(`Boolean(document.querySelector('[data-gate="warn"]'))`)) {
    ok(await sendDisabled(), `garage: meaning gate warns, Send disabled: ${await garage.eval<string>(`document.querySelector('[data-gate="warn"]').innerText.replace(/\\n/g, ' / ')`)}`);
    for (let i = 0; i < 2 && (await garage.eval<boolean>(`Boolean(document.querySelector('[data-gate="warn"]'))`)); i += 1) {
      await garage.click('.gate button', 'Translate again');
      await garage.waitFor(`!document.querySelector('.gate button[aria-busy="true"]')`, 30_000);
      await sleep(300);
    }
    if (await garage.eval<boolean>(`Boolean(document.querySelector('[data-gate="warn"]'))`)) {
      await garage.click('input[data-action="override"]');
      gateOutcome = 'override';
    } else gateOutcome = 'passed_after_retry';
  }
  ok(!(await sendDisabled()), `garage: Send enabled (${gateOutcome})`);
  await garage.click('.preview button.primary', 'Send answer');
  await phone.waitText('सेल्वम का जवाब · मशीन अनुवाद', 20_000);
  ok(true, 'customer: answer arrived with the machine-translated label');
  await phone.click('.answer button', 'सुनिए');
  await phone.waitFor(`document.querySelector('.answer [data-audio-state]')?.dataset.audioState === 'playing'`, 30_000);
  ok(true, 'customer: answer audio plays (state machine: playing)');
  await phone.shot('5-customer-answer.png');

  // Budget by voice intent (typed path, same parser) -> tap.
  await phone.click('.speak button.link-inline', 'लिखकर बताइए');
  await phone.typeInto('.speak textarea', 'मेरे पास सात सौ रुपये हैं');
  await phone.click('.speak button.secondary', 'आगे');
  await phone.waitText('बजट रखिए ₹700');
  await phone.click('.speak button.primary', 'बजट रखिए ₹700');
  await phone.waitText('आपका बजट 700 रुपये है।');
  ok(true, 'customer: budget understood from words and set by tap');

  // Selection by voice intent (typed path) -> tap Review -> tap Confirm.
  await phone.click('.action-bar button', 'काम चुनिए');
  await phone.waitText('कौन से काम करवाने हैं?');
  await phone.click('.speak button.link-inline', 'लिखकर बताइए');
  await phone.typeInto('.speak textarea', 'ब्रेक और चेन कर दो, हॉर्न बाद में');
  await phone.click('.speak button.secondary', 'आगे');
  await phone.waitText('ये देखिए');
  await phone.click('.speak button.primary', 'ये देखिए');
  await phone.click('.action-bar button.primary', 'देखिए और पक्का कीजिए');
  await phone.waitFor(`document.querySelector('button.confirm') && !document.querySelector('button.confirm').disabled`, 20_000);
  ok((await phone.text()).includes('मैंने जो सुना वह देखिए'), 'customer: review of a speech-based choice says "Review what I heard"');
  const barVisible = await phone.eval<boolean>(`(() => { const r = document.querySelector('button.confirm').getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight; })()`);
  ok(barVisible, 'customer: Confirm bar visible without scrolling at 390x844');
  await phone.waitFor(`document.querySelector('.review [data-audio-state]')?.dataset.audioState === 'ready'`, 30_000);
  await phone.click('.review .audio-control button', 'सुनिए');
  await phone.waitFor(`document.querySelector('.review [data-audio-state]')?.dataset.audioState === 'playing'`, 20_000);
  ok(true, 'customer: read-back prefetched, then plays on tap');
  await phone.shot('6-customer-review.png');
  await phone.click('button.confirm');
  await phone.waitText('सेल्वम आपकी पुष्टि देख सकते हैं।');
  ok((await phone.text()).includes('सारे काम देखिए'), 'customer: confirmed screen ("See all work", "Selvam can see your confirmation")');
  await phone.shot('7-customer-confirmed.png');
  await garage.waitText('Deepak confirmed work worth ₹570', 20_000);
  ok((await garage.text()).includes('தீபக் ₹570 மதிப்புள்ள வேலைகளை உறுதி செய்தார்'), 'garage: third-person confirmation in English and Tamil');

  // Price change -> re-confirm.
  await garage.click('.item-card button.secondary', 'Edit', 0);
  await garage.typeInto('.edit input', '480');
  await garage.click('.edit button.primary', 'Apply change');
  await phone.waitText('सेल्वम ने कीमत या विवरण बदला है', 20_000);
  // The choose screen re-mounts on each new revision while the edit's updates arrive: let it settle, retry once.
  await sleep(1500);
  await phone.click('.action-bar button.primary', 'देखिए और पक्का कीजिए');
  await phone.waitFor(`!!document.querySelector('main[data-customer-step="review"]')`, 5_000).catch(async () => {
    await sleep(1000);
    await phone.click('.action-bar button.primary', 'देखिए और पक्का कीजिए');
  });
  await phone.waitFor(`document.querySelector('button.confirm') && !document.querySelector('button.confirm').disabled && document.querySelector('button.confirm').textContent.includes('₹480')`, 20_000);
  ok((await phone.text()).includes('अपना चयन देखिए'), 'customer: tap-made review says "Review your selection"');
  await phone.click('button.confirm');
  await phone.waitText('आपने 600 रुपये के काम पक्के किए।');
  await garage.waitText('Deepak confirmed work worth ₹600', 20_000);
  ok(true, 'both: total authorised ₹600');
  await garage.shot('8-garage-final.png');

  const custTimings = await phone.eval<Array<{ action: string; ms: number }>>('window.__glDebug ?? []');
  const mechTimings = await garage.eval<Array<{ action: string; ms: number }>>('window.__glDebug ?? []');
  const result = { script: 'scripts/browser-check-b3.ts', label: LABEL, base_kind: BASE.startsWith('https://') ? 'https tunnel' : 'localhost', run_at: new Date().toISOString(), measured_in: 'headless Chrome (desktop engine), tap-to-view as recorded by the ?debug=1 overlay', customer: custTimings, mechanic: mechTimings, total_ms: Date.now() - t0 };
  writeFileSync(`results/b3-latency-${LABEL}.json`, `${JSON.stringify(result, null, 2)}\n`);
  console.log(`timings (${LABEL}):\n${[...custTimings.map((t) => `customer ${t.action}: ${t.ms} ms`), ...mechTimings.map((t) => `mechanic ${t.action}: ${t.ms} ms`)].join('\n')}`);


  // ---------------- B4: Decision Receipt on both sides, download, /verify, tamper demo ----------------
  const caseId = (await garage.eval<string>('location.pathname')).split('/').pop()!;
  await phone.click('button[data-action="open-receipt"]');
  await phone.waitFor(`document.querySelector('.receipt') && document.querySelector('.receipt').innerText.includes('पक्का किया गया काम')`, 20_000);
  const custReceipt = await phone.eval<string>(`document.querySelector('.receipt').innerText`);
  ok(custReceipt.includes('₹600') && custReceipt.includes('इस रिकॉर्ड को कोई भी /verify पर जाँच सकता है'), 'customer: receipt in Hindi with ₹600 and the plain verify sentence');
  ok((await phone.eval<number>(`document.querySelectorAll('.history li.voided').length`)) === 1, 'customer: approval history shows the voided brake v1 (₹450)');
  ok((await phone.eval<boolean>(`!document.querySelector('details.no-print').open`)) && !/hash|हैश/i.test(await phone.eval<string>(`(() => { const c = document.querySelector('.receipt').cloneNode(true); c.querySelectorAll('details, .print-only').forEach((n) => n.remove()); return c.innerText; })()`)), 'customer: technical details collapsed; no "hash" in the main body');
  const wa = await phone.eval<string>(`document.querySelector('.receipt-actions a[href^="https://wa.me/"]').href`);
  ok(wa.length < 1500, `customer: WhatsApp share link (${wa.length} chars, no phone number)`);
  await phone.shot('9-customer-receipt.png');
  const downloads = mkdtempSync(path.join(os.tmpdir(), 'gl-dl-'));
  await custBrowser.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
  await phone.click('button[data-action="download"]');
  await phone.waitText('रिकॉर्ड फ़ाइल में बातचीत का लिखा हुआ पाठ है।');
  ok(true, 'customer: privacy notice shown before download');
  await phone.click('button[data-action="download-now"]');
  const t1 = Date.now();
  let saved: string | null = null;
  while (Date.now() - t1 < 15_000 && !saved) {
    const f = readdirSync(downloads).find((n) => n.endsWith('.json'));
    if (f && existsSync(path.join(downloads, f))) saved = path.join(downloads, f);
    else await sleep(200);
  }
  ok(saved !== null, `customer: record file downloaded (${saved ? path.basename(saved) : 'none'})`);
  await sleep(300);
  const recordText = readFileSync(saved!, 'utf8');
  const record = JSON.parse(recordText) as { format: string; receipt: { total_paise: number; verification: { record_code: string; head_hash: string } }; events: unknown[] };
  ok(record.format === 'greenlight-receipt/1' && record.receipt.total_paise === 60000 && !recordText.includes(link.split('/c/')[1]!), `record file: format, total ₹600, ${record.events.length} entries, no link token`);
  const answerEvent = (record.events as Array<{ event: { type: string; payload: { meaning_check?: { status: string; issues: string[] } } } }>).find((l) => l.event.type === 'ANSWER_SENT');
  const mc = answerEvent?.event.payload.meaning_check;
  ok(mc !== undefined && mc.status === (gateOutcome === 'override' ? 'override' : 'passed'), `record file: the answer's meaning check is recorded (${JSON.stringify(mc)}, gate ${gateOutcome})`);
  rmSync(downloads, { recursive: true, force: true });

  await garage.click('a[data-action="garage-receipt"]', 'Open the receipt');
  await garage.waitFor(`document.querySelector('.receipt') && document.querySelector('.receipt').innerText.toLowerCase().includes('confirmed work')`, 20_000);
  const garageReceipt = await garage.eval<string>(`document.querySelector('.receipt').innerText`);
  // B9 (DEC-145): the record code is now shown as the receipt's fingerprint in the "Record sealed" band; the full
  // hashes stay inside the collapsed Technical details.
  const fp = await garage.eval<string | null>(`document.querySelector('.receipt [data-fingerprint]')?.textContent ?? null`);
  ok(garageReceipt.includes('பிரேக் பேட் செட்') && garageReceipt.includes('₹600') && fp === record.receipt.verification.record_code && garageReceipt.includes(record.receipt.verification.head_hash) === false, 'garage: receipt in English with Tamil names and ₹600; fingerprint shown, full hashes inside collapsed details');
  await garage.shot('10-garage-receipt.png');

  await garage.goto(`${BASE}/verify`);
  await garage.waitText('Check a Greenlight record');
  await garage.typeInto('.verify-page textarea', recordText);
  await garage.click('button', 'Check pasted text');
  await garage.waitFor(`document.querySelector('[data-verdict]')`, 20_000);
  ok((await garage.eval<string>(`document.querySelector('[data-verdict]').dataset.verdict`)) === 'VALID' && (await garage.eval<boolean>(`Boolean(document.querySelector('[data-printed="match"]'))`)), `/verify: downloaded record VALID; printed summary matches (record code ${record.receipt.verification.record_code})`);
  await garage.shot('11-verify-valid.png');
  await garage.click('button[data-action="tamper"]', 'Try tampering');
  await garage.waitFor(`document.querySelector('[data-verdict="INVALID"]')`, 20_000);
  const invalid = await garage.eval<string>(`document.querySelector('[data-verdict="INVALID"]').innerText`);
  ok(/Entry \d+ was changed after it was recorded/.test(invalid), `/verify: tampering demo fails: ${invalid.replace(/\n/g, ' / ')}`);
  await garage.shot('12-verify-tampered.png');
  await garage.click('button[data-action="load-sample"]', 'Load the sample record');
  await garage.waitFor(`document.querySelector('[data-verdict="VALID"]') && document.body.innerText.includes('Sample scooter')`, 20_000);
  ok(true, '/verify: "Load the sample record" (static synthetic file) verifies VALID');
  await garage.goto(`${BASE}/garage/case/${caseId}`);
  // B9: wide workspaces show every module in two columns (no tabs); narrow ones keep the tabs.
  await garage.waitFor(`!!document.querySelector('.ws-bar, [data-guide-target="tab-session"]')`);
  if (await garage.eval<boolean>(`!!document.querySelector('[data-guide-target="tab-session"]')`)) await garage.click('[data-guide-target="tab-session"]');
  await garage.waitText('Delete case');

  // B9: the delete button sits directly in Customer & session (no disclosure); a second tap confirms.
  await garage.click('button.danger', 'Delete case');
  await garage.click('button.danger', 'Tap again to delete for good');
  await garage.waitText('Recent cases');
  ok(true, 'garage: case deleted');
  // B10: the run's outcome is kept with its timings (docs/LIVE-EVIDENCE.md cites files, never memory)
  writeFileSync(`results/b3-latency-${LABEL}.json`, `${JSON.stringify({ ...result, passed: true, checks_passed: step, gate: gateOutcome, meaning_check: mc ?? null, entries: record.events.length }, null, 2)}\n`);
  console.log(`BROWSER CHECK B3 PASSED (${LABEL}; screenshots in ${OUT}/, timings in results/b3-latency-${LABEL}.json)`);
} finally {
  mechBrowser.close();
  custBrowser.close();
  await sleep(500);
}
