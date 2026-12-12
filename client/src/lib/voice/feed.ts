// The voice feed (DEC-306): a small store of what was heard and what voice did with it. Last 20 entries, each kept
// until dismissed or 10 minutes old. Each entry shows the transcript, the parsed actions and a status per action.
// Nothing here is persisted: the feed lives in memory for this page only (no audio, no stored transcripts).

export type ActionStatus = 'queued' | 'running' | 'done' | 'failed' | 'needs-tap' | 'ignored';

export interface FeedAction {
  readonly id: string;
  readonly label: string;
  readonly status: ActionStatus;
  readonly message?: string;
}

export interface FeedEntry {
  readonly id: string;
  readonly at: number;
  readonly heard: string;
  /** A one-line result for the whole entry ("Not understood", "Understood, but nothing to press on this screen"). */
  readonly note?: string;
  readonly actions: readonly FeedAction[];
  /** Whether the Undo chip is offered on this entry (only ever on the latest undoable one). */
  readonly undoable: boolean;
}

export const FEED_MAX = 20;
export const FEED_TTL_MS = 10 * 60_000;

export const NOT_UNDERSTOOD = 'Not understood';
export const NOTHING_TO_PRESS = 'Understood, but nothing to press on this screen';

/** Server error codes in plain words (the feed never shows a raw code). */
export const VOICE_ERROR_TEXT: Readonly<Record<string, string>> = {
  VOICE_URGENCY_NOT_SAID: "Say the urgency word, e.g. 'urgent'",
  VOICE_QTY_ONLY: "A price can't be spoken: it is filled in for you to tap Set",
  VOICE_TAP_ONLY: 'That is a tap: the button is highlighted for you',
  VOICE_SOURCE_REQUIRED: 'That voice action lost its command. Say it again',
  VOICE_COMMAND_UNKNOWN: 'That command has expired. Say it again',
  NETWORK: 'No connection. Check the network and say it again',
  VOICE_NEEDS_DRAFT: 'Nothing spoken to use here. Tap the button instead',
  FINDING_NOT_PENDING: 'That finding is already decided',
  INVALID_QTY: 'That quantity is not allowed',
  NO_CHANGE: 'Nothing changed',
  VERSION_MISMATCH: 'The item changed meanwhile. Say it again',
  STALE_VIEW: 'The screen was out of date. Say it again',
  RATE_LIMITED: 'Too many requests. Wait a moment',
};
export function humanError(code: string, message: string): string {
  return VOICE_ERROR_TEXT[code] ?? message;
}

type Listener = () => void;

export class FeedStore {
  private entries: FeedEntry[] = [];
  private readonly listeners = new Set<Listener>();
  private seq = 0;

  constructor(private readonly now: () => number = () => Date.now()) {}

  subscribe = (l: Listener): (() => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };

  /** Newest first; expired entries are dropped on read. */
  snapshot = (): readonly FeedEntry[] => {
    this.prune();
    return this.entries;
  };

  private emit() {
    for (const l of this.listeners) l();
  }

  private prune() {
    const cutoff = this.now() - FEED_TTL_MS;
    const kept = this.entries.filter((e) => e.at >= cutoff).slice(0, FEED_MAX);
    if (kept.length !== this.entries.length) this.entries = kept;
  }

  add(heard: string, labels: readonly string[], note?: string): FeedEntry {
    this.seq += 1;
    const id = `v${this.seq}`;
    const entry: FeedEntry = { id, at: this.now(), heard, ...(note ? { note } : {}), actions: labels.map((label, i) => ({ id: `${id}.${i}`, label, status: 'queued' })), undoable: false };
    this.entries = [entry, ...this.entries];
    this.prune();
    this.emit();
    return entry;
  }

  get(id: string): FeedEntry | undefined {
    return this.entries.find((e) => e.id === id);
  }

  private patch(id: string, f: (e: FeedEntry) => FeedEntry) {
    let changed = false;
    this.entries = this.entries.map((e) => {
      if (e.id !== id) return e;
      changed = true;
      return f(e);
    });
    if (changed) this.emit();
  }

  setAction(entryId: string, index: number, status: ActionStatus, message?: string): void {
    this.patch(entryId, (e) => ({ ...e, actions: e.actions.map((a, i) => (i === index ? { id: a.id, label: a.label, status, ...(message ? { message } : {}) } : a)) }));
  }

  setNote(entryId: string, note: string): void {
    this.patch(entryId, (e) => ({ ...e, note }));
  }

  /** Offers Undo on one entry only (the latest undoable); every other entry loses it. */
  setUndoable(entryId: string | null): void {
    this.entries = this.entries.map((e) => (e.undoable === (e.id === entryId) ? e : { ...e, undoable: e.id === entryId }));
    this.emit();
  }

  dismiss(id: string): void {
    const before = this.entries.length;
    this.entries = this.entries.filter((e) => e.id !== id);
    if (this.entries.length !== before) this.emit();
  }

  clear(): void {
    this.entries = [];
    this.emit();
  }
}
