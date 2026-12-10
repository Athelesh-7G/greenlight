// Price-sanity note (mechanic only, render time, never stored): catches the classic typo (₹4,500 typed for a ₹450
// rate-card part). Integer paise only. A note appears when the item's unit price is at least 3x the case's rate-card
// price, or at most a third of it. It never blocks anything and never reaches the customer, the receipt or the ledger.
export const PRICE_SANITY_FACTOR = 3;

export interface PriceSanity {
  readonly card_paise: number;
  readonly set_paise: number;
}

/** null = no note (no card price for this item, a zero card price, or a price within range). */
export function priceSanity(unitPricePaise: number, cardPaise: number | null | undefined): PriceSanity | null {
  if (cardPaise === null || cardPaise === undefined || !Number.isSafeInteger(cardPaise) || cardPaise <= 0) return null;
  if (!Number.isSafeInteger(unitPricePaise) || unitPricePaise < 0) return null;
  const high = unitPricePaise >= PRICE_SANITY_FACTOR * cardPaise;
  const low = unitPricePaise * PRICE_SANITY_FACTOR <= cardPaise;
  return high || low ? { card_paise: cardPaise, set_paise: unitPricePaise } : null;
}
