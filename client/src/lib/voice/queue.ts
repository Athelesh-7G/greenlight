// The voice queue (DEC-305): one FIFO for every action of every utterance. Each action resolves its target when it
// RUNS (never when it was heard), runs through the real control, and is awaited before the next starts; one action
// that fails or times out (5 s) never drops the rest. Undo (DEC-306) compensates the last entry that changed
// something: accept/add -> remove, quantity -> previous, urgency -> previous; anything else "Can't undo that".
import { type ActionStatus, FeedStore } from './feed.ts';

export const ACTION_TIMEOUT_MS = 5_000;
export const CANT_UNDO = "Can't undo that";
export const NOTHING_TO_UNDO = 'Nothing to undo';

/** A compensation: runs as voice with the given command id, or as the person's own tap when null (the Undo chip). */
export type Undo = (commandId: string | null) => Promise<Outcome>;
export type Outcome =
  | { readonly status: 'done'; readonly message?: string; readonly undo?: Undo; readonly changed?: boolean }
  | { readonly status: Exclude<ActionStatus, 'done' | 'queued' | 'running'>; readonly message: string };

export interface Job {
  readonly label: string;
  readonly run: () => Promise<Outcome>;
}

interface Done {
  readonly entryId: string;
  readonly undos: Undo[];
  /** Labels of changes that have no compensation (dismiss, remove, apply reason, budget). */
  readonly cant: string[];
}

const timeout = (ms: number) => new Promise<Outcome>((r) => setTimeout(() => r({ status: 'failed', message: 'Timed out. Check the screen, then say it again' }), ms));

export class VoiceQueue {
  private tail: Promise<void> = Promise.resolve();
  /** Entries that changed something, newest last (what Undo works on). */
  private history: Done[] = [];

  constructor(
    readonly feed: FeedStore,
    private readonly timeoutMs = ACTION_TIMEOUT_MS,
  ) {}

  /** Adds an entry's jobs to the end of the queue; resolves when they have all run. */
  enqueue(entryId: string, jobs: readonly Job[]): Promise<void> {
    const run = this.tail.then(() => this.runEntry(entryId, jobs));
    this.tail = run.catch(() => undefined);
    return run;
  }

  /** Idle: nothing queued or running. */
  idle(): Promise<void> {
    return this.tail;
  }

  private async runEntry(entryId: string, jobs: readonly Job[]): Promise<void> {
    const undos: Undo[] = [];
    const cant: string[] = [];
    let changed = false;
    for (let i = 0; i < jobs.length; i += 1) {
      this.feed.setAction(entryId, i, 'running');
      let out: Outcome;
      try {
        out = await Promise.race([jobs[i]!.run(), timeout(this.timeoutMs)]);
      } catch (e) {
        out = { status: 'failed', message: e instanceof Error ? e.message : 'Failed' };
      }
      this.feed.setAction(entryId, i, out.status, out.message);
      if (out.status === 'done' && out.changed) {
        changed = true;
        if (out.undo) undos.push(out.undo);
        else cant.push(jobs[i]!.label);
      }
    }
    if (changed) {
      this.history.push({ entryId, undos, cant });
      if (this.history.length > 20) this.history.shift();
      this.feed.setUndoable(undos.length > 0 ? entryId : null);
    }
  }

  /** A job that undoes the latest change (resolved when it runs). commandId null = the person tapped Undo. */
  undoJob(commandId: string | null): Job {
    return {
      label: 'Undo',
      run: async () => {
        const last = this.history.pop();
        if (!last) return { status: 'ignored', message: NOTHING_TO_UNDO };
        this.feed.setUndoable(null);
        if (last.undos.length === 0) return { status: 'ignored', message: CANT_UNDO };
        const failures: string[] = [];
        for (const u of [...last.undos].reverse()) {
          const r = await u(commandId);
          if (r.status !== 'done') failures.push(r.message);
        }
        if (failures.length) return { status: 'failed', message: failures.join('; ') };
        return { status: 'done', message: last.cant.length ? `Undone, except: ${last.cant.join(', ')} (${CANT_UNDO.toLowerCase()})` : 'Undone' };
      },
    };
  }
}
