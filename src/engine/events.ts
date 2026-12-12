// Event schemas. Every payload is strict: unknown fields (an approval flag, a state, audio) are rejected.
// CUSTOMER_CONFIRM is typed with actor 'customer' and source 'tap' as literals, so an approval event
// sourced from STT, an LLM, translation or TTS does not type-check and is refused at runtime (GL-2).
import { z } from 'zod';
import { ProvenanceList } from './provenance.ts';

const Id = z.string().regex(/^[A-Za-z0-9_.:-]{1,128}$/);
const Iso = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?(Z|[+-]\d{2}:\d{2})$/);
const Paise = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const Qty = z.number().int().min(1).max(999);
const Text = z.string().max(4000);
const NonBlank = z.string().trim().min(1).max(4000);
const Lang = z.enum(['hi', 'ta', 'en', 'te']);
const Urgency = z.enum(['urgent', 'can_wait', 'unspecified']);
const Key = z.string().regex(/^[a-z][a-z0-9_]{1,40}$/);

export const MachineOrHandSource = z.enum(['tap', 'typed', 'stt', 'llm', 'rules']);

const envelope = {
  event_id: Id,
  command_id: Id.nullable(),
  case_id: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
  at: Iso,
  provider: z.string().max(200).nullable(),
};

export const SnapshotItemSchema = z.strictObject({ item_id: Id, version: z.number().int().min(1), key: Key, qty: Qty, unit_price_paise: Paise });

const ItemPayload = z.strictObject({
  item_id: Id,
  key: Key,
  label: NonBlank,
  qty: Qty,
  unit_price_paise: Paise,
  price_source: z.enum(['rate_card', 'mechanic_override']),
  urgency: Urgency,
  urgency_source: z.enum(['transcript', 'mechanic_tap', 'mechanic_command']).nullable(),
  urgency_source_phrase: NonBlank.nullable(),
  /** DEC-300 (additive): the MECHANIC_TURN holding the spoken command; present only with urgency_source 'mechanic_command'. */
  urgency_turn_id: Id.optional(),
  item_origin: z.enum(['transcript', 'mechanic_manual']),
  source_phrase: NonBlank.nullable(),
  corrected_transcript: Text.nullable(),
  original_transcript: Text.nullable(),
  /** B3: the mechanic turn the item came from, and the Needs-attention finding it resolves (optional, additive). */
  turn_id: Id.optional(),
  finding_id: z.string().max(160).optional(),
});

const ItemChanges = z.strictObject({
  qty: Qty.optional(),
  unit_price_paise: Paise.optional(),
  price_source: z.enum(['rate_card', 'mechanic_override']).optional(),
  key: Key.optional(),
  label: NonBlank.optional(),
  urgency: Urgency.optional(),
  urgency_source: z.enum(['transcript', 'mechanic_tap', 'mechanic_command']).nullable().optional(),
  urgency_source_phrase: NonBlank.nullable().optional(),
  /** DEC-300 (additive): set with urgency_source 'mechanic_command'; null clears it when the urgency source changes away. */
  urgency_turn_id: Id.nullable().optional(),
  source_phrase: NonBlank.optional(),
  corrected_transcript: Text.optional(),
});

const CaseOpened = z.strictObject({
  ...envelope,
  type: z.literal('CASE_OPENED'),
  actor: z.literal('mechanic'),
  source: z.enum(['tap', 'typed']),
  payload: z.strictObject({
    garage_name: z.string().max(200).nullable(),
    vehicle_label: z.string().max(80).nullable(),
    customer_language: z.enum(['hi', 'en', 'ta', 'te']),
    customer_name: z.string().max(60).nullable().optional(),
    customer_name_ta: z.string().max(60).nullable().optional(),
  }),
});
const LinkId = z.string().regex(/^[A-Za-z0-9_-]{8,64}$/);
const LinkIssued = z.strictObject({ ...envelope, type: z.literal('LINK_ISSUED'), actor: z.literal('mechanic'), source: z.literal('tap'), payload: z.strictObject({ link_id: LinkId, replaces: LinkId.nullable() }) });
const LinkRevoked = z.strictObject({ ...envelope, type: z.literal('LINK_REVOKED'), actor: z.literal('mechanic'), source: z.literal('tap'), payload: z.strictObject({ link_id: LinkId }) });
const ItemProposed = z.strictObject({ ...envelope, type: z.literal('ITEM_PROPOSED'), actor: z.literal('mechanic'), source: MachineOrHandSource, payload: z.strictObject({ item: ItemPayload }) });
const ItemEdited = z.strictObject({
  ...envelope,
  type: z.literal('ITEM_EDITED'),
  actor: z.literal('mechanic'),
  source: MachineOrHandSource,
  payload: z.strictObject({ item_id: Id, from_version: z.number().int().min(1), to_version: z.number().int().min(2), changes: ItemChanges }),
});
const ItemRemoved = z.strictObject({
  ...envelope,
  type: z.literal('ITEM_REMOVED'),
  actor: z.literal('mechanic'),
  /** DEC-301 (additive): 'stt' = removed by a spoken command. */
  source: z.enum(['tap', 'typed', 'stt']),
  payload: z.strictObject({ item_id: Id, from_version: z.number().int().min(1), to_version: z.number().int().min(2) }),
});
const ItemsSent = z.strictObject({ ...envelope, type: z.literal('ITEMS_SENT'), actor: z.literal('mechanic'), source: z.literal('tap'), payload: z.strictObject({ item_ids: z.array(Id).min(1) }) });
const BudgetSet = z.strictObject({ ...envelope, type: z.literal('BUDGET_SET'), actor: z.enum(['customer', 'mechanic']), source: z.enum(['tap', 'typed', 'stt', 'rules']), payload: z.strictObject({ budget_paise: Paise }) });

const SelectionFromTap = z.strictObject({
  origin: z.literal('customer_tap'),
  selection_id: Id,
  items: z.array(SnapshotItemSchema).min(1),
  deferred_item_ids: z.array(Id),
  total_paise: Paise,
  over_budget: z.boolean(),
  budget_paise: Paise.nullable(),
  /** B3: whether the customer's choice was shown to them from speech before the tap (review wording only). */
  basis: z.enum(['taps', 'speech']).optional(),
});
const SelectionFromHint = z.strictObject({
  origin: z.literal('spoken_hint'),
  draft_id: Id,
  item_ids: z.array(Id).min(1),
  deferred_item_ids: z.array(Id),
  total_paise: Paise,
  hint_event_id: Id,
});
const SelectionProposedTap = z.strictObject({ ...envelope, type: z.literal('SELECTION_PROPOSED'), actor: z.literal('customer'), source: z.literal('tap'), payload: SelectionFromTap });
const SelectionProposedHint = z.strictObject({ ...envelope, type: z.literal('SELECTION_PROPOSED'), actor: z.literal('customer'), source: z.enum(['stt', 'rules']), payload: SelectionFromHint });

const CustomerConfirm = z.strictObject({
  ...envelope,
  type: z.literal('CUSTOMER_CONFIRM'),
  actor: z.literal('customer'),
  source: z.literal('tap'),
  payload: z.strictObject({ selection_id: Id, items: z.array(SnapshotItemSchema).min(1), deferred_item_ids: z.array(Id), total_paise: Paise }),
});
const CustomerDecline = z.strictObject({ ...envelope, type: z.literal('CUSTOMER_DECLINE'), actor: z.literal('customer'), source: z.literal('tap'), payload: z.strictObject({ item_ids: z.array(Id).min(1) }) });
const SpokenHint = z.strictObject({
  ...envelope,
  type: z.literal('SPOKEN_HINT'),
  actor: z.literal('customer'),
  source: z.literal('stt'),
  payload: z.strictObject({ language: Lang, transcript: Text, hint: z.enum(['yes', 'no', 'unclear']) }),
});
const ProviderFault = z.strictObject({
  ...envelope,
  type: z.literal('PROVIDER_FAULT'),
  actor: z.literal('system'),
  source: z.literal('system'),
  payload: z.strictObject({ stage: z.string().min(1).max(40), status: z.number().int().nullable(), message: z.string().max(1000) }),
});
const QuestionAsked = z.strictObject({
  ...envelope,
  type: z.literal('QUESTION_ASKED'),
  actor: z.literal('customer'),
  source: z.enum(['typed', 'stt']),
  payload: z.strictObject({
    language: Lang,
    text: NonBlank,
    /** B3 (optional): the raw STT text before the customer's edit, and the machine translation for the mechanic. */
    original_transcript: Text.nullable().optional(),
    translated_text: Text.nullable().optional(),
    target_language: Lang.optional(),
    translation_status: z.enum(['ok', 'rejected', 'failed']).optional(),
    /** B6 (additive, evidence only; never read by the fold): recorded or live origin of STT and translation. */
    provenance: ProvenanceList.optional(),
  }),
});
const AnswerSent = z.strictObject({
  ...envelope,
  type: z.literal('ANSWER_SENT'),
  actor: z.literal('mechanic'),
  source: z.enum(['typed', 'stt']),
  payload: z.strictObject({
    language: Lang,
    corrected_text: NonBlank,
    translated_text: NonBlank,
    target_language: Lang,
    translation_label: z.literal('machine_translated'),
    /** B3 (optional): which question this answers, and the raw STT text before the mechanic corrected it. */
    question_id: Id.nullable().optional(),
    original_transcript: Text.nullable().optional(),
    /** B5 (additive, evidence only; never read by the fold): meaning gate result of the previewed translation. */
    meaning_check: z.strictObject({ status: z.enum(['passed', 'override']), issues: z.array(z.enum(['inversion', 'urgency_lost', 'later_lost', 'item_lost', 'item_renamed', 'back_inversion', 'back_urgency_lost'])).max(10) }).optional(),
    provenance: ProvenanceList.optional(),
  }),
});
const SttMeta = z.strictObject({ model: z.string().max(60), mode: z.string().max(30), latency_ms: z.number().int().nonnegative(), detected_language: z.string().max(16).nullable() });
// B3: the mechanic's corrected findings transcript (GL-17 keeps the original next to it). Evidence for extraction.
const MechanicTurn = z.strictObject({
  ...envelope,
  type: z.literal('MECHANIC_TURN'),
  actor: z.literal('mechanic'),
  source: z.enum(['stt', 'typed']),
  payload: z.strictObject({ turn_id: Id, language: Lang, original_transcript: Text.nullable(), corrected_transcript: NonBlank, stt: SttMeta.nullable(), translation_source_text: Text.nullable(), provenance: ProvenanceList.optional() }),
});
// B3: a finding the mechanic dismissed (DEC-58: never dropped silently).
const FindingDismissed = z.strictObject({
  ...envelope,
  type: z.literal('FINDING_DISMISSED'),
  actor: z.literal('mechanic'),
  /** DEC-301 (additive): 'stt' = dismissed by a spoken command. */
  source: z.enum(['tap', 'stt']),
  payload: z.strictObject({ turn_id: Id, finding_id: z.string().max(160), text: Text }),
});
// B3: machine translation of an item's reason (evidence and display only; never money, never approval).
const ReasonTranslated = z.strictObject({
  ...envelope,
  type: z.literal('REASON_TRANSLATED'),
  actor: z.literal('system'),
  source: z.literal('translation'),
  payload: z.strictObject({
    item_id: Id,
    item_version: z.number().int().min(1),
    source_text: Text,
    sent_text: Text,
    translated_text: Text.nullable(),
    target_language: Lang,
    status: z.enum(['ok', 'rejected', 'failed']),
    detail: z.string().max(300).nullable(),
    model: z.string().max(60),
    mode: z.string().max(30),
    latency_ms: z.number().int().nonnegative(),
    provenance: ProvenanceList.optional(),
  }),
});
const RecoveryNote = z.strictObject({
  ...envelope,
  type: z.literal('RECOVERY_NOTE'),
  actor: z.literal('system'),
  source: z.literal('system'),
  payload: z.strictObject({ kind: z.literal('partial_final_line'), detail: z.string().max(2000) }),
});

export const EventSchema = z.union([
  CaseOpened,
  ItemProposed,
  ItemEdited,
  ItemRemoved,
  ItemsSent,
  BudgetSet,
  SelectionProposedTap,
  SelectionProposedHint,
  CustomerConfirm,
  CustomerDecline,
  SpokenHint,
  ProviderFault,
  QuestionAsked,
  AnswerSent,
  RecoveryNote,
  LinkIssued,
  LinkRevoked,
  MechanicTurn,
  FindingDismissed,
  ReasonTranslated,
]);

export type EngineEvent = z.infer<typeof EventSchema>;
export type EventType = EngineEvent['type'];
export type CustomerConfirmEvent = z.infer<typeof CustomerConfirm>;
export type ItemProposedEvent = z.infer<typeof ItemProposed>;
export type SelectionProposedEvent = z.infer<typeof SelectionProposedTap> | z.infer<typeof SelectionProposedHint>;
export type ItemPayload = z.infer<typeof ItemPayload>;
export type ItemChanges = z.infer<typeof ItemChanges>;
