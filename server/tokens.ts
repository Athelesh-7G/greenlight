// Customer link tokens (PLAN 7.4): 32 random bytes, base64url, shown once. Only a salted SHA-256 is stored in
// data/tokens.json, together with the case id, a random link id, expiry and revocation time.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { readJsonFile, WriteQueue, writeJsonFile } from './json-file.ts';

const LinkRecord = z.strictObject({
  link_id: z.string(),
  case_id: z.string(),
  salt: z.string().regex(/^[0-9a-f]{32}$/),
  hash: z.string().regex(/^[0-9a-f]{64}$/),
  created_at: z.string(),
  expires_at: z.string(),
  revoked_at: z.string().nullable(),
});
export type LinkRecord = z.infer<typeof LinkRecord>;
const TokenFile = z.strictObject({ version: z.literal(1), links: z.array(LinkRecord) });

const saltedHash = (salt: string, token: string): string => createHash('sha256').update(`${salt}:${token}`, 'utf8').digest('hex');

export class TokenStore {
  private readonly file: string;
  private readonly now: () => Date;
  private links: LinkRecord[] = [];
  private readonly writes = new WriteQueue();

  private constructor(file: string, now: () => Date) {
    this.file = file;
    this.now = now;
  }

  static async open(file: string, now: () => Date): Promise<TokenStore> {
    const store = new TokenStore(file, now);
    store.links = (await readJsonFile(file, TokenFile, { version: 1, links: [] })).links;
    return store;
  }

  private persist(): Promise<void> {
    const links = [...this.links];
    return this.writes.run(() => writeJsonFile(this.file, { version: 1, links }));
  }

  /** Issues a new link for the case and revokes any earlier active one. Returns the plaintext token once. */
  async issue(caseId: string, linkId: string, ttlMs: number): Promise<string> {
    const at = this.now();
    for (const l of this.links) if (l.case_id === caseId && l.revoked_at === null) l.revoked_at = at.toISOString();
    const token = randomBytes(32).toString('base64url');
    const salt = randomBytes(16).toString('hex');
    this.links.push({ link_id: linkId, case_id: caseId, salt, hash: saltedHash(salt, token), created_at: at.toISOString(), expires_at: new Date(at.getTime() + ttlMs).toISOString(), revoked_at: null });
    await this.persist();
    return token;
  }

  /** Constant-time check against every active, unexpired link. */
  verify(token: string): LinkRecord | null {
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
    const now = this.now();
    let found: LinkRecord | null = null;
    for (const l of this.links) {
      const match = timingSafeEqual(Buffer.from(saltedHash(l.salt, token), 'hex'), Buffer.from(l.hash, 'hex'));
      if (match && l.revoked_at === null && new Date(l.expires_at) > now) found = l;
    }
    return found;
  }

  isActive(linkId: string | null): boolean {
    const l = this.links.find((x) => x.link_id === linkId);
    return l !== undefined && l.revoked_at === null && new Date(l.expires_at) > this.now();
  }

  async revokeCase(caseId: string): Promise<void> {
    let changed = false;
    for (const l of this.links) {
      if (l.case_id === caseId && l.revoked_at === null) {
        l.revoked_at = this.now().toISOString();
        changed = true;
      }
    }
    if (changed) await this.persist();
  }

  async removeCase(caseId: string): Promise<void> {
    const before = this.links.length;
    this.links = this.links.filter((l) => l.case_id !== caseId);
    if (this.links.length !== before) await this.persist();
  }
}
