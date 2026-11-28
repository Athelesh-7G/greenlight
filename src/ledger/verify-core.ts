// Isomorphic chain verification (B4). No Node or DOM imports: the SHA-256 function is injected, so the same code runs
// on the server (node:crypto) and in the browser on /verify (WebCrypto). Results and reason strings are identical to
// chain.ts verifyChain, which a test checks on the same fixtures.
import { z } from 'zod';
import { canonicalJson } from './canonical.ts';

export { canonicalJson };

export const GENESIS_HASH = '0'.repeat(64);
export const CHAIN_ALGORITHM = 'sha256(prev_hash + canonical JSON of the event)';

const Hex64 = z.string().regex(/^[0-9a-f]{64}$/);
export const LedgerLineShape = z.strictObject({
  seq: z.number().int().min(1),
  prev_hash: Hex64,
  event: z.record(z.string(), z.unknown()),
  hash: Hex64,
});

export interface ChainLine {
  readonly seq: number;
  readonly prev_hash: string;
  readonly event: unknown;
  readonly hash: string;
}

export type Sha256Hex = (text: string) => Promise<string>;

export type ChainCheck = { readonly ok: true; readonly length: number; readonly head: string } | { readonly ok: false; readonly seq: number; readonly reason: string };

/** Verifies sequence numbers, links and hashes of every line, stopping at the earliest failure. */
export async function verifyChainWith(lines: readonly ChainLine[], sha256: Sha256Hex): Promise<ChainCheck> {
  let prevHash = GENESIS_HASH;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!;
    if (line.seq !== i + 1) return { ok: false, seq: line.seq, reason: `sequence gap: expected ${i + 1}, found ${line.seq}` };
    if (line.prev_hash !== prevHash) return { ok: false, seq: line.seq, reason: `prev_hash mismatch at seq ${line.seq}` };
    let canonical: string;
    try {
      canonical = canonicalJson(line.event);
    } catch {
      return { ok: false, seq: line.seq, reason: `event at seq ${line.seq} cannot be hashed` };
    }
    const expected = await sha256(prevHash + canonical);
    if (expected !== line.hash) return { ok: false, seq: line.seq, reason: `hash mismatch at seq ${line.seq}` };
    prevHash = line.hash;
  }
  return { ok: true, length: lines.length, head: prevHash };
}

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** WebCrypto SHA-256 (browsers; also globalThis.crypto in Node 24). */
export const webCryptoSha256: Sha256Hex = async (text) => toHex(await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));

/** Parses lines one by one; a bad line shape is reported at its position (seq = index + 1). */
export function parseChainLines(input: unknown): { ok: true; lines: ChainLine[] } | { ok: false; seq: number; reason: string } {
  if (!Array.isArray(input)) return { ok: false, seq: 0, reason: 'events must be a list of ledger lines' };
  const lines: ChainLine[] = [];
  for (let i = 0; i < input.length; i += 1) {
    const r = LedgerLineShape.safeParse(input[i]);
    if (!r.success) return { ok: false, seq: i + 1, reason: `entry ${i + 1} is not a ledger line (${r.error.issues[0]?.path.join('.') || 'shape'}: ${r.error.issues[0]?.message ?? 'invalid'})` };
    lines.push(r.data);
  }
  return { ok: true, lines };
}
