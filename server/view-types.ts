// View shapes sent to browsers. Pure types so the client can import them type-only.
// Customer views never contain ledger hashes, other cases or mechanic-only data. B6 (DEC-114): they now carry the
// provenance chips' model names ("Recorded from Sarvam · Mayura v1" / "Live · Mayura v1"), as the B6 prompt requires.
import type { ProvenanceView } from '../src/render/provenance-label.ts';
export type { ProvenanceView };

/** B7: an English gloss under Hindi/Tamil free text. Supporting aid only; never used for decisions or consent. */
export interface GlossView {
  readonly status: 'ok' | 'pending' | 'failed';
  readonly text: string | null;
  readonly provenance: ProvenanceView | null;
  readonly message: string | null;
  /** Retry handle (sha256 of the source text + language pair). */
  readonly hash: string;
  /** Meaning screening of a Tamil->English gloss (null when not applicable). */
  readonly check_ok: boolean | null;
}

export type ItemStateName = 'PROPOSED' | 'SENT' | 'APPROVED' | 'DECLINED' | 'DEFERRED' | 'REAUTH_REQUIRED' | 'REMOVED';
export type SelectionStatusName = 'ACTIVE' | 'STALE' | 'CONFIRMED';
export type CustomerLanguage = 'hi' | 'en' | 'ta' | 'te';

/** Text in the customer's language plus its English twin (A1: the UI locale only picks which to show). */
export interface Twin {
  readonly text: string;
  readonly en: string;
}

export interface CustomerItemView {
  readonly item_id: string;
  readonly version: number;
  readonly key: string;
  readonly label: string;
  readonly label_en: string;
  readonly qty: number;
  readonly unit_price_paise: number;
  readonly price_paise: number;
  readonly price_display: string;
  readonly urgency_chip: Twin | null;
  readonly state: ItemStateName;
  readonly selectable: boolean;
  /** Set when the item changed after the customer's latest selection (before/after for FR-C12). */
  readonly previous_price_paise: number | null;
  readonly previous_price_display: string | null;
  /** Selvam's reason, machine-translated (B3); null when there is none or it was not translated. */
  readonly reason: { readonly text: string; readonly chip: Twin; readonly provenance: ProvenanceView | null; readonly gloss: GlossView | null } | null;
  /** Finale Phase 1 (bug 3): Selvam gave a reason, but no translated text can be shown yet (failed, rejected or not
   * run); the phone says so instead of showing nothing. A failed translation is never shown as a reason. */
  readonly reason_pending: boolean;
  /** Templated English item line (shown under the Hindi when the UI locale is English). */
  readonly line_en: string;
  readonly has_audio: boolean;
}

export interface SelectionLineView {
  readonly item_id: string;
  readonly label: string;
  readonly label_en: string;
  readonly qty: number;
  readonly price_paise: number;
  readonly price_display: string;
}

export interface CustomerSelectionView {
  readonly selection_id: string;
  readonly status: SelectionStatusName;
  readonly total_paise: number;
  readonly total_display: string;
  readonly over_budget: boolean;
  readonly items: readonly SelectionLineView[];
  readonly deferred: readonly { readonly item_id: string; readonly label: string; readonly label_en: string }[];
  readonly readback: Twin;
  readonly has_audio: boolean;
  /** Taps: "Review your selection"; first shown from speech: "Review what I heard" (B3 fix 8). */
  readonly review_line: Twin;
  readonly basis: 'taps' | 'speech';
}

export interface BudgetOptionView {
  readonly item_ids: readonly string[];
  readonly labels: readonly string[];
  readonly labels_en: readonly string[];
  readonly total_paise: number;
  readonly total_display: string;
}

export type OptionsView =
  | { readonly kind: 'no_budget' }
  | { readonly kind: 'options'; readonly options: readonly BudgetOptionView[] }
  | { readonly kind: 'narrow_first'; readonly max: number };

export interface SummaryView {
  readonly lines: readonly SelectionLineView[];
  readonly total_paise: number;
  readonly total_display: string;
  readonly pending_reauth: readonly SelectionLineView[];
  readonly later: readonly SelectionLineView[];
}

export interface CustomerAnswerView {
  readonly answer_id: string;
  readonly at: string;
  readonly text: string;
  readonly label: Twin;
  readonly has_audio: boolean;
  readonly provenance: ProvenanceView | null;
  /** English gloss of Selvam's Tamil answer (ta->en). */
  readonly gloss: GlossView | null;
}

export interface CustomerQuestionView {
  readonly question_id: string;
  readonly at: string;
  readonly text: string;
  readonly status: 'waiting' | 'answered';
  readonly answers: readonly CustomerAnswerView[];
  /** B6: where the question's transcript came from (null when typed). */
  readonly provenance: readonly ProvenanceView[];
  /** English gloss of the customer's own Hindi question (hi->en). */
  readonly gloss: GlossView | null;
}

export interface ReasonCheckView {
  readonly status: 'ok' | 'skipped_cost' | 'failed';
  readonly back: string | null;
  readonly ok: boolean | null;
  readonly issues: readonly { readonly kind: string; readonly detail: string }[];
  /** Finale Phase 2: neutral notices (sensitive wording he said himself); never a warning. */
  readonly notices?: readonly { readonly kind: string; readonly detail: string }[];
  readonly message?: string;
}

export type Banner = 'price_changed' | 'stale_selection' | 'confirmed';
export type SpeechStatus = 'available' | 'key_not_set' | 'paused' | 'no_voice';

export interface CustomerView {
  readonly role: 'customer';
  /** Finale Phase 1: a short hash of the case id, used only to scope this tab's unsent drafts. */
  readonly case_ref: string;
  readonly revision: number;
  readonly vehicle_label: string | null;
  readonly language: CustomerLanguage;
  /** DEC-386: present ('hi') only when the case's mechanic speaks Hindi; absent = Tamil. */
  readonly mechanic_language?: 'hi' | 'en';
  readonly budget_paise: number | null;
  readonly budget: Twin | null;
  readonly items: readonly CustomerItemView[];
  readonly options: OptionsView;
  readonly selection: CustomerSelectionView | null;
  readonly summary: SummaryView;
  readonly banners: readonly Banner[];
  /** B4: at least one confirmation exists, so GET /api/me/receipt answers. */
  readonly has_receipt: boolean;
  /** DEC-322: SHA-256 ledger hash of the latest CUSTOMER_CONFIRM line (64 hex), or null. */
  readonly confirm_hash: string | null;
  readonly confirmed_notice: Twin | null;
  readonly questions: readonly CustomerQuestionView[];
  /** Lane T (DEC-367): a Telugu case whose Telugu labels or strings are not all reviewed by a native speaker. */
  readonly telugu_draft?: true;
  readonly texts: { readonly review_prompt: Twin; readonly review_selection: Twin; readonly stale: Twin; readonly machine_label: Twin; readonly greeting: Twin; readonly answer_label: Twin; readonly reason_chip: Twin };
  readonly speech: SpeechStatus;
  readonly integrity: 'OK' | 'BROKEN';
  /** B6: "sample" = every provider result here is a recorded real output (Interactive Replay). */
  readonly mode: 'live' | 'sample';
  readonly scenario_id: string | null;
}

export interface MechanicItemView {
  readonly item_id: string;
  readonly version: number;
  readonly key: string;
  readonly label_en: string;
  readonly label_ta: string;
  /** DEC-387: the rate card's Hindi label, only in a Hindi-speaking mechanic's case. */
  readonly label_hi?: string;
  readonly label_customer: string;
  readonly qty: number;
  readonly unit_price_paise: number;
  readonly price_paise: number;
  readonly price_display: string;
  readonly price_source: 'rate_card' | 'mechanic_override';
  /** DEC-350: the case's rate-card unit price for this key (read from the per-case card at view time, never stored);
   *  null when the card has no price for the key. Mechanic view only: drives the price-sanity note. */
  readonly card_unit_price_paise: number | null;
  readonly urgency: 'urgent' | 'can_wait' | 'unspecified';
  readonly urgency_source: 'transcript' | 'mechanic_tap' | 'mechanic_command' | null;
  readonly urgency_phrase: string | null;
  readonly state: ItemStateName;
  readonly source_phrase: string | null;
  readonly turn_id: string | null;
  readonly reason: {
    readonly source: string | null;
    readonly translated: string | null;
    readonly status: 'ok' | 'rejected' | 'failed' | 'not_sent' | 'none';
    /** Ledger detail (debug only). */
    readonly detail: string | null;
    /** B5: exact failure category and HTTP status (shown with ?debug=1), and the plain message for the mechanic. */
    readonly category: string | null;
    readonly http_status: number | null;
    readonly message: string | null;
    /** B5: Tamil back-translation of the Hindi reason with the meaning check (non-blocking). */
    readonly check: ReasonCheckView | null;
    readonly provenance: ProvenanceView | null;
    /** B6: recorded Mayura English gloss (Sample mode, debug view only). */
    readonly gloss_en: string | null;
    /** B7: English gloss of the Tamil reason (ta->en), live or recorded. */
    readonly gloss: GlossView | null;
  };
}

export interface FindingView {
  readonly finding_id: string;
  readonly turn_id: string;
  readonly kind: 'match' | 'unmatched';
  readonly key: string | null;
  readonly label_en: string | null;
  readonly label_ta: string | null;
  /** DEC-387: the rate card's Hindi label (match findings), only in a Hindi-speaking mechanic's case. */
  readonly label_hi?: string | null;
  readonly text: string;
  readonly start: number;
  readonly end: number;
  readonly urgency: 'urgent' | 'can_wait' | 'unspecified';
  readonly urgency_phrase: string | null;
  readonly status: 'pending' | 'accepted' | 'dismissed';
}

export interface TurnView {
  readonly turn_id: string;
  readonly at: string;
  readonly input: 'stt' | 'typed';
  readonly original_transcript: string | null;
  readonly corrected_transcript: string;
  readonly provenance: readonly ProvenanceView[];
}

export interface MechanicQuestionView {
  readonly question_id: string;
  readonly at: string;
  readonly original: string;
  readonly original_language: string;
  readonly translated: string | null;
  readonly translation_status: 'ok' | 'rejected' | 'failed' | null;
  readonly answers: readonly { readonly answer_id: string; readonly at: string; readonly text: string; readonly translated: string; readonly provenance: ProvenanceView | null; readonly gloss_en: string | null; readonly gloss: GlossView | null }[];
  readonly provenance: readonly ProvenanceView[];
  readonly gloss_en: string | null;
  /** B7: English gloss of the customer's Hindi question (hi->en). */
  readonly gloss: GlossView | null;
}

export interface FeedEntry {
  readonly seq: number;
  readonly at: string;
  readonly type: string;
  readonly actor: 'mechanic' | 'customer' | 'system';
  readonly source: string;
  readonly chip: string;
  readonly chips: readonly string[];
  readonly text: string;
  /** A second line (for example the original Hindi under a Tamil translation). */
  readonly detail: string | null;
}

export interface MechanicView {
  readonly role: 'mechanic';
  readonly revision: number;
  readonly case_id: string;
  readonly vehicle_label: string | null;
  readonly customer_language: CustomerLanguage;
  /** DEC-386: present ('hi') only when the case's mechanic speaks Hindi; absent = Tamil. */
  readonly mechanic_language?: 'hi' | 'en';
  readonly customer_name: string;
  /** B8: the customer's name in Tamil script for Selvam's Tamil lines, when the case has one. */
  readonly customer_name_ta: string | null;
  /** DEC-387: the customer's name for the Hindi lines of a Hindi-speaking mechanic's case (only then). */
  readonly customer_name_hi?: string;
  /** B8: cases older than this are deleted automatically (GL_RETENTION_DAYS); null when unknown. */
  readonly retention_days: number | null;
  /** B8: customer link lifetime (GL_LINK_TTL_HOURS); null when unknown. */
  readonly link_ttl_hours: number | null;
  readonly opened_at: string | null;
  readonly turns: readonly TurnView[];
  readonly findings: readonly FindingView[];
  /** Findings still pending or needing attention: sending is blocked until each is accepted, mapped or dismissed. */
  readonly unresolved: number;
  readonly questions: readonly MechanicQuestionView[];
  readonly integrity: 'OK' | 'BROKEN';
  readonly integrity_reason: string | null;
  readonly items: readonly MechanicItemView[];
  readonly budget_paise: number | null;
  readonly selection: CustomerSelectionView | null;
  readonly summary: SummaryView;
  readonly feed: readonly FeedEntry[];
  readonly link: { readonly status: 'none' | 'active' | 'revoked'; readonly at: string | null };
  readonly customer_sees: Twin;
  /** DEC-387: `hi` (the Hindi line) only in a Hindi-speaking mechanic's case. */
  readonly confirmed: { readonly total_paise: number; readonly en: string; readonly ta: string; readonly hi?: string; readonly customer: string } | null;
  /** B4: a receipt exists (at least one confirmation, ledger intact). */
  readonly has_receipt: boolean;
  readonly speech: SpeechStatus;
  readonly mode: 'live' | 'sample';
  /** B6: the sample scenario of this case (from its id), or null. */
  readonly scenario_id: string | null;
}

export interface CaseListEntry {
  readonly case_id: string;
  readonly vehicle_label: string | null;
  readonly opened_at: string | null;
  readonly items: number;
  readonly integrity: 'OK' | 'BROKEN';
}

export interface RateCardEntry {
  readonly key: string;
  readonly label_en: string;
  readonly label_ta: string;
  /** DEC-387: with ?case_id= of a Hindi-speaking mechanic's case only: the Hindi label and Hindi aliases. */
  readonly label_hi?: string;
  readonly aliases_hi?: readonly string[];
  readonly unit_price_paise: number;
  readonly price_display: string;
  readonly aliases: readonly string[];
}

export interface ApiError {
  readonly code: string;
  readonly message: string;
}
