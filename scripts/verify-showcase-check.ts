// Verify showcase (DEC-322..324): the customer's confirmed screen at 390x844 shows the fingerprint and its QR without
// overlapping the primary action (Receipt) or the bottom action bar (scrolled to the top and to the bottom); then
// /verify#h=<full hash> with the customer's downloaded record reports the match, and the chain explorer lists every
// entry with a tick. Boots the real app in-process (built client, keyless Sample mode: no provider, no spend) with a
// throwaway signing key, on port 3210 (Chrome debug port 3211). Screenshots: /tmp/gl-verify/ (never docs/screens).
// Usage: npm run build && node scripts/verify-showcase-check.ts
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/app.ts';
import { loadConfig } from '../server/config.ts';
import { createServices } from '../server/services.ts';
import { Chrome, sleep, type Page } from './lib/cdp.ts';

const OUT = '/tmp/gl-verify';
mkdirSync(OUT, { recursive: true });
const PORT = Number(process.env['GL_CHECK_PORT'] ?? 3210);
const CDP_PORT = Number(process.env['GL_CHECK_CDP_PORT'] ?? 3211);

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

const dir = mkdtempSync(path.join(os.tmpdir(), 'gl-verify-check-'));
const config = loadConfig({ DATA_DIR: path.join(dir, 'data'), CLIENT_DIST: path.resolve('client/dist'), GL_SIGNING_KEY_FILE: path.join(dir, 'keys', 'signing.pem'), PORT: String(PORT) });
const services = await createServices(config, { log: () => {} });
const server = createApp(services).listen(PORT, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const BASE = `http://127.0.0.1:${PORT}`;
const api = async (method: string, url: string, body?: unknown) => {
  const r = await fetch(`${BASE}${url}`, { method, headers: { 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const j = (await r.json()) as Record<string, unknown>;
  if (!r.ok) throw new Error(`${method} ${url} ${r.status} ${JSON.stringify(j)}`);
  return j as { view: { case_id: string; items: Array<{ key: string; item_id: string }> }; link_url?: string };
};
const cid = () => crypto.randomUUID();

const chrome = new Chrome(CDP_PORT);
try {
  // Garage side by API (keyless: the garage is open): three items, sent, one customer link.
  const c = await api('POST', '/api/cases', { command_id: cid(), vehicle_label: 'Verify check (synthetic)', customer_language: 'hi', customer_name: 'Deepak', customer_name_ta: 'தீபக்' });
  const caseId = c.view.case_id;
  let v = c.view;
  for (const [key, urgency] of [['brake_pad_set', 'urgent'], ['chain_set', 'unspecified'], ['horn', 'can_wait']] as const) v = (await api('POST', `/api/cases/${caseId}/items`, { command_id: cid(), key, qty: 1, urgency })).view;
  const ids = Object.fromEntries(v.items.map((i) => [i.key, i.item_id]));
  await api('POST', `/api/cases/${caseId}/send`, { command_id: cid(), item_ids: Object.values(ids) });
  const link = (await api('POST', `/api/cases/${caseId}/link`, { command_id: cid() })).link_url!;

  await chrome.connect();
  const phone = await chrome.page('customer');
  await phone.size(390, 844);
  await phone.goto(link.replace(/^https?:\/\/[^/]+/, BASE));
  await phone.waitFor(`location.pathname === '/c'`);
  // The confirm is a real POST from the customer's own browser session (cookie), as the Confirm tap sends it.
  const confirmed = await phone.eval<number>(`(async () => {
    const post = (u, b) => fetch(u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }).then((r) => r.json().then((j) => ({ s: r.status, j })));
    const sel = await post('/api/me/selection', { command_id: crypto.randomUUID(), item_ids: [${JSON.stringify(ids['brake_pad_set'])}, ${JSON.stringify(ids['chain_set'])}], deferred_item_ids: [${JSON.stringify(ids['horn'])}] });
    const r = await post('/api/me/confirm', { command_id: crypto.randomUUID(), selection_id: sel.j.view.selection.selection_id, expected_total_paise: 57000 });
    return r.s;
  })()`);
  ok(confirmed === 200, 'customer confirm accepted', confirmed);
  await services.signer.flush();
  const hash = services.store.get(caseId)!.lines.filter((l) => l.event.type === 'CUSTOMER_CONFIRM').at(-1)!.hash;
  await phone.goto(`${BASE}/c`);
  await phone.waitFor(`!!document.querySelector('.fingerprint-qr')`);
  await sleep(500);

  const shown = await phone.eval<string>(`document.querySelector('.fingerprint-code')?.textContent ?? ''`);
  ok(shown === `${hash.slice(0, 4)} ${hash.slice(4, 8)}`, 'fingerprint shows the first 8 hex of the confirm hash in two groups', shown);
  const qrUrl = await phone.eval<string>(`document.querySelector('.fingerprint-qr')?.getAttribute('data-qr-url') ?? ''`);
  ok(qrUrl === `${BASE}/verify#h=${hash}`, 'QR encodes /verify with the FULL confirm hash in the fragment', qrUrl);

  for (const where of ['top', 'bottom'] as const) {
    await phone.eval(`window.scrollTo(0, ${where === 'top' ? 0 : 'document.documentElement.scrollHeight'})`);
    await sleep(300);
    const fp = await rect(phone, '.fingerprint');
    const qr = await rect(phone, '.fingerprint-qr');
    const primary = await rect(phone, '[data-action="open-receipt"]');
    const bar = await rect(phone, '[data-gl-bottom-bar]');
    ok(!!fp && !!qr && !!primary, `scrolled ${where}: fingerprint, QR and primary action present`);
    if (fp && qr && primary) {
      ok(!meets(fp, primary) && !meets(qr, primary), `scrolled ${where}: fingerprint/QR clear of the primary action (Receipt)`, { fp, qr, primary });
      ok(!bar || (!meets(qr, bar) && !meets(fp, bar)) || qr.y + qr.h <= 0 || qr.y >= 844, `scrolled ${where}: fingerprint/QR clear of the bottom action bar`, { fp, qr, bar });
    }
    writeFileSync(path.join(OUT, `customer-done-390x844-${where}.png`), await phone.screenshot());
  }
  const overflow = await phone.eval<boolean>(`document.documentElement.scrollWidth > window.innerWidth + 1`);
  ok(!overflow, 'no horizontal overflow at 390 px');

  const sig = await phone.eval<{ status: string; key_id?: string }>(`fetch('/api/me/receipt').then((r) => r.json()).then((j) => j.signature)`);
  ok(sig?.status === 'valid' && sig.key_id === services.signer.key!.keyId, 'receipt API reports a valid signed head', sig);
  const record = await phone.eval<string>(`fetch('/api/me/receipt.json').then((r) => r.text())`);

  // /verify#h=<hash>: paste the customer's record and compare.
  const juror = await chrome.page('juror');
  await juror.size(390, 844);
  await juror.goto(`${BASE}/verify#h=${hash}`);
  await juror.waitFor(`!!document.querySelector('[data-fp-ref="full"]')`);
  await juror.eval(`document.querySelector('textarea').focus()`);
  await juror.cmd('Input.insertText', { text: record });
  await juror.click('button', 'Check pasted text');
  await juror.waitFor(`!!document.querySelector('[data-fp-match]')`);
  const m = await juror.eval<{ kind: string | null; seq: string | null }>(`(() => { const e = document.querySelector('[data-fp-match]'); return { kind: e.getAttribute('data-fp-match'), seq: e.getAttribute('data-fp-seq') }; })()`);
  const seq = services.store.get(caseId)!.lines.find((l) => l.hash === hash)!.seq;
  ok(m.kind === 'full' && m.seq === String(seq), '/verify#h= reports a full match at the confirm entry', m);
  await juror.eval(`(() => { const d = document.querySelector('[data-chain-explorer]'); d.open = true; d.scrollIntoView(); })()`);
  await juror.waitFor(`!!document.querySelector('[data-signing]')`);
  const rows = await juror.eval<{ total: number; ok: number }>(`({ total: document.querySelectorAll('[data-chain-explorer] tbody tr').length, ok: document.querySelectorAll('[data-chain-explorer] tbody tr[data-link="ok"]').length })`);
  ok(rows.total === services.store.get(caseId)!.lines.length && rows.ok === rows.total, 'chain explorer lists every entry, each linked', rows);
  const note = await juror.eval<string>(`document.querySelector('[data-signing]').textContent`);
  ok(note.includes(services.signer.key!.keyId), 'verify page names this server signing key id', note);
  writeFileSync(path.join(OUT, 'verify-390x844-match.png'), await juror.screenshot());
} finally {
  chrome.close();
  server.close();
  services.stop();
  rmSync(dir, { recursive: true, force: true });
}
writeFileSync(path.join(OUT, 'verify-showcase-check.json'), JSON.stringify({ failures, results }, null, 2));
console.log(`\n${results.length - failures}/${results.length} checks passed; screenshots and JSON in ${OUT}`);
process.exit(failures ? 1 : 0);
