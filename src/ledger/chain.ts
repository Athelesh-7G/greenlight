// Ledger lines: {seq, prev_hash, event, hash}, one canonical JSON object per line (JSONL).
import { z } from 'zod';
import type { EngineEvent } from '../engine/events.ts';
import { canonicalJson } from './canonical.ts';
import { eventHash, GENESIS_HASH } from './hash.ts';

const Hex64 = z.string().regex(/^[0-9a-f]{64}$/);
export const LedgerLineSchema = z.strictObject({
  seq: z.number().int().min(1),
  prev_hash: Hex64,
  event: z.record(z.string(), z.unknown()),
  hash: Hex64,
});

export interface LedgerLine {
  readonly seq: number;
  readonly prev_hash: string;
  readonly event: EngineEvent;
  readonly hash: string;
}

export function buildLines(prev: Pick<LedgerLine, 'seq' | 'hash'> | null, events: readonly EngineEvent[]): LedgerLine[] {
  const out: LedgerLine[] = [];
  let seq = prev?.seq ?? 0;
  let prevHash = prev?.hash ?? GENESIS_HASH;
  for (const event of events) {
    seq += 1;
    const hash = eventHash(prevHash, event);
    out.push({ seq, prev_hash: prevHash, event, hash });
    prevHash = hash;
  }
  return out;
}

export function serializeLines(lines: readonly LedgerLine[]): string {
  return lines.map((l) => `${canonicalJson(l)}\n`).join('');
}

export interface ParsedLedger {
  readonly lines: LedgerLine[];
  /** An unterminated final line (a torn write), set aside for recovery. */
  readonly partial: string | null;
  /** First terminated line that does not parse: the ledger is broken. */
  readonly corruption: { readonly line_no: number; readonly reason: string } | null;
  /** Byte length of the valid prefix (where a partial final line starts). */
  readonly valid_bytes: number;
}

function parseLine(text: string): LedgerLine | string {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return 'not JSON';
  }
  const r = LedgerLineSchema.safeParse(json);
  if (!r.success) return `bad line shape: ${r.error.issues[0]?.message ?? 'invalid'}`;
  return r.data as unknown as LedgerLine;
}

export function parseLedgerText(text: string): ParsedLedger {
  const segments = text.split('\n');
  const tail = segments.pop() ?? ''; // '' when the text ends with a newline
  const lines: LedgerLine[] = [];
  let validBytes = 0;
  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i]!;
    const parsed = parseLine(seg);
    if (typeof parsed === 'string') {
      // A terminated line was fully written by an earlier, acknowledged append; if it no longer parses, the
      // ledger was corrupted or tampered with. Only an unterminated tail can come from a crash (DEC-29).
      return { lines, partial: null, corruption: { line_no: i + 1, reason: parsed }, valid_bytes: validBytes };
    }
    lines.push(parsed);
    validBytes += Buffer.byteLength(seg, 'utf8') + 1;
  }
  return { lines, partial: tail === '' ? null : tail, corruption: null, valid_bytes: validBytes };
}

export type ChainCheck = { readonly ok: true; readonly length: number; readonly head: string } | { readonly ok: false; readonly seq: number; readonly reason: string };

/** Verifies sequence numbers, links and hashes of every line. */
export function verifyChain(lines: readonly LedgerLine[]): ChainCheck {
  let prevHash = GENESIS_HASH;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!;
    if (line.seq !== i + 1) return { ok: false, seq: line.seq, reason: `sequence gap: expected ${i + 1}, found ${line.seq}` };
    if (line.prev_hash !== prevHash) return { ok: false, seq: line.seq, reason: `prev_hash mismatch at seq ${line.seq}` };
    let expected: string;
    try {
      expected = eventHash(prevHash, line.event);
    } catch {
      return { ok: false, seq: line.seq, reason: `event at seq ${line.seq} cannot be hashed` };
    }
    if (expected !== line.hash) return { ok: false, seq: line.seq, reason: `hash mismatch at seq ${line.seq}` };
    prevHash = line.hash;
  }
  return { ok: true, length: lines.length, head: prevHash };
}
