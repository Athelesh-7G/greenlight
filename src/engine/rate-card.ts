// Rate card schema (config/rate-card.json). Parsing is pure; reading the file happens outside the engine.
import { z } from 'zod';
import { normalizeForMatch } from './phrase.ts';

export const LANGS = ['hi', 'ta', 'en'] as const;
export type Lang = (typeof LANGS)[number];

const RateItemSchema = z.strictObject({
  key: z.string().regex(/^[a-z][a-z0-9_]{1,40}$/),
  labels: z.strictObject({ en: z.string().min(1), hi: z.string().min(1), ta: z.string().min(1) }),
  unit_price_paise: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  aliases: z.array(z.string().min(1)).min(1),
  /** Hindi (and Latin) forms a customer may say; used by the customer intent parser (B3). */
  aliases_hi: z.array(z.string().min(1)).optional(),
});

const RateCardSchema = z.strictObject({
  label: z.literal('illustrative prices'),
  note: z.string(),
  currency: z.literal('INR'),
  items: z.array(RateItemSchema).min(1),
});

export type RateItem = z.infer<typeof RateItemSchema>;
export type RateCard = z.infer<typeof RateCardSchema>;

export class RateCardError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RateCardError';
  }
}

export function parseRateCard(input: unknown): RateCard {
  const parsed = RateCardSchema.safeParse(input);
  if (!parsed.success) throw new RateCardError(`invalid rate card: ${parsed.error.message}`);
  const keys = new Set<string>();
  const aliases = new Map<string, string>();
  for (const item of parsed.data.items) {
    if (keys.has(item.key)) throw new RateCardError(`duplicate key ${item.key}`);
    keys.add(item.key);
    for (const a of item.aliases) {
      const n = normalizeForMatch(a);
      const owner = aliases.get(n);
      if (owner && owner !== item.key) throw new RateCardError(`alias "${a}" is used by ${owner} and ${item.key}`);
      aliases.set(n, item.key);
    }
    for (const a of item.aliases_hi ?? []) {
      const n = `hi:${normalizeForMatch(a)}`;
      const owner = aliases.get(n);
      if (owner && owner !== item.key) throw new RateCardError(`Hindi alias "${a}" is used by ${owner} and ${item.key}`);
      aliases.set(n, item.key);
    }
  }
  return parsed.data;
}

export function rateItem(card: RateCard, key: string): RateItem | undefined {
  return card.items.find((i) => i.key === key);
}

export function labelFor(card: RateCard, key: string, lang: Lang): string {
  const item = rateItem(card, key);
  if (!item) throw new RateCardError(`unknown rate-card key ${key}`);
  return item.labels[lang];
}
