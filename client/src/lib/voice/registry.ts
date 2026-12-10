// The voice registry (lane A, DEC-203): every control voice may reach, and how. `do` clicks the real control
// (wrapped in runAsVoice when it is one of the seven voice-capable handlers), `navigate` clicks a control that only
// moves the screen or changes local UI state, and `prepare` NEVER clicks: it focuses the control and pulses it so a
// tap finishes. VOICE_NEVER lists the controls voice must not even prepare; a unit test checks the two lists.
import type { CommandId } from '../../../../src/understand/commands.ts';

export type VoiceSide = 'mechanic' | 'customer';
export type VoiceKind = 'do' | 'prepare' | 'navigate';

export interface VoiceAction {
  readonly id: string;
  readonly side: VoiceSide;
  readonly dataAction: string;
  readonly kind: VoiceKind;
  /** Writes the ledger (one of the seven voice-capable handlers): runs through runAsVoice after the 1.5 s Cancel window. */
  readonly ledger: boolean;
  /** Waits the 1.5 s Cancel window even though nothing is written (throws a draft away, or spends a provider call). */
  readonly wait?: boolean;
}

const a = (id: string, side: VoiceSide, dataAction: string, kind: VoiceKind, ledger = false, wait = false): VoiceAction => ({ id, side, dataAction, kind, ledger, ...(wait ? { wait } : {}) });

export const VOICE_ACTIONS: readonly VoiceAction[] = [
  // mechanic: the five voice-capable handlers (source 'stt')
  a('use_transcript', 'mechanic', 'use-transcript', 'do', true),
  a('accept', 'mechanic', 'accept-finding', 'do', true),
  a('map_finding', 'mechanic', 'map-finding', 'do', true),
  a('add_item', 'mechanic', 'add-item', 'do', true),
  a('change_qty', 'mechanic', 'apply-change', 'do', true),
  // mechanic: no ledger write
  a('discard', 'mechanic', 'discard', 'do', false, true),
  a('translate_again', 'mechanic', 'translate-again', 'do', false, true),
  a('check_translation', 'mechanic', 'use-transcript', 'do', false, true),
  // mechanic: local UI state and navigation
  a('urgency_urgent', 'mechanic', 'urgency-urgent', 'navigate'),
  a('urgency_can_wait', 'mechanic', 'urgency-can_wait', 'navigate'),
  a('urgency_unspecified', 'mechanic', 'urgency-unspecified', 'navigate'),
  a('qty_more', 'mechanic', 'qty-more', 'navigate'),
  a('qty_less', 'mechanic', 'qty-less', 'navigate'),
  a('edit_finding', 'mechanic', 'edit-finding', 'navigate'),
  a('edit_price', 'mechanic', 'edit-item', 'navigate'),
  a('tab_findings', 'mechanic', 'tab-findings', 'navigate'),
  a('tab_conversation', 'mechanic', 'tab-conversation', 'navigate'),
  a('tab_session', 'mechanic', 'tab-session', 'navigate'),
  a('open_receipt', 'mechanic', 'garage-receipt', 'navigate'),
  a('all_items', 'mechanic', 'all-items', 'navigate'),
  // mechanic: tap-only, voice only points at them
  a('dismiss', 'mechanic', 'dismiss-finding', 'prepare'),
  a('remove_item', 'mechanic', 'remove-item', 'prepare'),
  // customer: the two voice-capable handlers (source 'stt')
  a('send_question', 'customer', 'send-question', 'do', true),
  a('budget', 'customer', 'save-budget', 'do', true),
  // customer: local UI state and navigation
  a('replay_selection', 'customer', 'listen-selection', 'navigate'),
  a('replay_answer', 'customer', 'listen-answer', 'navigate'),
  a('replay_item', 'customer', 'listen-item', 'navigate'),
  a('go_choose', 'customer', 'choose', 'navigate'),
  a('go_budget', 'customer', 'budget', 'navigate'),
  a('back', 'customer', 'back', 'navigate'),
  a('change_selection', 'customer', 'change-selection', 'navigate'),
  a('see_all_work', 'customer', 'see-all-work', 'navigate'),
  a('locale_hi', 'customer', 'locale-hi', 'navigate'),
  a('locale_en', 'customer', 'locale-en', 'navigate'),
  // customer: selection is tap-only, voice only points at it
  a('choose_option', 'customer', 'choose-option', 'prepare'),
  a('review', 'customer', 'review', 'prepare'),
  a('later_toggle', 'customer', 'later-toggle', 'prepare'),
];

/** Controls voice never clicks and never prepares (DEC-203). Checked against VOICE_ACTIONS by a unit test. */
export const VOICE_NEVER = ['login', 'logout', 'send', 'send-answer', 'apply-reason', 'override', 'create-link', 'revoke-link', 'delete-case', 'confirm', 'decline'] as const;

/** Tap-only controls voice may only point at (focus and pulse): never clicked. */
export const PREPARE_ONLY = ['dismiss-finding', 'remove-item', 'confirm-remove-item', 'review', 'review-these', 'choose-option', 'later-toggle'] as const;

export function voiceAction(id: string): VoiceAction {
  const found = VOICE_ACTIONS.find((x) => x.id === id);
  if (!found) throw new Error(`unknown voice action ${id}`);
  return found;
}

/**
 * Every registry action a parsed command may resolve to (the dispatcher picks one by what is on screen). Refusals and
 * cancel resolve to none. Used by the property test: no command ever reaches a VOICE_NEVER control.
 */
export const COMMAND_ACTIONS: Record<CommandId, readonly string[]> = {
  use_transcript: ['use_transcript'],
  discard: ['discard'],
  accept: ['accept', 'edit_finding', 'urgency_urgent', 'urgency_can_wait', 'qty_more', 'qty_less'],
  add_item: ['add_item', 'all_items', 'urgency_urgent', 'urgency_can_wait', 'qty_more', 'qty_less'],
  set_urgency: ['urgency_urgent', 'urgency_can_wait', 'urgency_unspecified'],
  set_qty: ['qty_more', 'qty_less'],
  dismiss: ['dismiss'],
  remove_item: ['remove_item'],
  edit_price: ['edit_price'],
  change_qty: ['edit_price', 'qty_more', 'qty_less', 'change_qty'],
  translate_again: ['translate_again'],
  check_translation: ['check_translation'],
  go_tab: ['tab_findings', 'tab_conversation', 'tab_session'],
  open_receipt: ['open_receipt'],
  refuse_send: [],
  refuse_tap: [],
  replay: ['replay_selection', 'replay_answer', 'replay_item'],
  ask: ['back'],
  send_question: ['send_question'],
  budget: ['go_budget', 'budget'],
  choose: ['go_choose', 'choose_option', 'later_toggle', 'review'],
  locale: ['locale_hi', 'locale_en'],
  refuse_confirm: [],
  next: ['tab_findings', 'tab_conversation', 'tab_session', 'go_choose', 'review'],
  back: ['tab_findings', 'tab_conversation', 'tab_session', 'back', 'change_selection', 'see_all_work'],
  cancel: [],
};

/** What voice says for a refusal (plain English; the toast also shows the transcript). */
export const REFUSALS: Partial<Record<CommandId, string>> = {
  refuse_send: 'Sending to the customer is a tap.',
  refuse_tap: 'That is a tap, not a voice command.',
  refuse_confirm: 'To approve, tap the green button.',
};
