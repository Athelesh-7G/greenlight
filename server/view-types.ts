// View shapes sent to browsers. Pure types (no imports) so the client can import them type-only.
// Customer views never contain ledger hashes, other cases, provider names or mechanic-only data.

export type ItemStateName = 'PROPOSED' | 'SENT' | 'APPROVED' | 'DECLINED' | 'DEFERRED' | 'REAUTH_REQUIRED' | 'REMOVED';
export type SelectionStatusName = 'ACTIVE' | 'STALE' | 'CONFIRMED';
export type CustomerLanguage = 'hi' | 'en' | 'ta';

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

export type Banner = 'price_changed' | 'stale_selection' | 'confirmed';
export type SpeechStatus = 'available' | 'key_not_set' | 'paused' | 'no_voice';

export interface CustomerView {
  readonly role: 'customer';
  readonly revision: number;
  readonly vehicle_label: string | null;
  readonly language: CustomerLanguage;
  readonly budget_paise: number | null;
  readonly budget: Twin | null;
  readonly items: readonly CustomerItemView[];
  readonly options: OptionsView;
  readonly selection: CustomerSelectionView | null;
  readonly summary: SummaryView;
  readonly banners: readonly Banner[];
  readonly confirmed_notice: Twin | null;
  readonly texts: { readonly review_prompt: Twin; readonly stale: Twin; readonly machine_label: Twin; readonly greeting: Twin };
  readonly speech: SpeechStatus;
  readonly integrity: 'OK' | 'BROKEN';
}

export interface MechanicItemView {
  readonly item_id: string;
  readonly version: number;
  readonly key: string;
  readonly label_en: string;
  readonly label_ta: string;
  readonly label_customer: string;
  readonly qty: number;
  readonly unit_price_paise: number;
  readonly price_paise: number;
  readonly price_display: string;
  readonly price_source: 'rate_card' | 'mechanic_override';
  readonly urgency: 'urgent' | 'can_wait' | 'unspecified';
  readonly urgency_source: 'transcript' | 'mechanic_tap' | null;
  readonly state: ItemStateName;
}

export interface FeedEntry {
  readonly seq: number;
  readonly at: string;
  readonly type: string;
  readonly actor: 'mechanic' | 'customer' | 'system';
  readonly source: string;
  readonly chip: string;
  readonly text: string;
}

export interface SpendView {
  readonly today_paise: number;
  readonly total_paise: number;
  readonly daily_cap_paise: number;
  readonly total_cap_paise: number;
  readonly paused: boolean;
}

export interface MechanicView {
  readonly role: 'mechanic';
  readonly revision: number;
  readonly case_id: string;
  readonly vehicle_label: string | null;
  readonly customer_language: CustomerLanguage;
  readonly opened_at: string | null;
  readonly integrity: 'OK' | 'BROKEN';
  readonly integrity_reason: string | null;
  readonly items: readonly MechanicItemView[];
  readonly budget_paise: number | null;
  readonly selection: CustomerSelectionView | null;
  readonly summary: SummaryView;
  readonly feed: readonly FeedEntry[];
  readonly link: { readonly status: 'none' | 'active' | 'revoked'; readonly at: string | null };
  readonly customer_sees: Twin;
  readonly confirmed: { readonly total_paise: number; readonly en: string; readonly ta: string; readonly customer: string } | null;
  readonly spend: SpendView;
  readonly speech: SpeechStatus;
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
  readonly unit_price_paise: number;
  readonly price_display: string;
  readonly aliases: readonly string[];
}

export interface ApiError {
  readonly code: string;
  readonly message: string;
}
