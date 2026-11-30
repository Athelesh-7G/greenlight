// Minimal Chrome DevTools Protocol client for the scripted browser checks (headless Chrome, no extra dependency).
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export type Json = Record<string, unknown>;
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const CHROME = process.env['CHROME_BIN'] ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

export class Chrome {
  ws!: WebSocket;
  next = 1;
  pending = new Map<number, (v: Json) => void>();
  /** Protocol events (e.g. Network.requestWillBeSent), with the session they came from. */
  readonly listeners: Array<(method: string, params: Json, sessionId?: string) => void> = [];
  readonly port: number;
  readonly profile = mkdtempSync(path.join(os.tmpdir(), 'gl-cdp-'));
  readonly proc;
  constructor(port = 9361) {
    this.port = port;
    this.proc = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${this.profile}`, '--no-first-run', '--mute-audio', '--hide-scrollbars', '--autoplay-policy=no-user-gesture-required', 'about:blank'], { stdio: 'ignore' });
  }
  async connect() {
    for (let i = 0; i < 60; i += 1) {
      try {
        const r = await fetch(`http://127.0.0.1:${this.port}/json/version`);
        this.ws = new WebSocket(((await r.json()) as { webSocketDebuggerUrl: string }).webSocketDebuggerUrl);
        await new Promise((res) => this.ws.addEventListener('open', res, { once: true }));
        this.ws.addEventListener('message', (m) => {
          const msg = JSON.parse(String(m.data)) as { id?: number; result?: Json; error?: Json; method?: string; params?: Json; sessionId?: string };
          if (msg.method) for (const l of this.listeners) l(msg.method, msg.params ?? {}, msg.sessionId);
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
    // A protocol call that never answers (e.g. an evaluation in a frame that went away) fails after 90 s instead of
    // hanging the whole check.
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.pending.delete(id)) reject(new Error(`${method}: no answer within 90 s`));
      }, 90_000);
      this.pending.set(id, (v) => {
        clearTimeout(timer);
        if (v['__error']) reject(new Error(`${method}: ${JSON.stringify(v['__error'])}`));
        else resolve(v);
      });
    });
  }
  /** A fresh browser context (its own cookie jar), like a new incognito window. */
  async page(name: string): Promise<Page> {
    const { browserContextId } = (await this.send('Target.createBrowserContext')) as { browserContextId: string };
    const { targetId } = (await this.send('Target.createTarget', { url: 'about:blank', browserContextId })) as { targetId: string };
    const { sessionId } = (await this.send('Target.attachToTarget', { targetId, flatten: true })) as { sessionId: string };
    const p = new Page(this, name, sessionId, browserContextId);
    await p.cmd('Page.enable');
    await p.cmd('Runtime.enable');
    return p;
  }
  close() {
    this.proc.kill();
    setTimeout(() => rmSync(this.profile, { recursive: true, force: true }), 300);
  }
}

export class Page {
  readonly c: Chrome;
  readonly name: string;
  readonly session: string;
  readonly context: string;
  constructor(c: Chrome, name: string, session: string, context: string) {
    this.c = c;
    this.name = name;
    this.session = session;
    this.context = context;
  }
  cmd(method: string, params: Json = {}) {
    return this.c.send(method, params, this.session);
  }
  /** Disposes this page's browser context (its own cookies and storage) and the page with it. */
  async close() {
    await this.c.send('Target.disposeBrowserContext', { browserContextId: this.context });
  }
  async size(width: number, height: number) {
    await this.cmd('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 800 });
  }
  async eval<T>(expr: string): Promise<T> {
    // A page or frame that navigates mid-call loses its execution context (a protocol error, not a test failure):
    // retry a few times. Assertion results and page exceptions are never retried.
    let r: { result: { value: T }; exceptionDetails?: Json } | null = null;
    for (let i = 0; ; i += 1) {
      try {
        r = (await this.cmd('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })) as { result: { value: T }; exceptionDetails?: Json };
        break;
      } catch (e) {
        if (i >= 4 || !/context|Inspected target navigated|Target closed/i.test(String(e))) throw e;
        await sleep(400);
      }
    }
    if (r.exceptionDetails) throw new Error(`${this.name} eval failed: ${JSON.stringify(r.exceptionDetails).slice(0, 400)}`);
    return r.result.value;
  }
  async goto(url: string) {
    await this.cmd('Page.navigate', { url });
    await this.waitFor('document.readyState === "complete"');
    await sleep(400);
  }
  async waitFor(expr: string, ms = 20000) {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      if (await this.eval<boolean>(`Boolean(${expr})`).catch(() => false)) return;
      await sleep(150);
    }
    throw new Error(`${this.name}: timed out waiting for ${expr}\n${(await this.eval<string>('document.body.innerText').catch(() => '')).slice(0, 1500)}`);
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
    await sleep(300);
  }
  /** Evaluates in an isolated world of a child frame (not bound by the page's CSP), e.g. to run axe-core in a pane. */
  async evalInFrame<T>(urlPart: string, expr: string): Promise<T> {
    const { frameTree } = (await this.cmd('Page.getFrameTree')) as { frameTree: { frame: { id: string; url: string }; childFrames?: Array<{ frame: { id: string; url: string } }> } };
    const child = (frameTree.childFrames ?? []).find((f) => f.frame.url.includes(urlPart));
    if (!child) throw new Error(`${this.name}: no frame with ${urlPart}`);
    const { executionContextId } = (await this.cmd('Page.createIsolatedWorld', { frameId: child.frame.id, worldName: 'gl-check' })) as { executionContextId: number };
    const r = (await this.cmd('Runtime.evaluate', { expression: expr, contextId: executionContextId, returnByValue: true, awaitPromise: true })) as { result: { value: T }; exceptionDetails?: Json };
    if (r.exceptionDetails) throw new Error(`${this.name} frame eval failed: ${JSON.stringify(r.exceptionDetails).slice(0, 300)}`);
    return r.result.value;
  }
  async screenshot(clip?: { x: number; y: number; width: number; height: number }): Promise<Buffer> {
    const { data } = (await this.cmd('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1 }, captureBeyondViewport: true } : {}) })) as { data: string };
    return Buffer.from(data, 'base64');
  }
  async cookies(): Promise<Array<{ name: string; httpOnly: boolean; sameSite?: string; path: string; secure: boolean; domain: string }>> {
    const r = (await this.c.send('Storage.getCookies', { browserContextId: this.context })) as { cookies: Array<{ name: string; httpOnly: boolean; sameSite?: string; path: string; secure: boolean; domain: string }> };
    return r.cookies;
  }
}
