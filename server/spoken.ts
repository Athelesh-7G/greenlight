// B6: the exact texts the customer side can speak, in one place, so routes (which synthesize them) and views (which
// say whether audio exists for them, e.g. a recorded Bulbul file in Sample mode) always agree.
import type { RateCard } from '../src/engine/rate-card.ts';
import type { CaseState, Item, Selection } from '../src/engine/state.ts';
import { itemLine, readback } from '../src/render/templates.ts';

export function itemSpeech(state: CaseState, item: Item, card: RateCard): string {
  const lang = state.customer_language;
  const reason = state.reasons[item.item_id];
  return `${itemLine(lang, item, card).spoken}।${reason?.status === 'ok' && reason.translated_text && reason.target_language === lang ? ` ${reason.translated_text}` : ''}`;
}

export function readbackSpeech(state: CaseState, sel: Selection, card: RateCard): string {
  return readback(state.customer_language, sel, card).spoken;
}
