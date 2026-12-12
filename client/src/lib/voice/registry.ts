// The voice registry (lane A, DEC-203; policy v2, DEC-303/DEC-305): every control voice may reach, and how.
//   do        clicks the real control (through runAsVoice when `ledger`: the request carries {source:'stt', commandId});
//   navigate  clicks a control that only moves the screen or changes local UI state;
//   prepare   NEVER clicks: it fills/focuses and keeps a persistent highlight on the control so a tap finishes.
// TAP_ONLY lists the controls voice may only highlight (the person taps them). A unit test and a property test check
// that every registry entry on a TAP_ONLY control is `prepare`, and that no parsed command ever reaches one otherwise.
import type { CommandId } from '../../../../src/understand/commands.ts';

export type VoiceSide = 'mechanic' | 'customer';
export type VoiceKind = 'do' | 'prepare' | 'navigate';

export interface VoiceAction {
  readonly id: string;
  readonly side: VoiceSide;
  readonly dataAction: string;
  readonly kind: VoiceKind;
  /** Writes the ledger through a voice-capable route: runs inside runAsVoice with the command id. */
  readonly ledger: boolean;
}

const a = (id: string, side: VoiceSide, dataAction: string, kind: VoiceKind, ledger = false): VoiceAction => ({ id, side, dataAction, kind, ledger });

/** Tap-only controls (policy v2): voice highlights them and says "Tap <button>"; it never clicks them. */
export const TAP_ONLY = [
  // mechanic
  'login', 'logout', 'send', 'send-answer', 'override', 'create-link', 'revoke-link', 'delete-case',
  // customer
  'confirm', 'decline', 'send-question', 'review', 'review-these',
] as const;
export type TapOnlyAction = (typeof TAP_ONLY)[number];

export const VOICE_ACTIONS: readonly VoiceAction[] = [
  // mechanic: voice-capable writes (source 'stt' + commandId)
  a('use_transcript', 'mechanic', 'use-transcript', 'do', true),
  a('accept', 'mechanic', 'accept-finding', 'do', true),
  a('map_finding', 'mechanic', 'map-finding', 'do', true),
  a('add_item', 'mechanic', 'add-item', 'do', true),
  a('change_qty', 'mechanic', 'apply-change', 'do', true),
  a('dismiss', 'mechanic', 'dismiss-finding', 'do', true),
  a('confirm_remove', 'mechanic', 'confirm-remove-item', 'do', true),
  a('apply_reason', 'mechanic', 'apply-reason', 'do', true),
  // mechanic: no ledger write
  a('discard', 'mechanic', 'discard', 'do'),
  a('translate_again', 'mechanic', 'translate-again', 'do'),
  a('check_translation', 'mechanic', 'use-transcript', 'do'),
  // mechanic: local UI state and navigation
  a('urgency_urgent', 'mechanic', 'urgency-urgent', 'navigate'),
  a('urgency_can_wait', 'mechanic', 'urgency-can_wait', 'navigate'),
  a('urgency_unspecified', 'mechanic', 'urgency-unspecified', 'navigate'),
  a('qty_more', 'mechanic', 'qty-more', 'navigate'),
  a('qty_less', 'mechanic', 'qty-less', 'navigate'),
  a('edit_finding', 'mechanic', 'edit-finding', 'navigate'),
  a('edit_item', 'mechanic', 'edit-item', 'navigate'),
  a('remove_item', 'mechanic', 'remove-item', 'navigate'),
  a('go_panel', 'mechanic', 'module-toggle', 'navigate'),
  a('go_questions', 'mechanic', 'go-questions', 'navigate'),
  a('tab_findings', 'mechanic', 'tab-findings', 'navigate'),
  a('tab_conversation', 'mechanic', 'tab-conversation', 'navigate'),
  a('tab_session', 'mechanic', 'tab-session', 'navigate'),
  a('open_receipt', 'mechanic', 'garage-receipt', 'navigate'),
  a('all_items', 'mechanic', 'all-items', 'navigate'),
  // mechanic: a spoken price fills the field and highlights Set; the tap commits it (GL-6, DEC-302)
  a('price_prepare', 'mechanic', 'apply-change', 'prepare'),
  // mechanic: tap-only
  a('tap_send', 'mechanic', 'send', 'prepare'),
  a('tap_send_answer', 'mechanic', 'send-answer', 'prepare'),
  a('tap_override', 'mechanic', 'override', 'prepare'),
  a('tap_create_link', 'mechanic', 'create-link', 'prepare'),
  a('tap_revoke_link', 'mechanic', 'revoke-link', 'prepare'),
  a('tap_delete_case', 'mechanic', 'delete-case', 'prepare'),
  a('tap_login', 'mechanic', 'login', 'prepare'),
  a('tap_logout', 'mechanic', 'logout', 'prepare'),
  // customer: voice-capable write
  a('budget', 'customer', 'save-budget', 'do', true),
  // customer: local UI state and navigation
  a('replay_selection', 'customer', 'listen-selection', 'navigate'),
  a('replay_answer', 'customer', 'listen-answer', 'navigate'),
  a('replay_item', 'customer', 'listen-item', 'navigate'),
  a('record_question', 'customer', 'mic', 'navigate'),
  a('go_choose', 'customer', 'choose', 'navigate'),
  a('go_budget', 'customer', 'budget', 'navigate'),
  a('back', 'customer', 'back', 'navigate'),
  a('change_selection', 'customer', 'change-selection', 'navigate'),
  a('see_all_work', 'customer', 'see-all-work', 'navigate'),
  a('locale_hi', 'customer', 'locale-hi', 'navigate'),
  a('locale_en', 'customer', 'locale-en', 'navigate'),
  // DEC-390: the customer's display choice (both / own language / English), the receipt, and section scrolling.
  a('display_both', 'customer', 'display-both', 'navigate'),
  a('display_native', 'customer', 'display-native', 'navigate'),
  a('display_en', 'customer', 'display-en', 'navigate'),
  a('open_receipt_customer', 'customer', 'open-receipt', 'navigate'),
  a('topbar_receipt', 'customer', 'topbar-receipt', 'navigate'),
  a('choose_option', 'customer', 'choose-option', 'navigate'),
  a('tick_item', 'customer', 'tick-item', 'navigate'),
  a('later_toggle', 'customer', 'later-toggle', 'navigate'),
  // customer: tap-only
  a('tap_confirm', 'customer', 'confirm', 'prepare'),
  a('tap_decline', 'customer', 'decline', 'prepare'),
  a('tap_send_question', 'customer', 'send-question', 'prepare'),
  a('tap_review', 'customer', 'review', 'prepare'),
  a('tap_review_these', 'customer', 'review-these', 'prepare'),
];

export function voiceAction(id: string): VoiceAction {
  const found = VOICE_ACTIONS.find((x) => x.id === id);
  if (!found) throw new Error(`unknown voice action ${id}`);
  return found;
}

/** Whether a data-action is tap-only (voice may only highlight it). */
export function isTapOnly(dataAction: string): dataAction is TapOnlyAction {
  return (TAP_ONLY as readonly string[]).includes(dataAction);
}

const URGENCY = ['urgency_urgent', 'urgency_can_wait', 'urgency_unspecified'];
const TABS = ['tab_findings', 'tab_conversation', 'tab_session'];
const TAPS = VOICE_ACTIONS.filter((x) => x.id.startsWith('tap_')).map((x) => x.id);

/**
 * Every registry action a parsed command may resolve to (the dispatcher picks one by what is on screen). Used by the
 * property test: no command ever resolves to a tap-only control except as `prepare`.
 */
export const COMMAND_ACTIONS: Record<CommandId, readonly string[]> = {
  use_transcript: ['use_transcript'],
  discard: ['discard'],
  accept: ['accept', 'map_finding', 'edit_finding', ...URGENCY, 'qty_more', 'qty_less'],
  accept_all: ['accept'],
  add_item: ['add_item', 'all_items', ...URGENCY, 'qty_more', 'qty_less'],
  add_more: ['edit_item', 'change_qty', 'add_item', 'all_items'],
  set_urgency: URGENCY,
  set_qty: ['qty_more', 'qty_less'],
  dismiss: ['dismiss'],
  remove_item: ['remove_item', 'confirm_remove'],
  edit_price: ['edit_item', 'price_prepare'],
  change_qty: ['edit_item', 'change_qty'],
  translate_again: ['translate_again'],
  check_translation: ['check_translation'],
  apply_reason: ['apply_reason'],
  go_panel: ['go_panel', 'go_questions', ...TABS],
  open_receipt: ['open_receipt'],
  replay: ['replay_selection', 'replay_answer', 'replay_item'],
  record_question: ['record_question'],
  budget: ['go_budget', 'budget'],
  choose: ['go_choose', 'choose_option', 'tick_item', 'later_toggle'],
  unchoose: ['go_choose', 'tick_item'],
  locale: ['locale_hi', 'locale_en', 'display_both', 'display_native', 'display_en'],
  go_section: ['back', 'see_all_work', 'change_selection', 'go_budget', 'go_choose', 'open_receipt_customer', 'topbar_receipt'],
  tap: TAPS,
  next: [...TABS, 'go_choose'],
  back: [...TABS, 'back', 'change_selection', 'see_all_work'],
  // Undo compensations (DEC-306): accept/add -> remove, quantity -> previous, urgency -> previous.
  undo: ['remove_item', 'confirm_remove', 'edit_item', 'change_qty', ...URGENCY],
  stop_listening: [],
};

/** The button name voice says for a tap-only control ("Tap <name>"). */
export const TAP_NAMES: Record<TapOnlyAction, string> = {
  login: 'Log in',
  logout: 'Log out',
  send: 'Send items to customer',
  'send-answer': 'Send answer',
  override: 'Send anyway',
  'create-link': 'Create customer link',
  'revoke-link': 'Revoke link',
  'delete-case': 'Delete case',
  confirm: 'Confirm',
  decline: 'Decline',
  'send-question': 'Send question',
  review: 'Review',
  'review-these': 'Review these',
};
