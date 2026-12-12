// DEC-304: the voice command registry. A command-audio route transcribes a clip and registers the transcript here under
// a random commandId; an action route that is asked to act "by voice" (source 'stt') must name a commandId that this
// server issued to the SAME session and role in the last 5 minutes. The server never takes transcript text from a
// request body for a voice action: the words it records (an urgency command turn, GL-10) come from this registry only.
// In memory only (single instance, like the case queue); a restart forgets every entry, so voice actions then fail
// visibly (409) and the person speaks again. Audio is never kept here, only the transcript.
import { randomUUID } from 'node:crypto';

export type VoiceRole = 'mechanic' | 'customer';

export interface CommandEntry {
  readonly sessionKey: string;
  readonly role: VoiceRole;
  readonly transcript: string;
  readonly createdAt: number;
}

export const COMMAND_TTL_MS = 5 * 60_000;
export const COMMAND_MAX_ENTRIES = 200;
export const VOICE_COMMAND_UNKNOWN = 'VOICE_COMMAND_UNKNOWN';
export const VOICE_COMMAND_UNKNOWN_MESSAGE = 'That voice command has expired or belongs to another screen. Say it again, or tap.';

export class CommandRegistry {
  private readonly entries = new Map<string, CommandEntry>();
  private readonly nowMs: () => number;
  private readonly newId: () => string;
  private readonly ttlMs: number;
  private readonly max: number;

  constructor(nowMs: () => number, newId: () => string = randomUUID, ttlMs = COMMAND_TTL_MS, max = COMMAND_MAX_ENTRIES) {
    this.nowMs = nowMs;
    this.newId = newId;
    this.ttlMs = ttlMs;
    this.max = max;
  }

  /** Registers a transcript and returns its commandId. Evicts expired entries, then the oldest beyond `max`. */
  issue(sessionKey: string, role: VoiceRole, transcript: string): string {
    this.sweep();
    const id = this.newId();
    this.entries.set(id, { sessionKey, role, transcript, createdAt: this.nowMs() });
    // Map keeps insertion order, so the first key is always the oldest entry.
    while (this.entries.size > this.max) this.entries.delete(this.entries.keys().next().value!);
    return id;
  }

  /**
   * The entry for commandId if it was issued to this session and role and has not expired; otherwise null.
   * Not single-use: one utterance ("brake pad accept, chain accept") may drive several actions, each with its own
   * engine command_id (the idempotency key); the TTL bounds how long the utterance can be cited.
   */
  lookup(commandId: unknown, sessionKey: string, role: VoiceRole): CommandEntry | null {
    if (typeof commandId !== 'string' || commandId.length === 0 || commandId.length > 64) return null;
    const e = this.entries.get(commandId);
    if (!e) return null;
    if (this.nowMs() - e.createdAt > this.ttlMs) {
      this.entries.delete(commandId);
      return null;
    }
    return e.sessionKey === sessionKey && e.role === role ? e : null;
  }

  get size(): number {
    return this.entries.size;
  }

  private sweep(): void {
    const now = this.nowMs();
    for (const [id, e] of this.entries) {
      if (now - e.createdAt <= this.ttlMs) break; // insertion order = age order
      this.entries.delete(id);
    }
  }
}
