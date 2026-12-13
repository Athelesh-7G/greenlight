// "This job in numbers" (taps-and-stats, Task D): read-only figures computed from a case's ledger lines. Pure (no
// I/O, no clock): it folds the events with the real engine exactly as the receipt does, and counts what the ledger
// already records. Nothing here is estimated; a figure that cannot be read from the ledger is null.
import { apply } from '../engine/apply.ts';
import { EventSchema, type EngineEvent } from '../engine/events.ts';
import { initialState } from '../engine/state.ts';

export interface CaseStats {
  /** First finding accepted (an ITEM_PROPOSED from the transcript) to the customer's first confirm, in ms. */
  readonly accept_to_confirm_ms: number | null;
  /** Events by the people (mechanic, customer), by the ledger's own `source` field. */
  readonly sources: { readonly stt: number; readonly tap: number; readonly typed: number; readonly rules: number };
  readonly questions_asked: number;
  readonly questions_answered: number;
  /** Approvals voided by a later edit or removal (GL-3), and how many of those items were confirmed again. */
  readonly approvals_voided: number;
  readonly reconfirmed: number;
  readonly confirms: number;
  readonly garage_name: string | null;
}

const HUMAN = new Set(['mechanic', 'customer']);

export function caseStats(lines: readonly { readonly event: unknown }[]): CaseStats {
  let state = initialState();
  const sources = { stt: 0, tap: 0, typed: 0, rules: 0 };
  let firstAccept: string | null = null;
  let firstConfirm: string | null = null;
  let asked = 0;
  const answered = new Set<string>();
  let unlinkedAnswers = 0;
  let voided = 0;
  let reconfirmed = 0;
  let confirms = 0;
  const waiting = new Set<string>(); // items whose approval was voided and not yet confirmed again
  for (const l of lines) {
    const parsed = EventSchema.safeParse(l.event);
    if (!parsed.success) continue; // e.g. a recovery line from an older build: counted as nothing
    const event: EngineEvent = parsed.data;
    if (state.seen_event_ids[event.event_id]) continue; // an idempotent duplicate changes nothing
    const prev = state;
    state = apply(state, event);
    if (HUMAN.has(event.actor) && (event.source === 'stt' || event.source === 'tap' || event.source === 'typed' || event.source === 'rules')) sources[event.source] += 1;
    switch (event.type) {
      case 'ITEM_PROPOSED':
        if (firstAccept === null && event.payload.item.item_origin === 'transcript') firstAccept = event.at;
        break;
      case 'CUSTOMER_CONFIRM':
        confirms += 1;
        if (firstConfirm === null) firstConfirm = event.at;
        for (const it of event.payload.items) {
          if (waiting.delete(it.item_id)) reconfirmed += 1;
        }
        break;
      case 'ITEM_EDITED':
      case 'ITEM_REMOVED': {
        const id = event.payload.item_id;
        if (prev.items[id]?.state === 'APPROVED' && state.items[id]?.state !== 'APPROVED') {
          voided += 1;
          if (event.type === 'ITEM_EDITED') waiting.add(id);
        }
        break;
      }
      case 'QUESTION_ASKED':
        asked += 1;
        break;
      case 'ANSWER_SENT':
        if (event.payload.question_id) answered.add(event.payload.question_id);
        else unlinkedAnswers += 1;
        break;
      default:
        break;
    }
  }
  const ms = firstAccept && firstConfirm ? Date.parse(firstConfirm) - Date.parse(firstAccept) : null;
  return {
    accept_to_confirm_ms: ms !== null && Number.isFinite(ms) && ms >= 0 ? ms : null,
    sources,
    questions_asked: asked,
    questions_answered: Math.min(asked, answered.size + unlinkedAnswers),
    approvals_voided: voided,
    reconfirmed,
    confirms,
    garage_name: state.garage_name,
  };
}

/** mm:ss (minutes may exceed 59). */
export function mmss(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}
