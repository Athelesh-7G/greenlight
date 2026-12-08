// Batch E (D8, DEC-187): a GARAGE_PASSCODE change signs out garage sessions only. The file keeps a fingerprint
// (scrypt, per-install salt), never the passcode; customer sessions survive; the same passcode keeps everything; a
// file with no stored fingerprint (first start, or a file from before D8) adopts the passcode and signs nobody out.
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { passcodeFingerprint, SessionStore } from './sessions.ts';

const now = () => new Date('2026-12-08T10:00:00Z');
const H = 3_600_000;
const fresh = () => path.join(mkdtempSync(path.join(os.tmpdir(), 'gl-sess-')), 'sessions.json');

async function seed(file: string, passcode: string | undefined) {
  const s = await SessionStore.open(file, now, passcode === undefined ? {} : { passcode });
  return { garage: await s.create('garage', 12 * H), customer: await s.create('customer', 8 * H, 'case1', 'link1') };
}

describe('D8: a passcode change signs out garage sessions only (DEC-187)', () => {
  it('a different passcode at the next start: the garage session is gone, the customer session survives', async () => {
    const file = fresh();
    const t = await seed(file, 'old-pass-1');
    const logs: string[] = [];
    const s = await SessionStore.open(file, now, { passcode: 'new-pass-2', log: (l) => logs.push(l) });
    expect(s.lookup(t.garage, 'garage')).toBeNull();
    expect(s.lookup(t.customer, 'customer')).toMatchObject({ case_id: 'case1', link_id: 'link1' });
    expect(logs).toEqual(['Garage passcode changed since the last start: 1 garage session(s) signed out; customer sessions kept.']);
    // The file was rewritten (not deleted): the customer session and the new fingerprint are in it.
    const data = JSON.parse(readFileSync(file, 'utf8'));
    expect(data.sessions.map((x: { kind: string }) => x.kind)).toEqual(['customer']);
    expect(data.garage_passcode.fp).toBe(passcodeFingerprint('new-pass-2', data.garage_passcode.salt));
    // A new garage login under the new passcode survives the next start with the same passcode.
    const g2 = await s.create('garage', 12 * H);
    expect((await SessionStore.open(file, now, { passcode: 'new-pass-2' })).lookup(g2, 'garage')).not.toBeNull();
  });

  it('the same passcode keeps every session and logs nothing', async () => {
    const file = fresh();
    const t = await seed(file, 'same-pass');
    const logs: string[] = [];
    const s = await SessionStore.open(file, now, { passcode: 'same-pass', log: (l) => logs.push(l) });
    expect(s.lookup(t.garage, 'garage')).not.toBeNull();
    expect(s.lookup(t.customer, 'customer')).not.toBeNull();
    expect(logs).toEqual([]);
  });

  it('first start with no stored fingerprint (a file from before D8) signs nobody out and records the fingerprint', async () => {
    const file = fresh();
    const t = await seed(file, undefined);
    expect(JSON.parse(readFileSync(file, 'utf8')).garage_passcode).toBeUndefined();
    const s = await SessionStore.open(file, now, { passcode: 'whatever-it-is' });
    expect(s.lookup(t.garage, 'garage')).not.toBeNull();
    expect(s.lookup(t.customer, 'customer')).not.toBeNull();
    const fp = JSON.parse(readFileSync(file, 'utf8')).garage_passcode;
    expect(fp.salt).toMatch(/^[0-9a-f]{32}$/);
    // From now on a change is detected.
    expect((await SessionStore.open(file, now, { passcode: 'changed' })).lookup(t.garage, 'garage')).toBeNull();
  });

  it('the file never contains the passcode, only a salted fingerprint; the salt is per install', async () => {
    const a = fresh();
    const b = fresh();
    await seed(a, 'Secret-Passcode-42');
    await seed(b, 'Secret-Passcode-42');
    const ta = readFileSync(a, 'utf8');
    expect(ta).not.toContain('Secret-Passcode-42');
    const fa = JSON.parse(ta).garage_passcode;
    const fb = JSON.parse(readFileSync(b, 'utf8')).garage_passcode;
    expect(fa.salt).not.toBe(fb.salt);
    expect(fa.fp).not.toBe(fb.fp);
  });

  it('a hand-edited fingerprint that does not match also signs out garage sessions (fails closed)', async () => {
    const file = fresh();
    const t = await seed(file, 'p1');
    const data = JSON.parse(readFileSync(file, 'utf8'));
    data.garage_passcode.fp = '0'.repeat(64);
    writeFileSync(file, JSON.stringify(data));
    const s = await SessionStore.open(file, now, { passcode: 'p1' });
    expect(s.lookup(t.garage, 'garage')).toBeNull();
    expect(s.lookup(t.customer, 'customer')).not.toBeNull();
  });
});
