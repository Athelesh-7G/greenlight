// Reads and validates config/rate-card.json (the engine itself never touches the filesystem).
import { readFileSync } from 'node:fs';
import { parseRateCard, type RateCard } from '../engine/rate-card.ts';

export function loadRateCardFile(file = 'config/rate-card.json'): RateCard {
  return parseRateCard(JSON.parse(readFileSync(file, 'utf8')) as unknown);
}
