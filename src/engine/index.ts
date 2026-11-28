// Public surface of the consent engine (pure; see src/engine/CLAUDE.md).
export { apply, EngineInvariantError, replay } from './apply.ts';
export { budgetOptions, MAX_OPTION_ITEMS, type BudgetOption, type BudgetOptionsResult } from './budget.ts';
export { CommandSchema, type Command, type CommandType } from './commands.ts';
export { decide, recoveryNoteEvent, type DecideResult, type EngineDeps, type RejectionCode } from './decide.ts';
export { EventSchema, type CustomerConfirmEvent, type EngineEvent, type EventType } from './events.ts';
export { assertPaise, assertQty, lineTotal, MoneyError, QuantityError, sumPaise } from './money.ts';
export { normalizeForMatch, phraseInTranscript } from './phrase.ts';
export { labelFor, LANGS, parseRateCard, RateCardError, rateItem, type Lang, type RateCard, type RateItem } from './rate-card.ts';
export { initialState, isSelectable, type CaseState, type Item, type ItemState, type Selection, type SnapshotItem } from './state.ts';
export { summary, type Summary, type SummaryLine } from './summary.ts';
