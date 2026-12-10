// CaseStore: per-case single writer over the hash-chained JSONL ledger (PLAN 7.3, 9.7).
// For every command: validate (decide) -> compute events -> fold into a candidate state -> append lines and
// fsync -> only then publish the new in-memory state and report success. A failed write changes nothing.
import path from 'node:path';
import { apply } from '../engine/apply.ts';
import type { Command } from '../engine/commands.ts';
import { decide, recoveryNoteEvent, type EngineDeps, type RejectionCode } from '../engine/decide.ts';
import type { EngineEvent } from '../engine/events.ts';
import { initialState, type CaseState } from '../engine/state.ts';
import { buildLines, serializeLines, type LedgerLine } from './chain.ts';
import { sha256Hex } from './hash.ts';
import { nodeLedgerIO, type LedgerIO } from './io.ts';
import { loadCase, type Integrity } from './replay.ts';

export type StoreCode = 'LEDGER_BROKEN' | 'LEDGER_WRITE_FAILED' | 'INVALID_CASE_ID' | 'CASE_NOT_FOUND' | 'RATE_CARD_UNAVAILABLE' | 'INTERNAL';

export type ExecuteResult =
  | { readonly ok: true; readonly duplicate: false; readonly lines: readonly LedgerLine[]; readonly state: CaseState }
  | { readonly ok: true; readonly duplicate: true; readonly event_ids: readonly string[]; readonly state: CaseState }
  | { readonly ok: false; readonly code: RejectionCode | StoreCode; readonly message: string };

export interface BootReport {
  readonly case_id: string;
  readonly integrity: Integrity;
  readonly reason: string | null;
  readonly events: number;
  readonly recovered_partial: boolean;
}

export interface CaseView {
  readonly state: CaseState;
  readonly integrity: Integrity;
  readonly reason: string | null;
  readonly lines: readonly LedgerLine[];
}

interface Runtime {
  state: CaseState;
  lines: LedgerLine[];
  integrity: Integrity;
  reason: string | null;
  bytes: number;
  needsReload: boolean;
}

const CASE_ID = /^[A-Za-z0-9_-]{1,64}$/;

export interface CaseStoreOptions {
  /** Directory holding <case_id>.jsonl files (e.g. data/cases). */
  readonly dir: string;
  /** One set of deps for every case (tests, scripts), or ... */
  readonly deps?: EngineDeps;
  /** ... DEC-230: deps per case, so each case gets its domain's rate card. Throwing means "this case's card is
   * unavailable": its commands fail with RATE_CARD_UNAVAILABLE; nothing falls back to another card. */
  readonly depsFor?: (caseId: string) => EngineDeps;
  readonly io?: LedgerIO;
}

export class CaseStore {
  private readonly dir: string;
  private readonly depsFor: (caseId: string) => EngineDeps;
  private readonly io: LedgerIO;
  private readonly cases = new Map<string, Runtime>();
  private readonly queues = new Map<string, Promise<void>>();

  constructor(options: CaseStoreOptions) {
    this.dir = options.dir;
    const { deps, depsFor } = options;
    if (depsFor) this.depsFor = depsFor;
    else if (deps) this.depsFor = () => deps;
    else throw new Error('CaseStore needs deps or depsFor');
    this.io = options.io ?? nodeLedgerIO;
  }

  private file(caseId: string): string {
    return path.join(this.dir, `${caseId}.jsonl`);
  }

  /** Replays every case on disk: verify the chain, fold, and set aside a partial final line. */
  async boot(): Promise<BootReport[]> {
    await this.io.mkdirp(this.dir);
    const names = (await this.io.list(this.dir)).filter((f) => f.endsWith('.jsonl')).sort();
    const reports: BootReport[] = [];
    for (const name of names) {
      const caseId = name.slice(0, -'.jsonl'.length);
      if (!CASE_ID.test(caseId)) continue;
      reports.push(await this.enqueue(caseId, () => this.load(caseId)));
    }
    return reports;
  }

  private async load(caseId: string): Promise<BootReport> {
    const file = this.file(caseId);
    const text = (await this.io.readText(file)) ?? '';
    const loaded = loadCase(text);
    const rt: Runtime = { state: loaded.state, lines: [...loaded.lines], integrity: loaded.integrity, reason: loaded.reason, bytes: loaded.valid_bytes, needsReload: false };
    let recovered = false;
    // DEC-230: the recovery note needs this case's deps; if its card is unavailable the partial line stays where it
    // is (replay ignores it) and the case's commands fail visibly until the card loads.
    let deps: EngineDeps | null = null;
    try {
      deps = this.depsFor(caseId);
    } catch {
      deps = null;
    }
    if (loaded.integrity === 'OK' && loaded.partial !== null && deps !== null) {
      // Explicit, journalled recovery: keep the bytes in <case>.partial, cut them from the ledger, note it.
      await this.io.appendDurable(path.join(this.dir, `${caseId}.partial`), loaded.partial.endsWith('\n') ? loaded.partial : `${loaded.partial}\n`);
      await this.io.truncate(file, loaded.valid_bytes);
      const note = recoveryNoteEvent(
        caseId,
        `incomplete final line (${Buffer.byteLength(loaded.partial, 'utf8')} bytes, sha256 ${sha256Hex(loaded.partial)}) moved to ${caseId}.partial`,
        deps,
      );
      const lines = buildLines(rt.lines.at(-1) ?? null, [note]);
      const data = serializeLines(lines);
      await this.io.appendDurable(file, data);
      rt.state = apply(rt.state, note);
      rt.lines.push(...lines);
      rt.bytes += Buffer.byteLength(data, 'utf8');
      recovered = true;
    }
    this.cases.set(caseId, rt);
    return { case_id: caseId, integrity: rt.integrity, reason: rt.reason, events: rt.lines.length, recovered_partial: recovered };
  }

  get(caseId: string): CaseView | null {
    const rt = this.cases.get(caseId);
    return rt ? { state: rt.state, integrity: rt.integrity, reason: rt.reason, lines: [...rt.lines] } : null;
  }

  /** Deletes a case: its ledger and any .partial file (mechanic delete or retention). Queued like a command. */
  remove(caseId: string): Promise<boolean> {
    if (!CASE_ID.test(caseId)) return Promise.resolve(false);
    return this.enqueue(caseId, async () => {
      const existed = this.cases.delete(caseId);
      await this.io.remove(this.file(caseId));
      await this.io.remove(path.join(this.dir, `${caseId}.partial`));
      return existed;
    });
  }

  caseIds(): string[] {
    return [...this.cases.keys()].sort();
  }

  execute(caseId: string, command: Command): Promise<ExecuteResult> {
    if (!CASE_ID.test(caseId)) return Promise.resolve({ ok: false, code: 'INVALID_CASE_ID', message: 'case id must be 1-64 chars of A-Z a-z 0-9 _ -' });
    return this.enqueue(caseId, () => this.run(caseId, command));
  }

  /** Per-case single-writer queue: commands for one case run strictly one at a time. */
  private enqueue<T>(caseId: string, task: () => Promise<T>): Promise<T> {
    const prev = this.queues.get(caseId) ?? Promise.resolve();
    const run = prev.then(task);
    this.queues.set(
      caseId,
      run.then(
        () => undefined,
        () => undefined,
      ),
    );
    return run;
  }

  private async run(caseId: string, command: Command): Promise<ExecuteResult> {
    let rt = this.cases.get(caseId);
    if (rt?.needsReload) {
      await this.load(caseId);
      rt = this.cases.get(caseId);
    }
    if (!rt) {
      if ((await this.io.readText(this.file(caseId))) !== null) {
        await this.load(caseId);
        rt = this.cases.get(caseId);
      } else if (command.type === 'open_case') {
        if (command.case_id !== caseId) return { ok: false, code: 'WRONG_CASE', message: 'command is for another case (GL-16)' };
        rt = { state: initialState(), lines: [], integrity: 'OK', reason: null, bytes: 0, needsReload: false };
      } else {
        return { ok: false, code: 'CASE_NOT_FOUND', message: `no case ${caseId}` };
      }
    }
    if (!rt) return { ok: false, code: 'INTERNAL', message: 'case failed to load' };
    if (rt.integrity === 'BROKEN') {
      return { ok: false, code: 'LEDGER_BROKEN', message: `This case cannot be changed; its record failed verification (${rt.reason ?? 'unknown'})` };
    }

    let deps: EngineDeps;
    try {
      deps = this.depsFor(caseId);
    } catch (e) {
      return { ok: false, code: 'RATE_CARD_UNAVAILABLE', message: e instanceof Error ? e.message : String(e) };
    }
    const decision = decide(rt.state, command, deps);
    if (!decision.ok) return decision;
    if (decision.duplicate) return { ok: true, duplicate: true, event_ids: decision.event_ids, state: rt.state };

    let candidate = rt.state;
    try {
      candidate = decision.events.reduce((s: CaseState, e: EngineEvent) => apply(s, e), rt.state);
    } catch (e) {
      return { ok: false, code: 'INTERNAL', message: `engine refused its own events: ${e instanceof Error ? e.message : String(e)}` };
    }

    const lines = buildLines(rt.lines.at(-1) ?? null, decision.events);
    const data = serializeLines(lines);
    const file = this.file(caseId);
    try {
      if (rt.lines.length === 0) await this.io.mkdirp(this.dir);
      await this.io.appendDurable(file, data);
    } catch (e) {
      // Roll back our own uncommitted bytes; if that is impossible, reload (and recover) before the next command.
      try {
        await this.io.truncate(file, rt.bytes);
      } catch {
        rt.needsReload = true;
      }
      return { ok: false, code: 'LEDGER_WRITE_FAILED', message: `ledger write failed; nothing changed (${e instanceof Error ? e.message : String(e)})` };
    }

    rt.state = candidate;
    rt.lines.push(...lines);
    rt.bytes += Buffer.byteLength(data, 'utf8');
    this.cases.set(caseId, rt);
    return { ok: true, duplicate: false, lines, state: candidate };
  }
}
