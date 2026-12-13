// DEC-386/DEC-397: each case's mechanic language ('ta' | 'hi' | 'en'), stored OUTSIDE the engine and the ledger in DATA_DIR
// (mechanic-language.json), with the same durable small-file writer as tokens and sessions (temp file, fsync, rename).
// Chosen once when the case is opened; read by the server on every speech, translation and recorded turn; never taken
// from a client request after that. No entry (every case before DEC-386, or a file that was lost) means Tamil.
import { z } from 'zod';
import { isMechLang, type MechLang } from '../src/understand/mechanic-language.ts';
import { readJsonFile, writeJsonFile, WriteQueue } from './json-file.ts';

const FileSchema = z.strictObject({ version: z.literal(1), cases: z.record(z.string().max(160), z.enum(['ta', 'hi', 'en'])) });

export class MechanicLanguageStore {
  private readonly cases = new Map<string, MechLang>();
  private readonly queue = new WriteQueue();

  private readonly file: string | null;

  private constructor(file: string | null) {
    this.file = file;
  }

  static async open(file: string): Promise<MechanicLanguageStore> {
    const s = new MechanicLanguageStore(file);
    const data = await readJsonFile(file, FileSchema, { version: 1 as const, cases: {} });
    for (const [id, lang] of Object.entries(data.cases)) if (isMechLang(lang)) s.cases.set(id, lang);
    return s;
  }

  /** An in-memory store (tests that build Services by hand). */
  static memory(): MechanicLanguageStore {
    return new MechanicLanguageStore(null);
  }

  /** The case's mechanic language; Tamil when none was stored. */
  get(caseId: string): MechLang {
    return this.cases.get(caseId) ?? 'ta';
  }

  /** True when this case has a stored entry (a Tamil default is never written). */
  has(caseId: string): boolean {
    return this.cases.has(caseId);
  }

  async set(caseId: string, lang: MechLang): Promise<void> {
    if (lang === 'ta') return this.remove(caseId);
    this.cases.set(caseId, lang);
    await this.persist();
  }

  async remove(caseId: string): Promise<void> {
    if (!this.cases.delete(caseId)) return;
    await this.persist();
  }

  private persist(): Promise<void> {
    const file = this.file;
    if (file === null) return Promise.resolve();
    const snapshot = { version: 1 as const, cases: Object.fromEntries([...this.cases].sort(([a], [b]) => a.localeCompare(b))) };
    return this.queue.run(() => writeJsonFile(file, snapshot));
  }
}
