// decide(state, command, deps) -> events or a typed rejection. Pure: it never mutates state, and time and ids
// come only from the injected deps. Command ids double as event ids, so a repeated command_id adds nothing.
import { CommandSchema, type Command } from './commands.ts';
import type { EngineEvent } from './events.ts';
import { assertPaise, assertQty, lineTotal, MoneyError, QuantityError, sumPaise } from './money.ts';
import { phraseInTranscript } from './phrase.ts';
import { rateItem, type RateCard } from './rate-card.ts';
import { isSelectable, type CaseState, type Item, type SnapshotItem } from './state.ts';

export interface EngineDeps {
  readonly now: () => string;
  readonly newId: () => string;
  readonly rateCard: RateCard;
}

export type RejectionCode =
  | 'INVALID_COMMAND'
  | 'CASE_NOT_OPEN'
  | 'CASE_ALREADY_OPEN'
  | 'WRONG_CASE'
  | 'UNKNOWN_ITEM'
  | 'UNKNOWN_KEY'
  | 'INVALID_MONEY'
  | 'INVALID_QTY'
  | 'PRICE_FROM_MODEL'
  | 'SOURCE_PHRASE_REQUIRED'
  | 'SOURCE_PHRASE_NOT_IN_TRANSCRIPT'
  | 'URGENCY_PHRASE_REQUIRED'
  | 'URGENCY_PHRASE_NOT_IN_TRANSCRIPT'
  | 'ITEM_STATE_INVALID'
  | 'NO_CHANGE'
  | 'NOTHING_TO_SEND'
  | 'EMPTY_SELECTION'
  | 'DUPLICATE_ITEM'
  | 'STALE_VIEW'
  | 'SELECTION_NOT_ACTIVE'
  | 'VERSION_MISMATCH'
  | 'LANGUAGE_UNDETECTED'
  | 'LANGUAGE_UNSUPPORTED'
  | 'NO_ACTIVE_LINK';

export type DecideResult =
  | { readonly ok: true; readonly duplicate: false; readonly events: readonly EngineEvent[] }
  | { readonly ok: true; readonly duplicate: true; readonly events: readonly []; readonly event_ids: readonly string[] }
  | { readonly ok: false; readonly code: RejectionCode; readonly message: string };

class Rejection extends Error {
  readonly code: RejectionCode;
  constructor(code: RejectionCode, message: string) {
    super(message);
    this.code = code;
  }
}

const reject = (code: RejectionCode, message: string): never => {
  throw new Rejection(code, message);
};

const SUPPORTED_LANGS = ['hi', 'ta', 'en', 'te'] as const;
type SupportedLang = (typeof SUPPORTED_LANGS)[number];

function language(value: string | null): SupportedLang {
  if (value === null || value.trim() === '') return reject('LANGUAGE_UNDETECTED', 'no language detected; ask the speaker to repeat or choose a language (GL-12)');
  const v = value.trim().toLowerCase().replace(/-in$/, '');
  const found = SUPPORTED_LANGS.find((l) => l === v);
  return found ?? reject('LANGUAGE_UNSUPPORTED', `language ${value} is not supported (GL-12)`);
}

function money(value: number, field: string): number {
  try {
    return assertPaise(value, field);
  } catch (e) {
    if (e instanceof MoneyError) return reject('INVALID_MONEY', e.message);
    throw e;
  }
}

function qty(value: number): number {
  try {
    return assertQty(value);
  } catch (e) {
    if (e instanceof QuantityError) return reject('INVALID_QTY', e.message);
    throw e;
  }
}

function itemOf(state: CaseState, id: string): Item {
  return state.items[id] ?? reject('UNKNOWN_ITEM', `no item ${id}`);
}

const HAND_SOURCES = ['tap', 'typed'] as const;
const isHand = (s: string): boolean => (HAND_SOURCES as readonly string[]).includes(s);

/** Builds events for one command; ids are command_id, then command_id.2, command_id.3 ... */
function eventsFor(command: Command, state: CaseState, deps: EngineDeps): EngineEvent[] {
  const at = deps.now();
  const caseId = state.case_id ?? (command.type === 'open_case' ? command.case_id : '');
  let n = 0;
  const env = (provider: string | null = null) => {
    n += 1;
    return { event_id: n === 1 ? command.command_id : `${command.command_id}.${n}`, command_id: command.command_id, case_id: caseId, at, provider };
  };

  switch (command.type) {
    case 'open_case':
      return [
        {
          ...env(),
          type: 'CASE_OPENED',
          actor: 'mechanic',
          source: command.source,
          payload: {
            garage_name: command.garage_name ?? null,
            vehicle_label: command.vehicle_label ?? null,
            customer_language: command.customer_language ?? 'hi',
            ...(command.customer_name ? { customer_name: command.customer_name } : {}),
            ...(command.customer_name_ta ? { customer_name_ta: command.customer_name_ta } : {}),
          },
        },
      ];

    case 'issue_link': {
      const current = state.customer_link?.status === 'active' ? state.customer_link.link_id : null;
      return [{ ...env(), type: 'LINK_ISSUED', actor: 'mechanic', source: 'tap', payload: { link_id: command.link_id, replaces: current } }];
    }

    case 'revoke_link': {
      if (state.customer_link?.status !== 'active') reject('NO_ACTIVE_LINK', 'there is no active customer link');
      return [{ ...env(), type: 'LINK_REVOKED', actor: 'mechanic', source: 'tap', payload: { link_id: state.customer_link!.link_id } }];
    }

    case 'propose_item': {
      const card = rateItem(deps.rateCard, command.key) ?? reject('UNKNOWN_KEY', `"${command.key}" is not on the rate card; no price is invented (GL-6)`);
      const q = qty(command.qty);
      let price = card.unit_price_paise;
      let priceSource: 'rate_card' | 'mechanic_override' = 'rate_card';
      if (command.unit_price_paise !== undefined) {
        if (!isHand(command.source)) reject('PRICE_FROM_MODEL', 'a price may come only from the rate card or the mechanic typing it (GL-6)');
        price = money(command.unit_price_paise, 'unit_price_paise');
        priceSource = 'mechanic_override';
      }
      lineTotal(q, price);
      const transcript = command.corrected_transcript ?? null;
      let sourcePhrase: string | null = null;
      if (command.item_origin === 'transcript') {
        if (!command.source_phrase?.trim()) reject('SOURCE_PHRASE_REQUIRED', 'an item from the transcript needs its source_phrase (GL-17)');
        if (!transcript || !phraseInTranscript(command.source_phrase ?? '', transcript)) {
          reject('SOURCE_PHRASE_NOT_IN_TRANSCRIPT', 'source_phrase does not occur in the corrected transcript; send it to mechanic review (GL-17)');
        }
        sourcePhrase = command.source_phrase!.trim();
      } else if (command.source_phrase?.trim()) {
        sourcePhrase = command.source_phrase.trim();
      }
      const urg = urgencyFields(command.urgency, command.urgency_source_phrase, transcript, command.source, command.urgency_turn_id !== undefined ? { turnId: command.urgency_turn_id, state } : undefined);
      return [
        {
          ...env(command.provider ?? null),
          type: 'ITEM_PROPOSED',
          actor: 'mechanic',
          source: command.source,
          payload: {
            item: {
              item_id: deps.newId(),
              key: card.key,
              label: card.labels.en,
              qty: q,
              unit_price_paise: price,
              price_source: priceSource,
              ...urg,
              item_origin: command.item_origin,
              source_phrase: sourcePhrase,
              corrected_transcript: transcript,
              original_transcript: command.original_transcript ?? null,
              ...(command.turn_id ? { turn_id: command.turn_id } : {}),
              ...(command.finding_id ? { finding_id: command.finding_id } : {}),
            },
          },
        },
      ];
    }

    case 'edit_item': {
      const item = itemOf(state, command.item_id);
      if (item.state === 'REMOVED') reject('ITEM_STATE_INVALID', 'item was removed');
      if (command.expected_version !== undefined && command.expected_version !== item.version) {
        reject('STALE_VIEW', `item is at version ${item.version}, the screen showed ${command.expected_version}`);
      }
      const c = command.changes;
      const changes: Record<string, unknown> = {};
      if (c.key !== undefined && c.key !== item.key) {
        const card = rateItem(deps.rateCard, c.key) ?? reject('UNKNOWN_KEY', `"${c.key}" is not on the rate card (GL-6)`);
        changes['key'] = card.key;
        changes['label'] = card.labels.en;
        if (c.unit_price_paise === undefined) {
          changes['unit_price_paise'] = card.unit_price_paise;
          changes['price_source'] = 'rate_card';
        }
      }
      if (c.unit_price_paise !== undefined) {
        if (!isHand(command.source)) reject('PRICE_FROM_MODEL', 'a price may come only from the rate card or the mechanic typing it (GL-6)');
        const p = money(c.unit_price_paise, 'unit_price_paise');
        if (p !== item.unit_price_paise || item.price_source !== 'mechanic_override') {
          changes['unit_price_paise'] = p;
          changes['price_source'] = 'mechanic_override';
        }
      }
      if (c.qty !== undefined) {
        const q = qty(c.qty);
        if (q !== item.qty) changes['qty'] = q;
      }
      const transcript = command.corrected_transcript ?? item.corrected_transcript;
      if (c.source_phrase !== undefined) {
        const phrase = c.source_phrase.trim();
        if (item.item_origin === 'transcript' && (!transcript || !phraseInTranscript(phrase, transcript))) {
          reject('SOURCE_PHRASE_NOT_IN_TRANSCRIPT', 'source_phrase does not occur in the corrected transcript (GL-17)');
        }
        if (!phrase) reject('SOURCE_PHRASE_REQUIRED', 'source_phrase must not be empty');
        if (phrase !== item.source_phrase) changes['source_phrase'] = phrase;
        if (command.corrected_transcript !== undefined && command.corrected_transcript !== item.corrected_transcript) changes['corrected_transcript'] = command.corrected_transcript;
      }
      if (c.urgency !== undefined) {
        const urg = urgencyFields(c.urgency, c.urgency_source_phrase, transcript, command.source, c.urgency_turn_id !== undefined ? { turnId: c.urgency_turn_id, state } : undefined);
        const turnChanged = (urg.urgency_turn_id ?? null) !== (item.urgency_turn_id ?? null);
        if (urg.urgency !== item.urgency || urg.urgency_source !== item.urgency_source || urg.urgency_source_phrase !== item.urgency_source_phrase || turnChanged) {
          Object.assign(changes, urg);
          // DEC-300: only an item that already carries a command turn can need it cleared, so older ledgers never see this key.
          if (turnChanged && urg.urgency_turn_id === undefined) changes['urgency_turn_id'] = null;
        }
      }
      if (Object.keys(changes).length === 0) reject('NO_CHANGE', 'the edit changes nothing');
      const finalQty = (changes['qty'] as number | undefined) ?? item.qty;
      const finalPrice = (changes['unit_price_paise'] as number | undefined) ?? item.unit_price_paise;
      lineTotal(finalQty, finalPrice);
      return [
        {
          ...env(command.provider ?? null),
          type: 'ITEM_EDITED',
          actor: 'mechanic',
          source: command.source,
          payload: { item_id: item.item_id, from_version: item.version, to_version: item.version + 1, changes },
        } as EngineEvent,
      ];
    }

    case 'remove_item': {
      const item = itemOf(state, command.item_id);
      if (item.state === 'REMOVED') reject('ITEM_STATE_INVALID', 'item already removed');
      if (command.expected_version !== undefined && command.expected_version !== item.version) reject('STALE_VIEW', 'item changed since the screen was drawn');
      return [{ ...env(), type: 'ITEM_REMOVED', actor: 'mechanic', source: command.source, payload: { item_id: item.item_id, from_version: item.version, to_version: item.version + 1 } }];
    }

    case 'send_items': {
      const ids = command.item_ids ?? state.item_order.filter((id) => state.items[id]?.state === 'PROPOSED');
      if (ids.length === 0) reject('NOTHING_TO_SEND', 'no proposed items to send');
      if (new Set(ids).size !== ids.length) reject('DUPLICATE_ITEM', 'an item is listed twice');
      for (const id of ids) if (itemOf(state, id).state !== 'PROPOSED') reject('ITEM_STATE_INVALID', `item ${id} is not PROPOSED`);
      return [{ ...env(), type: 'ITEMS_SENT', actor: 'mechanic', source: 'tap', payload: { item_ids: ids } }];
    }

    case 'set_budget':
      return [{ ...env(command.provider ?? null), type: 'BUDGET_SET', actor: command.actor, source: command.source, payload: { budget_paise: money(command.budget_paise, 'budget_paise') } }];

    case 'propose_selection': {
      const deferred = command.deferred_item_ids ?? [];
      if (command.item_ids.length === 0) reject('EMPTY_SELECTION', 'choose at least one item');
      const all = [...command.item_ids, ...deferred];
      if (new Set(all).size !== all.length) reject('DUPLICATE_ITEM', 'an item is listed twice');
      const snap: SnapshotItem[] = command.item_ids.map((id) => {
        const item = itemOf(state, id);
        if (!isSelectable(item)) reject('ITEM_STATE_INVALID', `item ${id} is ${item.state}; only SENT or REAUTH_REQUIRED items can be chosen`);
        return { item_id: item.item_id, version: item.version, key: item.key, qty: item.qty, unit_price_paise: item.unit_price_paise };
      });
      for (const id of deferred) {
        const item = itemOf(state, id);
        if (!isSelectable(item)) reject('ITEM_STATE_INVALID', `item ${id} cannot be deferred from ${item.state}`);
      }
      const total = sumPaise(snap.map((s) => lineTotal(s.qty, s.unit_price_paise)));
      return [
        {
          ...env(),
          type: 'SELECTION_PROPOSED',
          actor: 'customer',
          source: 'tap',
          payload: {
            origin: 'customer_tap',
            selection_id: deps.newId(),
            items: snap,
            deferred_item_ids: deferred,
            total_paise: total,
            over_budget: state.budget_paise !== null && total > state.budget_paise,
            budget_paise: state.budget_paise,
            ...(command.basis === 'speech' ? { basis: 'speech' as const } : {}),
          },
        },
      ];
    }

    case 'customer_confirm': {
      const activeId = state.active_selection_id;
      const sel = activeId ? state.selections[activeId] : undefined;
      if (!sel || command.expected_selection_id !== sel.selection_id) {
        reject('STALE_VIEW', 'the selection on screen is no longer the current one; please review the new details');
      }
      const s = sel!;
      if (money(command.expected_total_paise, 'expected_total_paise') !== s.total_paise) reject('STALE_VIEW', 'the total on screen differs from the current selection');
      if (s.status !== 'ACTIVE') reject('SELECTION_NOT_ACTIVE', `selection is ${s.status}`);
      for (const snapItem of s.items) {
        const item = itemOf(state, snapItem.item_id);
        if (item.version !== snapItem.version || item.qty !== snapItem.qty || item.unit_price_paise !== snapItem.unit_price_paise || item.key !== snapItem.key) {
          reject('VERSION_MISMATCH', `item ${item.item_id} changed after the selection was made`);
        }
        if (!isSelectable(item)) reject('ITEM_STATE_INVALID', `item ${item.item_id} is ${item.state}`);
      }
      return [{ ...env(), type: 'CUSTOMER_CONFIRM', actor: 'customer', source: 'tap', payload: { selection_id: s.selection_id, items: [...s.items], deferred_item_ids: [...s.deferred_item_ids], total_paise: s.total_paise } }];
    }

    case 'customer_decline': {
      if (new Set(command.item_ids).size !== command.item_ids.length) reject('DUPLICATE_ITEM', 'an item is listed twice');
      for (const id of command.item_ids) {
        const item = itemOf(state, id);
        if (!isSelectable(item)) reject('ITEM_STATE_INVALID', `item ${id} is ${item.state}`);
      }
      return [{ ...env(), type: 'CUSTOMER_DECLINE', actor: 'customer', source: 'tap', payload: { item_ids: command.item_ids } }];
    }

    case 'spoken_hint': {
      const lang = language(command.language);
      const hint: EngineEvent = { ...env(command.provider), type: 'SPOKEN_HINT', actor: 'customer', source: 'stt', payload: { language: lang, transcript: command.transcript, hint: command.hint } };
      const proposed = command.proposed_item_ids ?? [];
      if (proposed.length === 0) return [hint];
      const deferred = command.proposed_deferred_item_ids ?? [];
      const all = [...proposed, ...deferred];
      if (new Set(all).size !== all.length) reject('DUPLICATE_ITEM', 'an item is listed twice');
      for (const id of all) if (!isSelectable(itemOf(state, id))) reject('ITEM_STATE_INVALID', `item ${id} cannot be suggested`);
      const total = sumPaise(proposed.map((id) => lineTotal(state.items[id]!.qty, state.items[id]!.unit_price_paise)));
      return [
        hint,
        {
          ...env(command.provider),
          type: 'SELECTION_PROPOSED',
          actor: 'customer',
          source: 'stt',
          payload: { origin: 'spoken_hint', draft_id: deps.newId(), item_ids: proposed, deferred_item_ids: deferred, total_paise: total, hint_event_id: hint.event_id },
        },
      ];
    }

    case 'provider_fault':
      return [{ ...env(command.provider), type: 'PROVIDER_FAULT', actor: 'system', source: 'system', payload: { stage: command.stage, status: command.status, message: command.message } }];

    case 'ask_question':
      return [
        {
          ...env(command.provider ?? null),
          type: 'QUESTION_ASKED',
          actor: 'customer',
          source: command.source,
          payload: {
            language: language(command.language),
            text: command.text.trim(),
            ...(command.original_transcript !== undefined ? { original_transcript: command.original_transcript } : {}),
            ...(command.translated_text !== undefined ? { translated_text: command.translated_text } : {}),
            ...(command.target_language !== undefined ? { target_language: command.target_language } : {}),
            ...(command.translation_status !== undefined ? { translation_status: command.translation_status } : {}),
            ...(command.provenance !== undefined ? { provenance: command.provenance } : {}),
          },
        },
      ];

    case 'send_answer':
      return [
        {
          ...env(command.provider ?? null),
          type: 'ANSWER_SENT',
          actor: 'mechanic',
          source: command.source,
          payload: {
            language: language(command.language),
            corrected_text: command.corrected_text.trim(),
            translated_text: command.translated_text.trim(),
            target_language: command.target_language,
            translation_label: 'machine_translated',
            ...(command.question_id !== undefined ? { question_id: command.question_id } : {}),
            ...(command.original_transcript !== undefined ? { original_transcript: command.original_transcript } : {}),
            ...(command.meaning_check !== undefined ? { meaning_check: command.meaning_check } : {}),
            ...(command.provenance !== undefined ? { provenance: command.provenance } : {}),
          },
        },
      ];

    case 'record_turn':
      if (state.turns[command.turn_id]) reject('DUPLICATE_ITEM', 'this turn was already recorded');
      return [
        {
          ...env(command.provider ?? null),
          type: 'MECHANIC_TURN',
          actor: 'mechanic',
          source: command.source,
          payload: {
            turn_id: command.turn_id,
            language: command.language ?? 'ta',
            original_transcript: command.original_transcript ?? null,
            corrected_transcript: command.corrected_transcript.trim(),
            stt: command.stt ?? null,
            translation_source_text: command.translation_source_text ?? null,
            ...(command.provenance !== undefined ? { provenance: command.provenance } : {}),
          },
        },
      ];

    case 'dismiss_finding':
      if (!state.turns[command.turn_id]) reject('UNKNOWN_ITEM', 'no such turn');
      if (state.dismissed_findings[command.finding_id]) reject('NO_CHANGE', 'finding already dismissed');
      return [{ ...env(), type: 'FINDING_DISMISSED', actor: 'mechanic', source: command.source, payload: { turn_id: command.turn_id, finding_id: command.finding_id, text: command.text } }];

    case 'record_reason_translation': {
      const item = itemOf(state, command.item_id);
      return [
        {
          ...env(command.provider ?? null),
          type: 'REASON_TRANSLATED',
          actor: 'system',
          source: 'translation',
          payload: {
            item_id: item.item_id,
            item_version: item.version,
            source_text: command.source_text,
            sent_text: command.sent_text,
            translated_text: command.translated_text,
            target_language: command.target_language,
            status: command.status,
            detail: command.detail,
            model: command.model,
            mode: command.mode,
            latency_ms: command.latency_ms,
            ...(command.provenance !== undefined ? { provenance: command.provenance } : {}),
          },
        },
      ];
    }
  }
}

type UrgencyFields = { urgency: 'urgent' | 'can_wait' | 'unspecified'; urgency_source: 'transcript' | 'mechanic_tap' | 'mechanic_command' | null; urgency_source_phrase: string | null; urgency_turn_id?: string };

function urgencyFields(
  urgency: 'urgent' | 'can_wait' | 'unspecified',
  phrase: string | undefined,
  transcript: string | null,
  source: string,
  /** DEC-300 (additive): a spoken command recorded as its own MECHANIC_TURN. Only these lines read it; absent = unchanged behaviour. */
  command?: { readonly turnId: string | undefined; readonly state: CaseState },
): UrgencyFields {
  if (command?.turnId !== undefined) return commandUrgency(urgency, phrase, source, command.turnId, command.state);
  if (urgency === 'unspecified') return { urgency, urgency_source: null, urgency_source_phrase: null };
  const p = phrase?.trim();
  if (p) {
    if (!transcript || !phraseInTranscript(p, transcript)) reject('URGENCY_PHRASE_NOT_IN_TRANSCRIPT', 'the urgency phrase does not occur in the corrected transcript (GL-10)');
    return { urgency, urgency_source: 'transcript', urgency_source_phrase: p };
  }
  // GL-10: without a phrase, urgency is accepted only as the mechanic's own tap, never from a machine.
  if (isHand(source)) return { urgency, urgency_source: 'mechanic_tap', urgency_source_phrase: null };
  return reject('URGENCY_PHRASE_REQUIRED', 'urgency other than "unspecified" needs the mechanic\'s words from the transcript (GL-10)');
}

/**
 * DEC-300, GL-10 unchanged: urgency from a spoken command. The phrase must occur (phraseInTranscript, the GL-10 match) in the
 * corrected words of a MECHANIC_TURN of this case; state.turns holds only this case's mechanic turns, so a turn id of another
 * case, a customer question or any other event is not found. Only 'stt' carries this source.
 */
function commandUrgency(urgency: 'urgent' | 'can_wait' | 'unspecified', phrase: string | undefined, source: string, turnId: string, state: CaseState): UrgencyFields {
  if (source !== 'stt') reject('URGENCY_PHRASE_REQUIRED', 'an urgency from a spoken command needs source stt (GL-10)');
  if (urgency === 'unspecified') reject('URGENCY_PHRASE_REQUIRED', 'a spoken-command urgency must be urgent or can_wait (GL-10)');
  const p = phrase?.trim();
  if (!p) return reject('URGENCY_PHRASE_REQUIRED', 'urgency other than "unspecified" needs the mechanic\'s words from the transcript (GL-10)');
  const turn = state.turns[turnId];
  if (!turn) return reject('URGENCY_PHRASE_NOT_IN_TRANSCRIPT', 'the urgency command is not a mechanic turn of this case (GL-10)');
  if (!phraseInTranscript(p, turn.corrected_transcript)) reject('URGENCY_PHRASE_NOT_IN_TRANSCRIPT', 'the urgency phrase does not occur in the spoken command (GL-10)');
  return { urgency, urgency_source: 'mechanic_command', urgency_source_phrase: p, urgency_turn_id: turnId };
}

export function decide(state: CaseState, input: Command, deps: EngineDeps): DecideResult {
  const parsed = CommandSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, code: 'INVALID_COMMAND', message: parsed.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`).join('; ') };
  }
  const command = parsed.data;
  const original = state.commands[command.command_id];
  if (original) return { ok: true, duplicate: true, events: [], event_ids: original };
  if (command.type === 'open_case') {
    if (state.case_id !== null) return { ok: false, code: 'CASE_ALREADY_OPEN', message: 'case already opened' };
  } else {
    if (state.case_id === null) return { ok: false, code: 'CASE_NOT_OPEN', message: 'open the case first' };
    if (command.case_id !== undefined && command.case_id !== state.case_id) return { ok: false, code: 'WRONG_CASE', message: 'command is for another case (GL-16)' };
  }
  try {
    return { ok: true, duplicate: false, events: eventsFor(command, state, deps) };
  } catch (e) {
    if (e instanceof Rejection) return { ok: false, code: e.code, message: e.message };
    if (e instanceof MoneyError) return { ok: false, code: 'INVALID_MONEY', message: e.message };
    if (e instanceof QuantityError) return { ok: false, code: 'INVALID_QTY', message: e.message };
    throw e;
  }
}

/** System event appended by the ledger layer when a partial final line is set aside (PLAN 7.3). */
export function recoveryNoteEvent(caseId: string, detail: string, deps: Pick<EngineDeps, 'now' | 'newId'>): EngineEvent {
  return { event_id: `recovery-${deps.newId()}`, command_id: null, case_id: caseId, at: deps.now(), provider: null, type: 'RECOVERY_NOTE', actor: 'system', source: 'system', payload: { kind: 'partial_final_line', detail } };
}
