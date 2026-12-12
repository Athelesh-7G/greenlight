// The voice controller (DEC-305): one per page side. It takes a transcript and the commandId the server registered for
// it (from the command clip, or the GL_VOICE_DEBUG text box), parses it with the pure grammar, writes a feed entry,
// and queues one job per command. No countdown: a job runs when its turn comes; Undo compensates afterwards.
// Nothing is persisted: ignored transcripts live only in this page's feed.
import { parseUtterance } from '../../../../src/understand/commands.ts';
import { contextFor, customerScreen, jobFor, labelFor, mechanicScreen, type Lexicon, type RunEnv } from './dispatch.ts';
import { FeedStore, NOT_UNDERSTOOD, NOTHING_TO_PRESS } from './feed.ts';
import { VoiceQueue, type Job } from './queue.ts';
import type { VoiceSide } from './registry.ts';

/** The same transcript twice within this window is one command (a clip uploaded twice, an echo). */
export const DEDUP_MS = 3_000;
/** DEC-390: a lexicon fetched when the clip ended serves that clip's transcript if it arrives within this window. */
export const PREFETCH_MS = 20_000;
const EMPTY: Lexicon = { items: [], case_items: [] };

/** Mechanic case id from the URL (Live garage or the sample garage pane); null on the case list. */
export function caseIdFromPath(path: string): string | null {
  return /^\/garage\/case\/([A-Za-z0-9_-]+)/.exec(path)?.[1] ?? /^\/sample\/garage\/([A-Za-z0-9_-]+)/.exec(path)?.[1] ?? null;
}

/** The API base for this side: /api/me for the customer, the open case for the mechanic (null on the list). */
export function voiceBase(side: VoiceSide, path: string): string | null {
  if (side === 'customer') return '/api/me';
  const id = caseIdFromPath(path);
  return id ? `/api/cases/${encodeURIComponent(id)}` : null;
}

export interface ControllerDeps {
  readonly side: VoiceSide;
  readonly path?: () => string;
  readonly fetchLexicon?: (base: string) => Promise<Lexicon>;
  readonly now?: () => number;
  /** Called when the person says "stop listening". */
  readonly onStopListening?: () => void;
  /** Called whenever a command was recognised (resets the idle timer). */
  readonly onRecognised?: () => void;
}

const defaultFetch = async (base: string): Promise<Lexicon> => {
  const res = await fetch(`${base}/command-lexicon`, { credentials: 'same-origin', cache: 'no-store' }).catch(() => null);
  return res?.ok ? ((await res.json()) as Lexicon) : EMPTY;
};

export class VoiceController {
  readonly feed: FeedStore;
  readonly queue: VoiceQueue;
  private last: { text: string; at: number } | null = null;
  private readonly path: () => string;
  private readonly fetchLex: (base: string) => Promise<Lexicon>;
  private readonly now: () => number;
  private prefetched: { p: Promise<Lexicon>; at: number } | null = null;

  constructor(private readonly deps: ControllerDeps) {
    this.path = deps.path ?? (() => window.location.pathname);
    this.fetchLex = deps.fetchLexicon ?? defaultFetch;
    this.now = deps.now ?? (() => Date.now());
    this.feed = new FeedStore(this.now);
    this.queue = new VoiceQueue(this.feed);
  }

  base(): string | null {
    return voiceBase(this.deps.side, this.path());
  }

  lexicon = async (): Promise<Lexicon> => {
    const b = this.base();
    return b ? this.fetchLex(b) : EMPTY;
  };

  /**
   * DEC-390, customer side: fetch the lexicon while the clip uploads and transcribes, so the transcript is parsed and
   * run without another round trip. The garage keeps fetching after the transcript (its jobs read fresh state).
   */
  prefetchLexicon(): void {
    if (this.deps.side !== 'customer') return;
    this.prefetched = { p: this.lexicon(), at: this.now() };
  }
  private lexiconForUtterance(): Promise<Lexicon> {
    const pre = this.prefetched;
    this.prefetched = null;
    return pre && this.now() - pre.at < PREFETCH_MS ? pre.p : this.lexicon();
  }

  /** Handles one transcript. Resolves when its jobs have run (tests await this; the UI does not). */
  async handle(heard: string, commandId: string): Promise<void> {
    const text = heard.trim();
    if (!text) return;
    const at = this.now();
    if (this.last && this.last.text === text && at - this.last.at < DEDUP_MS) return;
    this.last = { text, at };
    const side = this.deps.side;
    // DEC-390: the customer side fetches the lexicon once per utterance (or uses the one prefetched at clip end).
    const lex = side === 'customer' ? await this.lexiconForUtterance() : await this.lexicon();
    const screen = side === 'mechanic' ? (this.base() ? mechanicScreen(this.path()) : 'list') : customerScreen();
    const parsed = parseUtterance(text, contextFor(side, lex, screen));
    if ('none' in parsed) {
      this.feed.add(text, [], NOT_UNDERSTOOD);
      return;
    }
    this.deps.onRecognised?.();
    if (parsed.commands.some((c) => c.command === 'stop_listening')) {
      this.feed.add(text, [], 'Stopped listening');
      this.deps.onStopListening?.();
      return;
    }
    const env: RunEnv = { side, commandId, lexicon: side === 'customer' ? () => Promise.resolve(lex) : this.lexicon, path: this.path };
    const jobs: Job[] = parsed.commands.map((c) => (c.command === 'undo' ? this.queue.undoJob(commandId) : jobFor(c, env, lex)));
    const entry = this.feed.add(text, parsed.commands.map((c) => labelFor(c, lex)));
    await this.queue.enqueue(entry.id, jobs);
    const after = this.feed.get(entry.id);
    if (after && after.actions.length > 0 && after.actions.every((a) => a.status === 'ignored')) this.feed.setNote(entry.id, NOTHING_TO_PRESS);
  }

  /** The Undo chip: the person's own tap (no voice source). */
  async undoByTap(): Promise<void> {
    const entry = this.feed.add('Undo (tapped)', ['Undo']);
    await this.queue.enqueue(entry.id, [this.queue.undoJob(null)]);
  }

  /** A failure before any transcript (upload or speech provider): shown in the feed, never queued. */
  fail(message: string): void {
    this.feed.add('', [], message);
  }
}
