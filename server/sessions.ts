// Cookie sessions for the garage and for customers. The cookie holds 32 random bytes; only its SHA-256 is
// kept (in memory and in data/sessions.json), so a copy of the data directory cannot be replayed as a login.
// Batch E (D8): the file also keeps a fingerprint of GARAGE_PASSCODE (scrypt with a per-install random salt; never the
// passcode). When the server starts under a different passcode, every GARAGE session is signed out; customer sessions
// are kept (they belong to a link, not to the passcode). A file without a fingerprint (first start, or a file from an
// older version) adopts the current passcode and signs nobody out (DEC-187).
import { createHash, randomBytes, scryptSync } from 'node:crypto';
import { z } from 'zod';
import { readJsonFile, WriteQueue, writeJsonFile } from './json-file.ts';

export type SessionKind = 'garage' | 'customer';

const SessionRecord = z.strictObject({
  hash: z.string().regex(/^[0-9a-f]{64}$/),
  kind: z.enum(['garage', 'customer']),
  case_id: z.string().nullable(),
  link_id: z.string().nullable(),
  created_at: z.string(),
  expires_at: z.string(),
});
type SessionRecord = z.infer<typeof SessionRecord>;
const PasscodeFingerprint = z.strictObject({ salt: z.string().regex(/^[0-9a-f]{32}$/), fp: z.string().regex(/^[0-9a-f]{64}$/) });
type PasscodeFingerprint = z.infer<typeof PasscodeFingerprint>;
const SessionFile = z.strictObject({ version: z.literal(1), sessions: z.array(SessionRecord), garage_passcode: PasscodeFingerprint.optional() });

/** A non-reversible fingerprint of the garage passcode: scrypt (N=2^14, r=8, p=1, 32 bytes) with the install's salt. */
export const passcodeFingerprint = (passcode: string, saltHex: string): string => scryptSync(passcode.normalize('NFC'), Buffer.from(saltHex, 'hex'), 32, { N: 16384, r: 8, p: 1 }).toString('hex');

export interface OpenOptions {
  /** The GARAGE_PASSCODE this process runs under ('' when the garage needs none). Omit to skip the check. */
  readonly passcode?: string;
  readonly log?: (line: string) => void;
}

export const hashSecret = (raw: string): string => createHash('sha256').update(raw, 'utf8').digest('hex');

export class SessionStore {
  private readonly file: string;
  private readonly now: () => Date;
  private readonly byHash = new Map<string, SessionRecord>();
  private readonly writes = new WriteQueue();
  private passcodeFp: PasscodeFingerprint | undefined;

  private constructor(file: string, now: () => Date) {
    this.file = file;
    this.now = now;
  }

  static async open(file: string, now: () => Date, opts: OpenOptions = {}): Promise<SessionStore> {
    const store = new SessionStore(file, now);
    const data = await readJsonFile(file, SessionFile, { version: 1, sessions: [] });
    for (const s of data.sessions) if (new Date(s.expires_at) > now()) store.byHash.set(s.hash, s);
    store.passcodeFp = data.garage_passcode;
    if (opts.passcode !== undefined) {
      const stored = data.garage_passcode;
      if (!stored) {
        // First start (or a file from before D8): adopt this passcode; nobody is signed out.
        const salt = randomBytes(16).toString('hex');
        store.passcodeFp = { salt, fp: passcodeFingerprint(opts.passcode, salt) };
        await store.persist();
      } else if (passcodeFingerprint(opts.passcode, stored.salt) !== stored.fp) {
        let n = 0;
        for (const [h, s] of store.byHash) {
          if (s.kind === 'garage') {
            store.byHash.delete(h);
            n += 1;
          }
        }
        store.passcodeFp = { salt: stored.salt, fp: passcodeFingerprint(opts.passcode, stored.salt) };
        await store.persist();
        opts.log?.(`Garage passcode changed since the last start: ${n} garage session(s) signed out; customer sessions kept.`);
      }
    }
    return store;
  }

  private persist(): Promise<void> {
    const sessions = [...this.byHash.values()];
    const fp = this.passcodeFp;
    return this.writes.run(() => writeJsonFile(this.file, { version: 1, sessions, ...(fp ? { garage_passcode: fp } : {}) }));
  }

  async create(kind: SessionKind, ttlMs: number, caseId: string | null = null, linkId: string | null = null): Promise<string> {
    const raw = randomBytes(32).toString('base64url');
    const at = this.now();
    this.byHash.set(hashSecret(raw), {
      hash: hashSecret(raw),
      kind,
      case_id: caseId,
      link_id: linkId,
      created_at: at.toISOString(),
      expires_at: new Date(at.getTime() + ttlMs).toISOString(),
    });
    await this.persist();
    return raw;
  }

  lookup(raw: string | undefined, kind: SessionKind): SessionRecord | null {
    if (!raw || raw.length > 200) return null;
    const rec = this.byHash.get(hashSecret(raw));
    if (!rec || rec.kind !== kind) return null;
    if (new Date(rec.expires_at) <= this.now()) return null;
    return rec;
  }

  async revoke(raw: string): Promise<void> {
    if (this.byHash.delete(hashSecret(raw))) await this.persist();
  }

  async revokeWhere(pred: (s: SessionRecord) => boolean): Promise<number> {
    let n = 0;
    for (const [h, s] of this.byHash) {
      if (pred(s)) {
        this.byHash.delete(h);
        n += 1;
      }
    }
    if (n > 0) await this.persist();
    return n;
  }
}
