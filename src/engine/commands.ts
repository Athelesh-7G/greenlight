// Command schemas: what callers (server, scripts) may ask the engine to do. Validated at runtime by decide().
// There is no command that sets an item state; the only path to APPROVED is customer_confirm with source 'tap'.
import { z } from 'zod';
import { ProvenanceList } from './provenance.ts';

export const CommandId = z.string().regex(/^[A-Za-z0-9_:-]{1,128}$/, 'command_id: 1-128 chars of A-Z a-z 0-9 _ : -');
const ItemId = z.string().min(1).max(128);
const CaseId = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const Num = z.number();
const Text = z.string().max(4000);
const NonBlank = z.string().trim().min(1).max(4000);
const Urgency = z.enum(['urgent', 'can_wait', 'unspecified']);
const LangField = z.string().max(16).nullable();

const base = { command_id: CommandId, case_id: CaseId.optional() };

const OpenCase = z.strictObject({
  ...base,
  type: z.literal('open_case'),
  actor: z.literal('mechanic'),
  source: z.enum(['tap', 'typed']),
  case_id: CaseId,
  garage_name: z.string().max(200).optional(),
  vehicle_label: z.string().trim().min(1).max(80).optional(),
  /** Language of translated content and spoken audio for the customer (default hi). */
  customer_language: z.enum(['hi', 'en', 'ta', 'te']).optional(),
  customer_name: z.string().trim().min(1).max(60).optional(),
  customer_name_ta: z.string().trim().min(1).max(60).optional(),
});
// Customer-link bookkeeping (B2). The token itself never enters the ledger; only a random link id does.
const IssueLink = z.strictObject({ ...base, type: z.literal('issue_link'), actor: z.literal('mechanic'), source: z.literal('tap'), link_id: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/) });
const RevokeLink = z.strictObject({ ...base, type: z.literal('revoke_link'), actor: z.literal('mechanic'), source: z.literal('tap') });

const ProposeItem = z.strictObject({
  ...base,
  type: z.literal('propose_item'),
  actor: z.literal('mechanic'),
  /** tap/typed: the mechanic's own hand. stt/llm/rules: derived from the transcript by machine. */
  source: z.enum(['tap', 'typed', 'stt', 'llm', 'rules']),
  key: z.string().min(1).max(64),
  qty: Num,
  /** Only allowed when the mechanic types or taps it (price_source = mechanic_override). */
  unit_price_paise: Num.optional(),
  item_origin: z.enum(['transcript', 'mechanic_manual']),
  source_phrase: Text.optional(),
  corrected_transcript: Text.optional(),
  original_transcript: Text.optional(),
  urgency: Urgency,
  urgency_source_phrase: Text.optional(),
  /** DEC-300 (additive): the MECHANIC_TURN holding the spoken command whose words contain urgency_source_phrase; source must be 'stt'. */
  urgency_turn_id: z.string().regex(/^[A-Za-z0-9_.:-]{1,128}$/).optional(),
  provider: z.string().max(200).optional(),
  turn_id: z.string().regex(/^[A-Za-z0-9_.:-]{1,128}$/).optional(),
  finding_id: z.string().max(160).optional(),
});

const EditItem = z.strictObject({
  ...base,
  type: z.literal('edit_item'),
  actor: z.literal('mechanic'),
  source: z.enum(['tap', 'typed', 'stt', 'llm', 'rules']),
  item_id: ItemId,
  expected_version: Num.optional(),
  changes: z.strictObject({
    qty: Num.optional(),
    unit_price_paise: Num.optional(),
    key: z.string().min(1).max(64).optional(),
    urgency: Urgency.optional(),
    urgency_source_phrase: Text.optional(),
    /** DEC-300 (additive): see ProposeItem.urgency_turn_id. */
    urgency_turn_id: z.string().regex(/^[A-Za-z0-9_.:-]{1,128}$/).optional(),
    source_phrase: Text.optional(),
  }),
  corrected_transcript: Text.optional(),
  provider: z.string().max(200).optional(),
});

const RemoveItem = z.strictObject({ ...base, type: z.literal('remove_item'), actor: z.literal('mechanic'), source: z.enum(['tap', 'typed', 'stt']), item_id: ItemId, expected_version: Num.optional() });
const SendItems = z.strictObject({ ...base, type: z.literal('send_items'), actor: z.literal('mechanic'), source: z.literal('tap'), item_ids: z.array(ItemId).optional() });
const SetBudget = z.strictObject({ ...base, type: z.literal('set_budget'), actor: z.enum(['customer', 'mechanic']), source: z.enum(['tap', 'typed', 'stt', 'rules']), budget_paise: Num, provider: z.string().max(200).optional() });
const ProposeSelection = z.strictObject({
  ...base,
  type: z.literal('propose_selection'),
  actor: z.literal('customer'),
  source: z.literal('tap'),
  item_ids: z.array(ItemId),
  deferred_item_ids: z.array(ItemId).optional(),
  /** Still a tap; `speech` only records that the choice was first shown from speech (review wording). */
  basis: z.enum(['taps', 'speech']).optional(),
});
const CustomerConfirm = z.strictObject({
  ...base,
  type: z.literal('customer_confirm'),
  actor: z.literal('customer'),
  source: z.literal('tap'),
  /** What the customer's screen showed when they tapped. */
  expected_selection_id: z.string().min(1).max(128),
  expected_total_paise: Num,
});
const CustomerDecline = z.strictObject({ ...base, type: z.literal('customer_decline'), actor: z.literal('customer'), source: z.literal('tap'), item_ids: z.array(ItemId).min(1) });
const SpokenHint = z.strictObject({
  ...base,
  type: z.literal('spoken_hint'),
  actor: z.literal('customer'),
  source: z.literal('stt'),
  provider: z.string().min(1).max(200),
  language: LangField,
  transcript: Text,
  hint: z.enum(['yes', 'no', 'unclear']),
  proposed_item_ids: z.array(ItemId).optional(),
  proposed_deferred_item_ids: z.array(ItemId).optional(),
});
const ProviderFault = z.strictObject({
  ...base,
  type: z.literal('provider_fault'),
  actor: z.literal('system'),
  source: z.literal('system'),
  provider: z.string().min(1).max(200),
  stage: z.string().min(1).max(40),
  status: z.number().int().nullable(),
  message: z.string().max(1000),
});
const AskQuestion = z.strictObject({
  ...base,
  type: z.literal('ask_question'),
  actor: z.literal('customer'),
  source: z.enum(['typed', 'stt']),
  language: LangField,
  text: NonBlank,
  provider: z.string().max(200).optional(),
  original_transcript: Text.optional(),
  translated_text: z.string().max(4000).nullable().optional(),
  target_language: z.enum(['hi', 'ta', 'en', 'te']).optional(),
  translation_status: z.enum(['ok', 'rejected', 'failed']).optional(),
  /** B6 (additive, evidence only): recorded or live origin of the STT and translation results. */
  provenance: ProvenanceList.optional(),
});
const SendAnswer = z.strictObject({
  ...base,
  type: z.literal('send_answer'),
  actor: z.literal('mechanic'),
  source: z.enum(['typed', 'stt']),
  language: LangField,
  /** The mechanic's own corrected transcript (Tamil); GL-18. */
  corrected_text: NonBlank,
  translated_text: NonBlank,
  target_language: z.enum(['hi', 'ta', 'en', 'te']),
  translation_label: z.literal('machine_translated'),
  provider: z.string().max(200).optional(),
  question_id: z.string().max(128).optional(),
  original_transcript: Text.optional(),
  /** B5 (additive, evidence only): the preview's meaning gate result; "override" = Selvam tapped "I checked it, send anyway". */
  meaning_check: z.strictObject({ status: z.enum(['passed', 'override']), issues: z.array(z.enum(['inversion', 'urgency_lost', 'later_lost', 'item_lost', 'item_renamed', 'back_inversion', 'back_urgency_lost'])).max(10) }).optional(),
  provenance: ProvenanceList.optional(),
});
const SttMeta = z.strictObject({ model: z.string().max(60), mode: z.string().max(30), latency_ms: z.number().int().nonnegative(), detected_language: z.string().max(16).nullable() });
const RecordTurn = z.strictObject({
  ...base,
  type: z.literal('record_turn'),
  actor: z.literal('mechanic'),
  source: z.enum(['stt', 'typed']),
  turn_id: z.string().regex(/^[A-Za-z0-9_.:-]{1,128}$/),
  /** DEC-386 (additive): the mechanic's language for this turn; absent = 'ta' (every turn recorded before). */
  language: z.enum(['ta', 'hi']).optional(),
  original_transcript: Text.optional(),
  corrected_transcript: NonBlank,
  stt: SttMeta.optional(),
  translation_source_text: Text.optional(),
  provider: z.string().max(200).optional(),
  provenance: ProvenanceList.optional(),
});
const DismissFinding = z.strictObject({ ...base, type: z.literal('dismiss_finding'), actor: z.literal('mechanic'), source: z.enum(['tap', 'stt']), turn_id: z.string().max(128), finding_id: z.string().max(160), text: Text });
const RecordReasonTranslation = z.strictObject({
  ...base,
  type: z.literal('record_reason_translation'),
  actor: z.literal('system'),
  source: z.literal('translation'),
  item_id: ItemId,
  source_text: Text,
  sent_text: Text,
  translated_text: z.string().max(4000).nullable(),
  target_language: z.enum(['hi', 'ta', 'en', 'te']),
  status: z.enum(['ok', 'rejected', 'failed']),
  detail: z.string().max(300).nullable(),
  model: z.string().max(60),
  mode: z.string().max(30),
  latency_ms: z.number().int().nonnegative(),
  provider: z.string().max(200).optional(),
  provenance: ProvenanceList.optional(),
});

export const CommandSchema = z.discriminatedUnion('type', [
  OpenCase,
  ProposeItem,
  EditItem,
  RemoveItem,
  SendItems,
  SetBudget,
  ProposeSelection,
  CustomerConfirm,
  CustomerDecline,
  SpokenHint,
  ProviderFault,
  AskQuestion,
  SendAnswer,
  IssueLink,
  RevokeLink,
  RecordTurn,
  DismissFinding,
  RecordReasonTranslation,
]);

export type Command = z.infer<typeof CommandSchema>;
export type CommandType = Command['type'];
