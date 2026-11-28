// B4: the isomorphic verifier gives the same answers as the server's verifyChain on every tamper fixture.
import { describe, expect, it } from 'vitest';
import { confirmTap, seededHarness, selectBrakeChain } from '../engine/test-helpers.ts';
import { buildLines, verifyChain, type LedgerLine } from './chain.ts';
import { GENESIS_HASH as NODE_GENESIS, sha256Hex } from './hash.ts';
import { GENESIS_HASH, parseChainLines, verifyChainWith, webCryptoSha256, type ChainLine } from './verify-core.ts';

const nodeSha = async (t: string) => sha256Hex(t);

function seedLines(): LedgerLine[] {
  const h = seededHarness();
  const sel = selectBrakeChain(h);
  if (!confirmTap(h, sel, 57000).ok) throw new Error('confirm failed');
  return buildLines(null, h.events);
}

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

function fixtures(): Record<string, { lines: ChainLine[]; ok: boolean; seq?: number; reason?: RegExp }> {
  const base = seedLines();
  const price = clone(base);
  const proposal = price.find((l) => l.event.type === 'ITEM_PROPOSED')!;
  (proposal.event as unknown as { payload: { item: { unit_price_paise: number } } }).payload.item.unit_price_paise = 40000;
  const deleted = clone(base).filter((l) => l.seq !== 4);
  const reordered = clone(base);
  [reordered[2], reordered[3]] = [reordered[3]!, reordered[2]!];
  const type = clone(base);
  (type[2]!.event as unknown as { type: string }).type = 'ITEM_REMOVED';
  const prev = clone(base);
  prev[5] = { ...prev[5]!, prev_hash: 'f'.repeat(64) };
  const renumbered = clone(base)
    .filter((l) => l.seq !== 4)
    .map((l, i) => ({ ...l, seq: i + 1 }));
  return {
    valid: { lines: base, ok: true },
    price: { lines: price, ok: false, seq: proposal.seq, reason: /hash mismatch/ },
    deleted_middle: { lines: deleted, ok: false, seq: 5, reason: /sequence gap: expected 4, found 5/ },
    deleted_and_renumbered: { lines: renumbered, ok: false, seq: 4, reason: /prev_hash mismatch/ },
    reordered: { lines: reordered, ok: false, seq: 4, reason: /sequence gap/ },
    event_type: { lines: type, ok: false, seq: 3, reason: /hash mismatch/ },
    prev_hash: { lines: prev, ok: false, seq: 6, reason: /prev_hash mismatch/ },
    tail_truncated: { lines: base.slice(0, -3), ok: true },
    empty: { lines: [], ok: true },
  };
}

describe('B4 verify-core (isomorphic chain check)', () => {
  it('uses the same genesis hash as the ledger', () => {
    expect(GENESIS_HASH).toBe(NODE_GENESIS);
    expect(GENESIS_HASH).toBe('0'.repeat(64));
  });

  it('WebCrypto and node:crypto produce the same SHA-256', async () => {
    for (const t of ['', 'abc', 'பிரேக் ब्रेक ₹480']) expect(await webCryptoSha256(t)).toBe(sha256Hex(t));
  });

  for (const [name, f] of Object.entries(fixtures())) {
    it(`${name}: ${f.ok ? 'VALID' : `INVALID at seq ${f.seq}`}; Node, isomorphic-Node and WebCrypto agree`, async () => {
      const server = verifyChain(f.lines as LedgerLine[]);
      const iso = await verifyChainWith(f.lines, nodeSha);
      const web = await verifyChainWith(f.lines, webCryptoSha256);
      expect(iso).toEqual(server);
      expect(web).toEqual(server);
      expect(server.ok).toBe(f.ok);
      if (!server.ok) {
        expect(server.seq).toBe(f.seq);
        expect(server.reason).toMatch(f.reason!);
      }
    });
  }

  it('tail truncation is VALID by design (the limit the receipt states)', async () => {
    const lines = seedLines();
    const r = await verifyChainWith(lines.slice(0, 5), webCryptoSha256);
    expect(r).toEqual({ ok: true, length: 5, head: lines[4]!.hash });
  });

  it('parseChainLines reports a malformed entry by position', () => {
    const lines: unknown[] = clone(seedLines());
    lines[2] = { seq: 3, prev_hash: 'x', event: {}, hash: 'y' };
    const r = parseChainLines(lines);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.seq).toBe(3);
    expect(parseChainLines('nope').ok).toBe(false);
  });
});
