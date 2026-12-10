// DEC-320: signed heads. Ed25519 over a fixed canonical string; a sidecar per case, deleted with the case; signing is
// best effort and never touches the ledger write.
import { generateKeyPairSync } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { HeadSigner, keyIdOf, loadSigningKey, signedMessage, verifySignedHead, type SigningKey } from './signing.ts';
import { cmd, customerFor, login, makeKit, seededCase, type Kit } from './test-kit.ts';

let kit: Kit | undefined;
const tmp: string[] = [];
afterEach(async () => {
  await kit?.close();
  kit = undefined;
  for (const d of tmp.splice(0)) rmSync(d, { recursive: true, force: true });
});
const tempDir = () => {
  const d = mkdtempSync(path.join(os.tmpdir(), 'gl-sign-'));
  tmp.push(d);
  return d;
};
const noLog = () => undefined;

async function keyIn(dir: string, name = 'key.pem'): Promise<SigningKey> {
  const k = await loadSigningKey(path.join(dir, 'keys', name), path.join(dir, 'data'), noLog);
  if (!k) throw new Error('no key');
  return k;
}

describe('signing key (DEC-320)', () => {
  it('unset path: signing disabled', async () => {
    expect(await loadSigningKey('', '/tmp/x', noLog)).toBeNull();
  });

  it('missing file: generated at boot with mode 0600; reloading gives the same key_id; the PEM is never logged', async () => {
    const d = tempDir();
    const logs: string[] = [];
    const a = await loadSigningKey(path.join(d, 'keys', 'k.pem'), path.join(d, 'data'), (l) => logs.push(l));
    expect(a).not.toBeNull();
    const file = path.join(d, 'keys', 'k.pem');
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(readFileSync(file, 'utf8')).toMatch(/^-----BEGIN PRIVATE KEY-----/);
    const b = await loadSigningKey(file, path.join(d, 'data'), noLog);
    expect(b!.keyId).toBe(a!.keyId);
    expect(a!.keyId).toMatch(/^[0-9a-f]{16}$/);
    expect(logs.join('\n')).not.toMatch(/PRIVATE KEY|BEGIN/);
  });

  it('a key path inside DATA_DIR is refused (disabled, one warn line)', async () => {
    const d = tempDir();
    const logs: string[] = [];
    expect(await loadSigningKey(path.join(d, 'data', 'k.pem'), path.join(d, 'data'), (l) => logs.push(l))).toBeNull();
    expect(logs).toEqual(['signing: disabled, GL_SIGNING_KEY_FILE must be outside DATA_DIR']);
    expect(existsSync(path.join(d, 'data', 'k.pem'))).toBe(false);
  });

  it('a non-Ed25519 key is refused at boot', async () => {
    const d = tempDir();
    const file = path.join(d, 'rsa.pem');
    writeFileSync(file, generateKeyPairSync('rsa', { modulusLength: 1024 }).privateKey.export({ format: 'pem', type: 'pkcs8' }).toString(), { mode: 0o600 });
    await expect(loadSigningKey(file, path.join(d, 'data'), noLog)).rejects.toThrow(/not an Ed25519 key/);
  });

  it('key_id = first 16 hex of SHA-256 of the raw public key', async () => {
    const k = await keyIn(tempDir());
    expect(keyIdOf(k.publicKey)).toBe(k.keyId);
  });
});

describe('signed heads (DEC-320)', () => {
  const head = { case_id: 'c-1', seq: 3, head_hash: 'a'.repeat(64), signed_at: '2026-12-11T10:00:00.000Z' };

  it('sign then verify; the signed message is the fixed canonical string', async () => {
    const k = await keyIn(tempDir());
    expect(signedMessage(head)).toBe(`greenlight-head/1|c-1|3|${'a'.repeat(64)}|2026-12-11T10:00:00.000Z`);
    const signed = { ...head, key_id: k.keyId, sig: k.sign(signedMessage(head)) };
    expect(verifySignedHead(signed, k.publicKey)).toBe(true);
  });

  it('a tampered head, seq, time or case does not verify; nor does another key', async () => {
    const d = tempDir();
    const k = await keyIn(d);
    const other = await keyIn(d, 'other.pem');
    const signed = { ...head, key_id: k.keyId, sig: k.sign(signedMessage(head)) };
    expect(verifySignedHead({ ...signed, head_hash: 'b'.repeat(64) }, k.publicKey)).toBe(false);
    expect(verifySignedHead({ ...signed, seq: 4 }, k.publicKey)).toBe(false);
    expect(verifySignedHead({ ...signed, signed_at: '2026-12-11T10:00:01.000Z' }, k.publicKey)).toBe(false);
    expect(verifySignedHead({ ...signed, case_id: 'c-2' }, k.publicKey)).toBe(false);
    expect(verifySignedHead(signed, other.publicKey)).toBe(false);
  });

  it('a failure to sign logs one warn line and never throws', async () => {
    const d = tempDir();
    const k = await keyIn(d);
    const logs: string[] = [];
    const broken: SigningKey = { ...k, sign: () => { throw new Error('boom secret-ish'); } };
    const s = new HeadSigner(path.join(d, 'heads'), broken, () => new Date(), (l) => logs.push(l));
    await expect(s.record('c-1', { seq: 1, hash: 'a'.repeat(64) })).resolves.toBeUndefined();
    expect(logs).toEqual(['signing: head for one case not signed (Error)']);
    expect(await s.latest('c-1')).toBeNull();
  });
});

describe('signed heads through the app (DEC-320)', () => {
  async function confirmedCase(k: Kit) {
    const s = await seededCase(k);
    const c = await customerFor(k, s.caseId);
    const sel = await c.customer.post('/api/me/selection').send({ command_id: cmd(), item_ids: [s.ids.brake], deferred_item_ids: [] });
    expect((await c.customer.post('/api/me/confirm').send({ command_id: cmd(), selection_id: sel.body.view.selection.selection_id, expected_total_paise: 45000 })).status).toBe(200);
    return s;
  }

  it('keyless (no GL_SIGNING_KEY_FILE): no sidecar, status disabled', async () => {
    kit = await makeKit();
    await login(kit);
    const s = await confirmedCase(kit);
    await kit.services.signer.flush();
    expect(existsSync(path.join(kit.dir, 'data', 'heads'))).toBe(false);
    expect((await kit.services.signer.status(s.caseId, kit.services.store.get(s.caseId)!.lines)).status).toBe('disabled');
  });

  it('every successful append signs the new head; the latest head verifies against the recomputed chain', async () => {
    const d = tempDir();
    kit = await makeKit({ GL_SIGNING_KEY_FILE: path.join(d, 'k.pem') });
    await login(kit);
    const s = await confirmedCase(kit);
    await kit.services.signer.flush();
    const lines = kit.services.store.get(s.caseId)!.lines;
    const rows = readFileSync(path.join(kit.dir, 'data', 'heads', `${s.caseId}.jsonl`), 'utf8').trim().split('\n').map((l) => JSON.parse(l) as { seq: number; head_hash: string });
    expect(rows.at(-1)!.seq).toBe(lines.length);
    expect(rows.at(-1)!.head_hash).toBe(lines.at(-1)!.hash);
    for (const r of rows) expect(lines[r.seq - 1]!.hash).toBe(r.head_hash);
    const st = await kit.services.signer.status(s.caseId, lines);
    expect(st).toMatchObject({ status: 'valid', seq: lines.length, key_id: kit.services.signer.key!.keyId });
    // the private key never lands in DATA_DIR
    expect(statSync(path.join(d, 'k.pem')).mode & 0o777).toBe(0o600);
  });

  it('status: head_not_in_chain when the chain no longer holds the signed head; other_key under another key', async () => {
    const d = tempDir();
    kit = await makeKit({ GL_SIGNING_KEY_FILE: path.join(d, 'k.pem') });
    await login(kit);
    const s = await confirmedCase(kit);
    await kit.services.signer.flush();
    const lines = kit.services.store.get(s.caseId)!.lines;
    const altered = lines.map((l, i) => (i === 1 ? { ...l, event: { ...l.event, at: '2000-01-01T00:00:00.000Z' } } : l));
    expect((await kit.services.signer.status(s.caseId, altered as typeof lines)).status).toBe('head_not_in_chain');
    expect((await kit.services.signer.status(s.caseId, lines.slice(0, 2))).status).toBe('head_not_in_chain');
    const other = new HeadSigner(path.join(kit.dir, 'data', 'heads'), await keyIn(d), () => new Date(), noLog);
    expect((await other.status(s.caseId, lines)).status).toBe('other_key');
  });

  it('a forged signature line is "invalid"', async () => {
    const d = tempDir();
    kit = await makeKit({ GL_SIGNING_KEY_FILE: path.join(d, 'k.pem') });
    await login(kit);
    const s = await confirmedCase(kit);
    await kit.services.signer.flush();
    const file = path.join(kit.dir, 'data', 'heads', `${s.caseId}.jsonl`);
    const last = JSON.parse(readFileSync(file, 'utf8').trim().split('\n').at(-1)!) as Record<string, unknown>;
    writeFileSync(file, `${JSON.stringify({ ...last, signed_at: '2030-01-01T00:00:00.000Z' })}\n`, { flag: 'a' });
    expect((await kit.services.signer.status(s.caseId, kit.services.store.get(s.caseId)!.lines)).status).toBe('invalid');
  });

  it('the sidecar is deleted with the case (mechanic delete)', async () => {
    const d = tempDir();
    kit = await makeKit({ GL_SIGNING_KEY_FILE: path.join(d, 'k.pem') });
    await login(kit);
    const s = await seededCase(kit);
    await kit.services.signer.flush();
    const side = path.join(kit.dir, 'data', 'heads', `${s.caseId}.jsonl`);
    expect(existsSync(side)).toBe(true);
    expect((await kit.garage.delete(`/api/cases/${s.caseId}`).send({ command_id: cmd() })).status).toBe(200);
    expect(existsSync(side)).toBe(false);
  });

  it('the sidecar is deleted with the case (retention sweep); a fresh case keeps its own', async () => {
    const d = tempDir();
    let now = new Date('2026-11-28T10:00:00Z');
    kit = await makeKit({ GL_SIGNING_KEY_FILE: path.join(d, 'k.pem') }, { now: () => now });
    await login(kit);
    const old = await seededCase(kit);
    now = new Date('2026-12-04T10:00:00Z');
    await login(kit);
    const fresh = await seededCase(kit);
    await kit.services.signer.flush();
    now = new Date('2026-12-05T10:00:01Z');
    expect(await kit.services.runRetention()).toEqual([old.caseId]);
    expect(existsSync(path.join(kit.dir, 'data', 'heads', `${old.caseId}.jsonl`))).toBe(false);
    expect(existsSync(path.join(kit.dir, 'data', 'heads', `${fresh.caseId}.jsonl`))).toBe(true);
  });
});

describe('signing API (DEC-321)', () => {
  async function confirmedReceipt(k: Kit) {
    const s = await seededCase(k);
    const c = await customerFor(k, s.caseId);
    const sel = await c.customer.post('/api/me/selection').send({ command_id: cmd(), item_ids: [s.ids.brake], deferred_item_ids: [] });
    await c.customer.post('/api/me/confirm').send({ command_id: cmd(), selection_id: sel.body.view.selection.selection_id, expected_total_paise: 45000 });
    await k.services.signer.flush();
    return { ...s, ...c };
  }

  it('GET /api/signing-key: 404 when signing is disabled (keyless)', async () => {
    kit = await makeKit();
    const r = await kit.garage.get('/api/signing-key');
    expect(r.status).toBe(404);
    expect(r.body).toEqual({ code: 'SIGNING_DISABLED', message: 'This server does not sign records' });
  });

  it('GET /api/signing-key: key_id, SPKI public PEM, Ed25519; never the private key', async () => {
    const d = tempDir();
    kit = await makeKit({ GL_SIGNING_KEY_FILE: path.join(d, 'k.pem') });
    const r = await kit.garage.get('/api/signing-key');
    expect(r.status).toBe(200);
    expect(Object.keys(r.body).sort()).toEqual(['algorithm', 'key_id', 'public_key_pem']);
    expect(r.body.algorithm).toBe('Ed25519');
    expect(r.body.key_id).toBe(kit.services.signer.key!.keyId);
    expect(r.body.public_key_pem).toMatch(/^-----BEGIN PUBLIC KEY-----/);
    expect(r.text).not.toMatch(/PRIVATE/);
    expect(kit.logs.join('\n')).not.toMatch(/PRIVATE KEY/);
  });

  it('receipt API: additive signature field for both roles; the receipt object is unchanged; disabled when keyless', async () => {
    const d = tempDir();
    kit = await makeKit({ GL_SIGNING_KEY_FILE: path.join(d, 'k.pem') });
    await login(kit);
    const r = await confirmedReceipt(kit);
    const me = await r.customer.get('/api/me/receipt');
    const g = await kit.garage.get(`/api/cases/${r.caseId}/receipt`);
    const n = kit.services.store.get(r.caseId)!.lines.length;
    for (const res of [me, g]) {
      expect(res.status).toBe(200);
      expect(Object.keys(res.body).sort()).toEqual(['receipt', 'signature']);
      expect(res.body.signature).toMatchObject({ status: 'valid', seq: n, key_id: kit.services.signer.key!.keyId });
      expect(Object.keys(res.body.signature).sort()).toEqual(['key_id', 'seq', 'signed_at', 'status']);
    }
    expect(me.body.receipt.verification).toEqual(g.body.receipt.verification);
    // the download file (receipt format) carries no signature
    expect((await r.customer.get('/api/me/receipt.json')).text).not.toMatch(/"signature"|"sig"/);
    await kit.close();
    kit = await makeKit();
    await login(kit);
    const k2 = await confirmedReceipt(kit);
    expect((await k2.customer.get('/api/me/receipt')).body.signature).toEqual({ status: 'disabled' });
  });

  it('access unchanged: no cookie or session, no receipt or signature', async () => {
    const d = tempDir();
    kit = await makeKit({ GL_SIGNING_KEY_FILE: path.join(d, 'k.pem') });
    await login(kit);
    const r = await confirmedReceipt(kit);
    const anon = await import('supertest').then((m) => m.default(kit!.app));
    expect((await anon.get('/api/me/receipt')).status).toBe(401);
    expect([401, 403]).toContain((await anon.get(`/api/cases/${r.caseId}/receipt`)).status);
  });
});
