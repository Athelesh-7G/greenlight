// apply(state, event) -> state: the pure, deterministic fold. It re-checks every invariant at runtime and throws
// EngineInvariantError instead of producing a state that would violate one (fail safe). A ledger whose replay
// throws is treated as broken by the ledger layer.
import { EventSchema, type CustomerConfirmEvent, type EngineEvent, type ItemChanges } from './events.ts';
import { lineTotal, sumPaise } from './money.ts';
import { phraseInTranscript } from './phrase.ts';
import {
  initialState,
  isSelectable,
  type Approval,
  type ApprovedItem,
  type CaseState,
  type Item,
  type Selection,
  type SnapshotItem,
  type UnapprovedItem,
  type VoidedApproval,
} from './state.ts';

export class EngineInvariantError extends Error {
  readonly event_id: string | null;
  constructor(message: string, eventId: string | null) {
    super(message);
    this.name = 'EngineInvariantError';
    this.event_id = eventId;
  }
}

function fail(event: { event_id?: unknown }, message: string): never {
  throw new EngineInvariantError(message, typeof event.event_id === 'string' ? event.event_id : null);
}

function snapshotTotal(items: readonly SnapshotItem[]): number {
  return sumPaise(items.map((i) => lineTotal(i.qty, i.unit_price_paise)));
}

function snapshotMatches(item: Item | undefined, snap: SnapshotItem): boolean {
  return (
    item !== undefined &&
    item.version === snap.version &&
    item.key === snap.key &&
    item.qty === snap.qty &&
    item.unit_price_paise === snap.unit_price_paise
  );
}

function sameSnapshot(a: readonly SnapshotItem[], b: readonly SnapshotItem[]): boolean {
  return (
    a.length === b.length &&
    a.every((x, i) => {
      const y = b[i];
      return y !== undefined && x.item_id === y.item_id && x.version === y.version && x.key === y.key && x.qty === y.qty && x.unit_price_paise === y.unit_price_paise;
    })
  );
}

/** Makes the ACTIVE selection STALE (and drops the draft) if it references any of the given items. */
function staleIfMember(state: CaseState, itemIds: readonly string[], reason: string): CaseState {
  let next = state;
  const activeId = state.active_selection_id;
  if (activeId) {
    const sel = state.selections[activeId];
    if (sel && sel.status === 'ACTIVE') {
      const member = sel.items.some((i) => itemIds.includes(i.item_id)) || sel.deferred_item_ids.some((id) => itemIds.includes(id));
      if (member) {
        next = {
          ...next,
          selections: { ...next.selections, [activeId]: { ...sel, status: 'STALE', stale_reason: reason } },
          active_selection_id: null,
        };
      }
    }
  }
  if (next.draft && (next.draft.item_ids.some((id) => itemIds.includes(id)) || next.draft.deferred_item_ids.some((id) => itemIds.includes(id)))) {
    next = { ...next, draft: null };
  }
  return next;
}

/** Voids an approval (GL-3): the item leaves APPROVED and the approval is kept in history for the timeline. */
function voided(item: ApprovedItem, eventId: string, reason: VoidedApproval['reason']): VoidedApproval {
  return {
    item_id: item.item_id,
    version: item.approval.version,
    selection_id: item.approval.selection_id,
    confirm_event_id: item.approval.confirm_event_id,
    voided_by_event_id: eventId,
    reason,
  };
}

const turnIdField = (id: string | undefined): { urgency_turn_id?: string } => (id === undefined ? {} : { urgency_turn_id: id });

function editedItem(item: Item, changes: ItemChanges, toVersion: number): UnapprovedItem {
  const fields = {
    item_id: item.item_id,
    version: toVersion,
    key: changes.key ?? item.key,
    label: changes.label ?? item.label,
    qty: changes.qty ?? item.qty,
    unit_price_paise: changes.unit_price_paise ?? item.unit_price_paise,
    price_source: changes.price_source ?? item.price_source,
    urgency: changes.urgency ?? item.urgency,
    urgency_source: changes.urgency_source === undefined ? item.urgency_source : changes.urgency_source,
    urgency_source_phrase: changes.urgency_source_phrase === undefined ? item.urgency_source_phrase : changes.urgency_source_phrase,
    // DEC-300: the key exists only while the urgency comes from a spoken command (older states never carry it).
    ...turnIdField(changes.urgency_turn_id === undefined ? item.urgency_turn_id : (changes.urgency_turn_id ?? undefined)),
    item_origin: item.item_origin,
    source_phrase: changes.source_phrase ?? item.source_phrase,
    corrected_transcript: changes.corrected_transcript ?? item.corrected_transcript,
    original_transcript: item.original_transcript,
  };
  // An edited APPROVED item needs re-authorisation; every other state is kept.
  const nextState = item.state === 'APPROVED' ? 'REAUTH_REQUIRED' : item.state;
  return { ...fields, state: nextState, approval: null };
}

function checkItemSources(event: EngineEvent, item: Omit<Item, 'state' | 'approval' | 'version'>, state: CaseState): void {
  if (item.item_origin === 'transcript') {
    if (!item.source_phrase || !item.corrected_transcript || !phraseInTranscript(item.source_phrase, item.corrected_transcript)) {
      fail(event, 'GL-17: source_phrase is not in the corrected transcript');
    }
  }
  if (item.urgency === 'unspecified') {
    if (item.urgency_source !== null || item.urgency_source_phrase !== null) fail(event, 'GL-10: unspecified urgency carries a source');
  } else if (item.urgency_source === 'transcript') {
    if (!item.urgency_source_phrase || !item.corrected_transcript || !phraseInTranscript(item.urgency_source_phrase, item.corrected_transcript)) {
      fail(event, 'GL-10: urgency phrase is not in the corrected transcript');
    }
  } else if (item.urgency_source === 'mechanic_command') {
    // DEC-300: the phrase must be in the mechanic's own words of the referenced MECHANIC_TURN of this case.
    const turn = item.urgency_turn_id === undefined ? undefined : state.turns[item.urgency_turn_id];
    if (!turn || !item.urgency_source_phrase || !phraseInTranscript(item.urgency_source_phrase, turn.corrected_transcript)) {
      fail(event, 'GL-10: urgency phrase is not in the spoken command');
    }
  } else if (item.urgency_source !== 'mechanic_tap') {
    fail(event, 'GL-10: urgency without a source');
  }
  if (item.urgency_source !== 'mechanic_command' && item.urgency_turn_id !== undefined) fail(event, 'GL-10: a command turn without a command urgency');
}

function confirm(state: CaseState, event: CustomerConfirmEvent): CaseState {
  const { selection_id, items: snapItems, deferred_item_ids, total_paise } = event.payload;
  const sel = state.selections[selection_id];
  if (!sel) fail(event, 'GL-1: confirm for an unknown selection');
  if (sel.status !== 'ACTIVE' || state.active_selection_id !== selection_id) fail(event, 'GL-4: confirm for a selection that is not ACTIVE');
  if (!sameSnapshot(sel.items, snapItems) || sel.total_paise !== total_paise || snapshotTotal(snapItems) !== total_paise) {
    fail(event, 'GL-1: confirm payload differs from the selection snapshot');
  }
  if (sel.deferred_item_ids.length !== deferred_item_ids.length || sel.deferred_item_ids.some((id, i) => deferred_item_ids[i] !== id)) {
    fail(event, 'GL-1: confirm deferrals differ from the snapshot');
  }
  const items: Record<string, Item> = { ...state.items };
  for (const snap of snapItems) {
    const current = state.items[snap.item_id];
    if (!snapshotMatches(current, snap) || !current || !isSelectable(current)) {
      fail(event, `GL-1: item ${snap.item_id} no longer matches the snapshot`);
    }
    const approval = {
      selection_id,
      confirm_event_id: event.event_id,
      version: snap.version,
      unit_price_paise: snap.unit_price_paise,
      qty: snap.qty,
      at: event.at,
    } as Approval; // the only place an Approval is minted (see state.ts)
    items[snap.item_id] = { ...current, state: 'APPROVED', approval };
  }
  for (const id of deferred_item_ids) {
    const current = state.items[id];
    if (!current || !isSelectable(current)) fail(event, `deferred item ${id} is not selectable`);
    items[id] = { ...current, state: 'DEFERRED', approval: null };
  }
  const confirmed: Selection = { ...sel, status: 'CONFIRMED', confirm_event_id: event.event_id };
  return { ...state, items, selections: { ...state.selections, [selection_id]: confirmed }, active_selection_id: null, draft: null };
}

function applyParsed(state: CaseState, event: EngineEvent): CaseState {
  if (event.type === 'CASE_OPENED') {
    if (state.case_id !== null) fail(event, 'case already opened');
    return { ...state, case_id: event.case_id, garage_name: event.payload.garage_name, vehicle_label: event.payload.vehicle_label, customer_language: event.payload.customer_language, customer_name: event.payload.customer_name ?? null, customer_name_ta: event.payload.customer_name_ta ?? null, opened_at: event.at };
  }
  if (state.case_id === null) fail(event, 'first event must be CASE_OPENED');
  if (event.case_id !== state.case_id) fail(event, 'GL-16: event belongs to another case');

  switch (event.type) {
    case 'ITEM_PROPOSED': {
      const p = event.payload.item;
      if (state.items[p.item_id]) fail(event, 'item id already exists');
      checkItemSources(event, p, state);
      const item: UnapprovedItem = { ...p, version: 1, state: 'PROPOSED', approval: null };
      return { ...state, items: { ...state.items, [p.item_id]: item }, item_order: [...state.item_order, p.item_id] };
    }
    case 'ITEM_EDITED': {
      const { item_id, from_version, to_version, changes } = event.payload;
      const item = state.items[item_id];
      if (!item || item.state === 'REMOVED') fail(event, 'edit of an unknown or removed item');
      if (item.version !== from_version || to_version !== from_version + 1) fail(event, 'edit version mismatch');
      const next = editedItem(item, changes, to_version);
      checkItemSources(event, next, state);
      let s: CaseState = { ...state, items: { ...state.items, [item_id]: next } };
      if (item.state === 'APPROVED') s = { ...s, voided_approvals: [...s.voided_approvals, voided(item, event.event_id, 'edited')] };
      return staleIfMember(s, [item_id], `item ${item_id} edited`);
    }
    case 'ITEM_REMOVED': {
      const { item_id, from_version, to_version } = event.payload;
      const item = state.items[item_id];
      if (!item || item.state === 'REMOVED') fail(event, 'removal of an unknown or removed item');
      if (item.version !== from_version || to_version !== from_version + 1) fail(event, 'removal version mismatch');
      const removedItem: UnapprovedItem = { ...item, version: to_version, state: 'REMOVED', approval: null };
      let s: CaseState = { ...state, items: { ...state.items, [item_id]: removedItem } };
      if (item.state === 'APPROVED') s = { ...s, voided_approvals: [...s.voided_approvals, voided(item, event.event_id, 'removed')] };
      return staleIfMember(s, [item_id], `item ${item_id} removed`);
    }
    case 'ITEMS_SENT': {
      const items: Record<string, Item> = { ...state.items };
      for (const id of event.payload.item_ids) {
        const item = state.items[id];
        if (!item || item.state !== 'PROPOSED') fail(event, `item ${id} is not PROPOSED`);
        items[id] = { ...item, state: 'SENT', approval: null };
      }
      return { ...state, items };
    }
    case 'BUDGET_SET':
      return { ...state, budget_paise: event.payload.budget_paise };
    case 'SELECTION_PROPOSED': {
      const p = event.payload;
      if (p.origin === 'spoken_hint') {
        for (const id of [...p.item_ids, ...p.deferred_item_ids]) {
          const item = state.items[id];
          if (!item || !isSelectable(item)) fail(event, `draft item ${id} is not selectable`);
        }
        const total = sumPaise(p.item_ids.map((id) => lineTotal(state.items[id]!.qty, state.items[id]!.unit_price_paise)));
        if (total !== p.total_paise) fail(event, 'draft total mismatch');
        return { ...state, draft: { draft_id: p.draft_id, item_ids: p.item_ids, deferred_item_ids: p.deferred_item_ids, total_paise: p.total_paise, hint_event_id: p.hint_event_id } };
      }
      if (state.selections[p.selection_id]) fail(event, 'selection id already exists');
      const ids = [...p.items.map((i) => i.item_id), ...p.deferred_item_ids];
      if (new Set(ids).size !== ids.length) fail(event, 'selection lists an item twice');
      for (const snap of p.items) {
        const item = state.items[snap.item_id];
        if (!snapshotMatches(item, snap) || !item || !isSelectable(item)) fail(event, `snapshot item ${snap.item_id} does not match`);
      }
      for (const id of p.deferred_item_ids) {
        const item = state.items[id];
        if (!item || !isSelectable(item)) fail(event, `deferred item ${id} is not selectable`);
      }
      if (snapshotTotal(p.items) !== p.total_paise) fail(event, 'snapshot total mismatch');
      const overBudget = state.budget_paise !== null && p.total_paise > state.budget_paise;
      if (p.over_budget !== overBudget || p.budget_paise !== state.budget_paise) fail(event, 'over_budget flag mismatch');
      let selections = { ...state.selections };
      if (state.active_selection_id) {
        const prev = selections[state.active_selection_id];
        if (prev && prev.status === 'ACTIVE') selections = { ...selections, [prev.selection_id]: { ...prev, status: 'STALE', stale_reason: `replaced by ${p.selection_id}` } };
      }
      const sel: Selection = {
        selection_id: p.selection_id,
        items: p.items,
        deferred_item_ids: p.deferred_item_ids,
        total_paise: p.total_paise,
        over_budget: p.over_budget,
        budget_paise: p.budget_paise,
        status: 'ACTIVE',
        created_event_id: event.event_id,
        stale_reason: null,
        confirm_event_id: null,
        basis: p.basis ?? 'taps',
      };
      return { ...state, selections: { ...selections, [p.selection_id]: sel }, selection_order: [...state.selection_order, p.selection_id], active_selection_id: p.selection_id, draft: null };
    }
    case 'CUSTOMER_CONFIRM':
      return confirm(state, event);
    case 'CUSTOMER_DECLINE': {
      const items: Record<string, Item> = { ...state.items };
      for (const id of event.payload.item_ids) {
        const item = state.items[id];
        if (!item || !isSelectable(item)) fail(event, `item ${id} cannot be declined`);
        items[id] = { ...item, state: 'DECLINED', approval: null };
      }
      return staleIfMember({ ...state, items }, event.payload.item_ids, 'item declined');
    }
    case 'SPOKEN_HINT':
      // Evidence only: no item, selection or confirm state changes (GL-2).
      return {
        ...state,
        evidence: { ...state.evidence, hints: [...state.evidence.hints, { event_id: event.event_id, at: event.at, language: event.payload.language, transcript: event.payload.transcript, hint: event.payload.hint, provider: event.provider }] },
      };
    case 'PROVIDER_FAULT':
      return {
        ...state,
        evidence: { ...state.evidence, faults: [...state.evidence.faults, { event_id: event.event_id, at: event.at, provider: event.provider, stage: event.payload.stage, status: event.payload.status, message: event.payload.message }] },
      };
    case 'QUESTION_ASKED':
      return {
        ...state,
        evidence: { ...state.evidence, qa: [...state.evidence.qa, { event_id: event.event_id, at: event.at, kind: 'question', language: event.payload.language, text: event.payload.text, translated_text: event.payload.translated_text ?? null, target_language: event.payload.target_language ?? null, translation_label: event.payload.translated_text ? 'machine_translated' : null, original_transcript: event.payload.original_transcript ?? null, translation_status: event.payload.translation_status ?? null, question_id: null }] },
      };
    case 'ANSWER_SENT':
      return {
        ...state,
        evidence: {
          ...state.evidence,
          qa: [
            ...state.evidence.qa,
            { event_id: event.event_id, at: event.at, kind: 'answer', language: event.payload.language, text: event.payload.corrected_text, translated_text: event.payload.translated_text, target_language: event.payload.target_language, translation_label: event.payload.translation_label, original_transcript: event.payload.original_transcript ?? null, translation_status: 'ok', question_id: event.payload.question_id ?? null },
          ],
        },
      };
    case 'MECHANIC_TURN': {
      const p = event.payload;
      if (state.turns[p.turn_id]) fail(event, 'turn id already exists');
      const turn = { turn_id: p.turn_id, event_id: event.event_id, at: event.at, input: event.source, original_transcript: p.original_transcript, corrected_transcript: p.corrected_transcript, translation_source_text: p.translation_source_text };
      return { ...state, turns: { ...state.turns, [p.turn_id]: turn }, turn_order: [...state.turn_order, p.turn_id] };
    }
    case 'FINDING_DISMISSED':
      if (!state.turns[event.payload.turn_id]) fail(event, 'dismissal for an unknown turn');
      return { ...state, dismissed_findings: { ...state.dismissed_findings, [event.payload.finding_id]: event.event_id } };
    case 'REASON_TRANSLATED': {
      const p = event.payload;
      const item = state.items[p.item_id];
      if (!item) fail(event, 'reason for an unknown item');
      // Evidence and display only: an item's state, price or approval never changes here.
      return { ...state, reasons: { ...state.reasons, [p.item_id]: { item_id: p.item_id, item_version: p.item_version, source_text: p.source_text, translated_text: p.translated_text, target_language: p.target_language, status: p.status, detail: p.detail } } };
    }
    case 'LINK_ISSUED': {
      const current = state.customer_link?.status === 'active' ? state.customer_link.link_id : null;
      if (event.payload.replaces !== current) fail(event, 'link replacement does not match the current link');
      return { ...state, customer_link: { link_id: event.payload.link_id, status: 'active', at: event.at } };
    }
    case 'LINK_REVOKED':
      if (state.customer_link?.status !== 'active' || state.customer_link.link_id !== event.payload.link_id) fail(event, 'no such active link');
      return { ...state, customer_link: { link_id: event.payload.link_id, status: 'revoked', at: event.at } };
    case 'RECOVERY_NOTE':
      return {
        ...state,
        evidence: { ...state.evidence, recovery: [...state.evidence.recovery, { event_id: event.event_id, at: event.at, kind: event.payload.kind, detail: event.payload.detail }] },
      };
  }
}

export function apply(state: CaseState, input: EngineEvent): CaseState {
  const parsed = EventSchema.safeParse(input);
  if (!parsed.success) fail(input, `invalid event: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
  const event = parsed.data;
  if (state.seen_event_ids[event.event_id]) return state; // GL-14: re-delivery changes nothing
  const next = applyParsed(state, event);
  const commandEvents = event.command_id ? [...(next.commands[event.command_id] ?? []), event.event_id] : null;
  return {
    ...next,
    seen_event_ids: { ...next.seen_event_ids, [event.event_id]: true },
    commands: commandEvents && event.command_id ? { ...next.commands, [event.command_id]: commandEvents } : next.commands,
    event_count: next.event_count + 1,
  };
}

export function replay(events: readonly EngineEvent[]): CaseState {
  return events.reduce(apply, initialState());
}
