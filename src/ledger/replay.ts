// Boot-time load of one case: parse, verify the chain, fold. Never silently repairs.
import { apply, EngineInvariantError } from '../engine/apply.ts';
import type { EngineEvent } from '../engine/events.ts';
import { initialState, type CaseState } from '../engine/state.ts';
import { parseLedgerText, verifyChain, type LedgerLine } from './chain.ts';

export type Integrity = 'OK' | 'BROKEN';

export interface LoadedCase {
  readonly integrity: Integrity;
  readonly reason: string | null;
  readonly lines: readonly LedgerLine[];
  readonly events: readonly EngineEvent[];
  readonly state: CaseState;
  readonly partial: string | null;
  readonly valid_bytes: number;
}

function foldPrefix(events: readonly EngineEvent[]): { state: CaseState; error: string | null } {
  let state = initialState();
  for (const e of events) {
    try {
      state = apply(state, e);
    } catch (err) {
      const msg = err instanceof EngineInvariantError ? err.message : String(err);
      return { state, error: `replay refused event ${String((e as { event_id?: unknown }).event_id)}: ${msg}` };
    }
  }
  return { state, error: null };
}

export function loadCase(text: string): LoadedCase {
  const parsed = parseLedgerText(text);
  const events = parsed.lines.map((l) => l.event);
  if (parsed.corruption) {
    const { state } = foldPrefix(events);
    return { integrity: 'BROKEN', reason: `line ${parsed.corruption.line_no} is corrupt (${parsed.corruption.reason})`, lines: parsed.lines, events, state, partial: null, valid_bytes: parsed.valid_bytes };
  }
  const chain = verifyChain(parsed.lines);
  if (!chain.ok) {
    const { state } = foldPrefix(events.slice(0, Math.max(0, chain.seq - 1)));
    return { integrity: 'BROKEN', reason: chain.reason, lines: parsed.lines, events, state, partial: null, valid_bytes: parsed.valid_bytes };
  }
  const folded = foldPrefix(events);
  if (folded.error) {
    return { integrity: 'BROKEN', reason: folded.error, lines: parsed.lines, events, state: folded.state, partial: null, valid_bytes: parsed.valid_bytes };
  }
  return { integrity: 'OK', reason: null, lines: parsed.lines, events, state: folded.state, partial: parsed.partial, valid_bytes: parsed.valid_bytes };
}
