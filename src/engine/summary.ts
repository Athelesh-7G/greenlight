// Authorised-work summary (rule 9, GL-5): APPROVED items at their current versions, and the total of those only.
// REAUTH_REQUIRED items are listed as pending and never counted.
import { lineTotal, sumPaise } from './money.ts';
import type { CaseState, Item } from './state.ts';

export interface SummaryLine {
  readonly item_id: string;
  readonly key: string;
  readonly label: string;
  readonly version: number;
  readonly qty: number;
  readonly unit_price_paise: number;
  readonly line_total_paise: number;
  readonly selection_id: string | null;
  readonly confirm_event_id: string | null;
}

export interface Summary {
  readonly approved: readonly SummaryLine[];
  readonly pending_reauth: readonly SummaryLine[];
  readonly deferred: readonly SummaryLine[];
  readonly declined: readonly SummaryLine[];
  readonly total_paise: number;
}

function line(item: Item): SummaryLine {
  return {
    item_id: item.item_id,
    key: item.key,
    label: item.label,
    version: item.version,
    qty: item.qty,
    unit_price_paise: item.unit_price_paise,
    line_total_paise: lineTotal(item.qty, item.unit_price_paise),
    selection_id: item.approval?.selection_id ?? null,
    confirm_event_id: item.approval?.confirm_event_id ?? null,
  };
}

export function summary(state: CaseState): Summary {
  const items = state.item_order.map((id) => state.items[id]).filter((i): i is Item => i !== undefined);
  const approved = items.filter((i) => i.state === 'APPROVED').map(line);
  return {
    approved,
    pending_reauth: items.filter((i) => i.state === 'REAUTH_REQUIRED').map(line),
    deferred: items.filter((i) => i.state === 'DEFERRED').map(line),
    declined: items.filter((i) => i.state === 'DECLINED').map(line),
    total_paise: sumPaise(approved.map((l) => l.line_total_paise)),
  };
}
