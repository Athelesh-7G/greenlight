// Signed heads (DEC-320 draft). After every successful ledger append the server signs the new head with an Ed25519 key
// and appends one line to DATA_DIR/heads/<case>.jsonl. The signature shows ORIGIN only: this server's key signed this
// head. signed_at is the signing server's own clock; it is not an independent time source.
// Best effort: signing never fails, blocks or delays a ledger write (it runs after the write, off the request path).
// The private key lives in GL_SIGNING_KEY_FILE (PKCS8 PEM, mode 0600, outside DATA_DIR); it is never logged or served.
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, sign as edSign, verify as edVerify, type KeyObject } from 'node:crypto';
import { appendFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { verifyChain, type LedgerLine } from '../src/ledger/chain.ts';

export const SIGNATURE_ALGORITHM = 'Ed25519';
const CASE_ID = /^[A-Za-z0-9_-]{1,64}$/;
const Hex64 = z.string().regex(/^[0-9a-f]{64}$/);

/** The exact bytes that are signed (UTF-8). A fixed prefix names the format so a signature cannot be reused elsewhere. */
export const signedMessage = (h: { case_id: string; seq: number; head_hash: string; signed_at: string }): string =>
  `greenlight-head/1|${h.case_id}|${h.seq}|${h.head_hash}|${h.signed_at}`;

export const SignedHeadShape = z.strictObject({
  case_id: z.string().regex(CASE_ID),
  seq: z.number().int().min(1),
  head_hash: Hex64,
  key_id: z.string().regex(/^[0-9a-f]{16}$/),
  signed_at: z.string().min(1),
  sig: z.string().regex(/^[A-Za-z0-9_-]+$/),
});
export type SignedHead = z.infer<typeof SignedHeadShape>;

export type SignatureStatus = 'valid' | 'invalid' | 'missing' | 'disabled' | 'other_key' | 'head_not_in_chain';
export interface SignatureReport {
  readonly status: SignatureStatus;
  readonly key_id?: string;
  readonly seq?: number;
  readonly signed_at?: string;
}

/** key_id = first 16 hex of SHA-256 of the raw 32-byte Ed25519 public key. */
export function keyIdOf(publicKey: KeyObject): string {
  const jwk = publicKey.export({ format: 'jwk' }) as { x?: string };
  return createHash('sha256').update(Buffer.from(jwk.x ?? '', 'base64url')).digest('hex').slice(0, 16);
}

export interface SigningKey {
  readonly keyId: string;
  readonly publicKeyPem: string;
  readonly publicKey: KeyObject;
  sign(message: string): string;
}

const isInside = (child: string, parent: string): boolean => {
  const rel = path.relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
};

/**
 * Loads the signing key, or generates it (mode 0600) when the path is set and the file is missing.
 * Returns null (signing disabled) when the path is empty. A path inside DATA_DIR is refused (disabled, one warn line).
 */
export async function loadSigningKey(keyFile: string, dataDir: string, log: (line: string) => void): Promise<SigningKey | null> {
  if (keyFile === '') return null;
  const file = path.resolve(keyFile);
  if (isInside(file, path.resolve(dataDir))) {
    log('signing: disabled, GL_SIGNING_KEY_FILE must be outside DATA_DIR');
    return null;
  }
  let pem: string;
  try {
    pem = await readFile(file, 'utf8');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw new Error('GL_SIGNING_KEY_FILE cannot be read');
    const { privateKey } = generateKeyPairSync('ed25519');
    pem = privateKey.export({ format: 'pem', type: 'pkcs8' }).toString();
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, pem, { mode: 0o600, flag: 'wx' });
    log('signing: generated a new Ed25519 key at GL_SIGNING_KEY_FILE');
  }
  let privateKey: KeyObject;
  try {
    privateKey = createPrivateKey({ key: pem, format: 'pem' });
  } catch {
    throw new Error('GL_SIGNING_KEY_FILE is not a PKCS8 PEM private key');
  }
  if (privateKey.asymmetricKeyType !== 'ed25519') throw new Error('GL_SIGNING_KEY_FILE is not an Ed25519 key');
  const publicKey = createPublicKey(privateKey);
  return {
    keyId: keyIdOf(publicKey),
    publicKeyPem: publicKey.export({ format: 'pem', type: 'spki' }).toString(),
    publicKey,
    sign: (message) => edSign(null, Buffer.from(message, 'utf8'), privateKey).toString('base64url'),
  };
}

export function verifySignedHead(head: SignedHead, publicKey: KeyObject): boolean {
  try {
    return edVerify(null, Buffer.from(signedMessage(head), 'utf8'), publicKey, Buffer.from(head.sig, 'base64url'));
  } catch {
    return false;
  }
}

/** The sidecar of signed heads per case (DATA_DIR/heads/<case>.jsonl), written in order, one queue per case. */
export class HeadSigner {
  private readonly queues = new Map<string, Promise<void>>();
  private readonly dir: string;
  readonly key: SigningKey | null;
  private readonly now: () => Date;
  private readonly log: (line: string) => void;

  constructor(dir: string, key: SigningKey | null, now: () => Date, log: (line: string) => void) {
    this.dir = dir;
    this.key = key;
    this.now = now;
    this.log = log;
  }

  private file(caseId: string): string {
    return path.join(this.dir, `${caseId}.jsonl`);
  }

  private enqueue(caseId: string, task: () => Promise<void>): Promise<void> {
    const run = (this.queues.get(caseId) ?? Promise.resolve()).then(task);
    const settled = run.then(
      () => undefined,
      () => undefined,
    );
    this.queues.set(caseId, settled);
    return settled;
  }

  /** Best effort, after a successful append: never throws, never awaited by the ledger write. */
  record(caseId: string, head: Pick<LedgerLine, 'seq' | 'hash'>): Promise<void> {
    const key = this.key;
    if (!key || !CASE_ID.test(caseId)) return Promise.resolve();
    return this.enqueue(caseId, async () => {
      try {
        const unsigned = { case_id: caseId, seq: head.seq, head_hash: head.hash, key_id: key.keyId, signed_at: this.now().toISOString() };
        const line: SignedHead = { ...unsigned, sig: key.sign(signedMessage(unsigned)) };
        await mkdir(this.dir, { recursive: true });
        await appendFile(this.file(caseId), `${JSON.stringify(line)}\n`, { mode: 0o600 });
      } catch (e) {
        this.log(`signing: head for one case not signed (${e instanceof Error ? e.name : 'error'})`);
      }
    });
  }

  /** Waits for every queued signature (tests, shutdown). */
  async flush(): Promise<void> {
    await Promise.all([...this.queues.values()]);
  }

  /** Deletes the sidecar with its case (mechanic delete and retention). Queued after pending signatures. */
  remove(caseId: string): Promise<void> {
    if (!CASE_ID.test(caseId)) return Promise.resolve();
    return this.enqueue(caseId, async () => {
      await rm(this.file(caseId), { force: true });
    }).then(() => {
      this.queues.delete(caseId);
    });
  }

  /** The last well-formed signed head in the sidecar, or null. */
  async latest(caseId: string): Promise<SignedHead | null> {
    if (!CASE_ID.test(caseId)) return null;
    await (this.queues.get(caseId) ?? Promise.resolve());
    let text: string;
    try {
      text = await readFile(this.file(caseId), 'utf8');
    } catch {
      return null;
    }
    const rows = text.split('\n').filter((l) => l.trim() !== '');
    for (let i = rows.length - 1; i >= 0; i -= 1) {
      try {
        const r = SignedHeadShape.safeParse(JSON.parse(rows[i]!));
        if (r.success && r.data.case_id === caseId) return r.data;
      } catch {
        // a torn last line: look at the one before
      }
    }
    return null;
  }

  /** Checks the latest signed head against the case's recomputed chain and this server's key. */
  async status(caseId: string, lines: readonly LedgerLine[]): Promise<SignatureReport> {
    if (!this.key) return { status: 'disabled' };
    const head = await this.latest(caseId);
    if (!head) return { status: 'missing' };
    const meta = { key_id: head.key_id, seq: head.seq, signed_at: head.signed_at };
    if (head.key_id !== this.key.keyId) return { status: 'other_key', ...meta };
    const upTo = lines.slice(0, head.seq);
    const chain = verifyChain(upTo);
    if (upTo.length !== head.seq || !chain.ok || chain.head !== head.head_hash) return { status: 'head_not_in_chain', ...meta };
    return { status: verifySignedHead(head, this.key.publicKey) ? 'valid' : 'invalid', ...meta };
  }
}
