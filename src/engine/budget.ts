// Budget options by code only (rule 6, GL-15): every non-empty subset of the SENT items whose total fits.
// More than MAX_OPTION_ITEMS sent items: ask the customer to narrow first (PLAN 9.5).
import { assertPaise, lineTotal, sumPaise } from './money.ts';
import type { Item } from './state.ts';

export const MAX_OPTION_ITEMS = 4;

export interface BudgetOption {
  readonly item_ids: readonly string[];
  readonly keys: readonly string[];
  readonly total_paise: number;
  readonly size: number;
}

export type BudgetOptionsResult =
  | { readonly kind: 'options'; readonly options: readonly BudgetOption[] }
  | { readonly kind: 'narrow_first'; readonly sent_count: number; readonly max: number };

export function budgetOptions(items: readonly Item[], budgetPaise: number): BudgetOptionsResult {
  const budget = assertPaise(budgetPaise, 'budget_paise');
  const sent = items.filter((i) => i.state === 'SENT');
  if (sent.length > MAX_OPTION_ITEMS) return { kind: 'narrow_first', sent_count: sent.length, max: MAX_OPTION_ITEMS };
  const options: Array<BudgetOption & { order: number }> = [];
  for (let mask = 1; mask < 1 << sent.length; mask += 1) {
    const chosen = sent.filter((_, i) => (mask & (1 << i)) !== 0);
    const total = sumPaise(chosen.map((c) => lineTotal(c.qty, c.unit_price_paise)));
    if (total <= budget) {
      options.push({ item_ids: chosen.map((c) => c.item_id), keys: chosen.map((c) => c.key), total_paise: total, size: chosen.length, order: mask });
    }
  }
  options.sort((a, b) => b.total_paise - a.total_paise || a.size - b.size || a.order - b.order);
  return { kind: 'options', options: options.map(({ order: _order, ...o }) => o) };
}
