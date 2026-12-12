// Case state produced by the fold. Plain data only, so replay equality is a deep-equal.

export type ItemState = 'PROPOSED' | 'SENT' | 'APPROVED' | 'DECLINED' | 'DEFERRED' | 'REAUTH_REQUIRED' | 'REMOVED';
export type Urgency = 'urgent' | 'can_wait' | 'unspecified';
export type PriceSource = 'rate_card' | 'mechanic_override';
export type ItemOrigin = 'transcript' | 'mechanic_manual';
/** DEC-300: 'mechanic_command' = the urgency phrase is in a spoken command recorded as its own MECHANIC_TURN (urgency_turn_id). */
export type UrgencySource = 'transcript' | 'mechanic_tap' | 'mechanic_command' | null;

declare const approvalBrand: unique symbol;

/**
 * An approval. The brand makes it impossible to build one with an object literal anywhere in the code base;
 * it is minted only inside the CUSTOMER_CONFIRM branch of apply() (GL-1, GL-2).
 */
export interface Approval {
  readonly [approvalBrand]: true;
  readonly selection_id: string;
  readonly confirm_event_id: string;
  readonly version: number;
  readonly unit_price_paise: number;
  readonly qty: number;
  readonly at: string;
}

interface ItemFields {
  readonly item_id: string;
  readonly version: number;
  readonly key: string;
  readonly label: string;
  readonly qty: number;
  readonly unit_price_paise: number;
  readonly price_source: PriceSource;
  readonly urgency: Urgency;
  readonly urgency_source: UrgencySource;
  readonly urgency_source_phrase: string | null;
  /** DEC-300: present only with urgency_source 'mechanic_command'. */
  readonly urgency_turn_id?: string | undefined;
  readonly item_origin: ItemOrigin;
  readonly source_phrase: string | null;
  readonly corrected_transcript: string | null;
  readonly original_transcript: string | null;
  readonly turn_id?: string | undefined;
  readonly finding_id?: string | undefined;
}

export interface UnapprovedItem extends ItemFields {
  readonly state: Exclude<ItemState, 'APPROVED'>;
  readonly approval: null;
}

export interface ApprovedItem extends ItemFields {
  readonly state: 'APPROVED';
  readonly approval: Approval;
}

export type Item = UnapprovedItem | ApprovedItem;

export interface SnapshotItem {
  readonly item_id: string;
  readonly version: number;
  readonly key: string;
  readonly qty: number;
  readonly unit_price_paise: number;
}

export type SelectionStatus = 'ACTIVE' | 'STALE' | 'CONFIRMED';

export interface Selection {
  readonly selection_id: string;
  readonly items: readonly SnapshotItem[];
  readonly deferred_item_ids: readonly string[];
  readonly total_paise: number;
  readonly over_budget: boolean;
  readonly budget_paise: number | null;
  readonly status: SelectionStatus;
  readonly created_event_id: string;
  readonly stale_reason: string | null;
  readonly confirm_event_id: string | null;
  readonly basis: 'taps' | 'speech';
}

/** A suggestion derived from speech. It is not a snapshot and can never be confirmed. */
export interface DraftSelection {
  readonly draft_id: string;
  readonly item_ids: readonly string[];
  readonly deferred_item_ids: readonly string[];
  readonly total_paise: number;
  readonly hint_event_id: string;
}

export interface VoidedApproval {
  readonly item_id: string;
  readonly version: number;
  readonly selection_id: string;
  readonly confirm_event_id: string;
  readonly voided_by_event_id: string;
  readonly reason: 'edited' | 'removed';
}

export interface HintRecord {
  readonly event_id: string;
  readonly at: string;
  readonly language: string;
  readonly transcript: string;
  readonly hint: 'yes' | 'no' | 'unclear';
  readonly provider: string | null;
}

export interface FaultRecord {
  readonly event_id: string;
  readonly at: string;
  readonly provider: string | null;
  readonly stage: string;
  readonly status: number | null;
  readonly message: string;
}

export interface QaRecord {
  readonly event_id: string;
  readonly at: string;
  readonly kind: 'question' | 'answer';
  readonly language: string;
  readonly text: string;
  readonly translated_text: string | null;
  readonly target_language: string | null;
  readonly translation_label: 'machine_translated' | null;
  /** B3: raw STT text before the speaker's correction; translation outcome; which question an answer answers. */
  readonly original_transcript: string | null;
  readonly translation_status: 'ok' | 'rejected' | 'failed' | null;
  readonly question_id: string | null;
}

export interface TurnRecord {
  readonly turn_id: string;
  readonly event_id: string;
  readonly at: string;
  readonly input: 'stt' | 'typed';
  readonly original_transcript: string | null;
  readonly corrected_transcript: string;
  readonly translation_source_text: string | null;
}

export interface ReasonRecord {
  readonly item_id: string;
  readonly item_version: number;
  readonly source_text: string;
  readonly translated_text: string | null;
  readonly target_language: string;
  readonly status: 'ok' | 'rejected' | 'failed';
  readonly detail: string | null;
}

export interface RecoveryRecord {
  readonly event_id: string;
  readonly at: string;
  readonly kind: string;
  readonly detail: string;
}

export interface CaseState {
  readonly case_id: string | null;
  readonly garage_name: string | null;
  readonly vehicle_label: string | null;
  readonly customer_language: 'hi' | 'en' | 'ta' | 'te';
  readonly customer_name: string | null;
  readonly customer_name_ta: string | null;
  readonly turns: Readonly<Record<string, TurnRecord>>;
  readonly turn_order: readonly string[];
  readonly dismissed_findings: Readonly<Record<string, string>>;
  readonly reasons: Readonly<Record<string, ReasonRecord>>;
  /** Bookkeeping only: which customer link is current. Never the token. */
  readonly customer_link: { readonly link_id: string; readonly status: 'active' | 'revoked'; readonly at: string } | null;
  readonly opened_at: string | null;
  readonly items: Readonly<Record<string, Item>>;
  readonly item_order: readonly string[];
  readonly budget_paise: number | null;
  readonly selections: Readonly<Record<string, Selection>>;
  readonly selection_order: readonly string[];
  readonly active_selection_id: string | null;
  readonly draft: DraftSelection | null;
  readonly voided_approvals: readonly VoidedApproval[];
  readonly evidence: {
    readonly hints: readonly HintRecord[];
    readonly faults: readonly FaultRecord[];
    readonly qa: readonly QaRecord[];
    readonly recovery: readonly RecoveryRecord[];
  };
  readonly seen_event_ids: Readonly<Record<string, true>>;
  readonly commands: Readonly<Record<string, readonly string[]>>;
  readonly event_count: number;
}

export function initialState(): CaseState {
  return {
    case_id: null,
    garage_name: null,
    vehicle_label: null,
    customer_language: 'hi',
    customer_name: null,
    customer_name_ta: null,
    turns: {},
    turn_order: [],
    dismissed_findings: {},
    reasons: {},
    customer_link: null,
    opened_at: null,
    items: {},
    item_order: [],
    budget_paise: null,
    selections: {},
    selection_order: [],
    active_selection_id: null,
    draft: null,
    voided_approvals: [],
    evidence: { hints: [], faults: [], qa: [], recovery: [] },
    seen_event_ids: {},
    commands: {},
    event_count: 0,
  };
}

/** Items a selection may contain (rule 2). */
export function isSelectable(item: Item): boolean {
  return item.state === 'SENT' || item.state === 'REAUTH_REQUIRED';
}
