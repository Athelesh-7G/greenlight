import { createHash } from 'node:crypto';
import { canonicalJson } from './canonical.ts';

export const GENESIS_HASH = '0'.repeat(64);

export function sha256Hex(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

/** hash = sha256(prev_hash + canonical JSON of the event). */
export function eventHash(prevHash: string, event: unknown): string {
  return sha256Hex(prevHash + canonicalJson(event));
}
