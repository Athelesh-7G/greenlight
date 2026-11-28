// Cookie sessions for the garage and for customers. The cookie holds 32 random bytes; only its SHA-256 is
// kept (in memory and in data/sessions.json), so a copy of the data directory cannot be replayed as a login.
import { createHash, randomBytes } from 'node:crypto';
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
const SessionFile = z.strictObject({ version: z.literal(1), sessions: z.array(SessionRecord) });

export const hashSecret = (raw: string): string => createHash('sha256').update(raw, 'utf8').digest('hex');

export class SessionStore {
  private readonly file: string;
  private readonly now: () => Date;
  private readonly byHash = new Map<string, SessionRecord>();
  private readonly writes = new WriteQueue();

  private constructor(file: string, now: () => Date) {
    this.file = file;
    this.now = now;
  }

  static async open(file: string, now: () => Date): Promise<SessionStore> {
    const store = new SessionStore(file, now);
    const data = await readJsonFile(file, SessionFile, { version: 1, sessions: [] });
    for (const s of data.sessions) if (new Date(s.expires_at) > now()) store.byHash.set(s.hash, s);
    return store;
  }

  private persist(): Promise<void> {
    const sessions = [...this.byHash.values()];
    return this.writes.run(() => writeJsonFile(this.file, { version: 1, sessions }));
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
