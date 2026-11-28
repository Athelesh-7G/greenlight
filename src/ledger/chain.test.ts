import { describe, expect, it } from 'vitest';
import { seededHarness, selectBrakeChain, confirmTap } from '../engine/test-helpers.ts';
import { canonicalJson } from './canonical.ts';
import { buildLines, parseLedgerText, serializeLines, verifyChain } from './chain.ts';
import { eventHash, GENESIS_HASH, sha256Hex } from './hash.ts';
import { loadCase } from './replay.ts';

function seededLedgerText(): { text: string; eventCount: number } {
  const h = seededHarness();
  const sel = selectBrakeChain(h);
  confirmTap(h, sel, 57000);
  return { text: serializeLines(buildLines(null, h.events)), eventCount: h.events.length };
}

describe('canonical JSON', () => {
  it('sorts keys recursively and is independent of insertion order', () => {
    expect(canonicalJson({ b: 1, a: { d: [3, { z: 1, y: 2 }], c: 'x' } })).toBe('{"a":{"c":"x","d":[3,{"y":2,"z":1}]},"b":1}');
    expect(canonicalJson({ a: 1, b: 2 })).toBe(canonicalJson({ b: 2, a: 1 }));
  });
  it('omits undefined object values and refuses non-finite numbers', () => {
    expect(canonicalJson({ a: undefined, b: null })).toBe('{"b":null}');
    expect(() => canonicalJson({ a: Number.NaN })).toThrow();
    expect(() => canonicalJson({ a: Number.POSITIVE_INFINITY })).toThrow();
  });
});

describe('hash chain (GL-7)', () => {
  it('GL-7: genesis is 64 zeros and hash = sha256(prev_hash + canonical(event))', () => {
    expect(GENESIS_HASH).toBe('0'.repeat(64));
    const h = seededHarness();
    const [first] = buildLines(null, h.events);
    expect(first!.prev_hash).toBe(GENESIS_HASH);
    expect(first!.hash).toBe(sha256Hex(GENESIS_HASH + canonicalJson(h.events[0])));
    expect(first!.hash).toBe(eventHash(GENESIS_HASH, h.events[0]!));
  });
  it('GL-7: sequence is monotonic from 1 and each line links to the previous hash', () => {
    const { text, eventCount } = seededLedgerText();
    const parsed = parseLedgerText(text);
    expect(parsed.partial).toBeNull();
    expect(parsed.corruption).toBeNull();
    expect(parsed.lines.map((l) => l.seq)).toEqual(Array.from({ length: eventCount }, (_, i) => i + 1));
    expect(verifyChain(parsed.lines)).toEqual({ ok: true, length: eventCount, head: parsed.lines.at(-1)!.hash });
  });
  it('appending continues the chain from the previous line', () => {
    const h = seededHarness();
    const a = buildLines(null, h.events.slice(0, 2));
    const b = buildLines(a.at(-1)!, h.events.slice(2));
    expect(verifyChain([...a, ...b]).ok).toBe(true);
    expect(b[0]!.seq).toBe(3);
  });
});

describe('loadCase: replay and tamper detection', () => {
  it('replay of a valid ledger gives the same state as the live fold', () => {
    const h = seededHarness();
    const sel = selectBrakeChain(h);
    confirmTap(h, sel, 57000);
    const loaded = loadCase(serializeLines(buildLines(null, h.events)));
    expect(loaded.integrity).toBe('OK');
    expect(loaded.state).toEqual(h.state);
  });

  it('tampering with any single byte of the ledger (except dropping the very last newline) marks the case BROKEN', () => {
    const { text } = seededLedgerText();
    const bytes = Buffer.from(text, 'utf8');
    let checked = 0;
    for (let i = 0; i < bytes.length - 1; i += 1) {
      const copy = Buffer.from(bytes);
      copy[i] = copy[i]! ^ 0x01;
      const r = loadCase(copy.toString('utf8'));
      expect(r.integrity, `byte ${i}`).toBe('BROKEN');
      checked += 1;
    }
    expect(checked).toBe(bytes.length - 1);
  });

  it('merging the last two lines (newline flipped) is BROKEN, not recovered as a partial line', () => {
    const { text } = seededLedgerText();
    const i = text.lastIndexOf('\n', text.length - 2);
    expect(loadCase(`${text.slice(0, i)}\u000b${text.slice(i + 1)}`).integrity).toBe('BROKEN');
  });

  it('a parseable but altered final line (e.g. a changed price) is BROKEN, not "recovered"', () => {
    const { text } = seededLedgerText();
    const tampered = text.replace(/"unit_price_paise":45000(?![\s\S]*"unit_price_paise":45000)/, '"unit_price_paise":4500');
    expect(tampered).not.toBe(text);
    expect(loadCase(tampered).integrity).toBe('BROKEN');
  });

  it('an unterminated final line is reported as partial; the valid prefix replays', () => {
    const { text, eventCount } = seededLedgerText();
    const cut = text.slice(0, text.length - 25);
    const r = loadCase(cut);
    expect(r.integrity).toBe('OK');
    expect(r.partial).not.toBeNull();
    expect(r.lines).toHaveLength(eventCount - 1);
    expect(Buffer.from(cut, 'utf8').subarray(0, r.valid_bytes).toString('utf8')).toBe(`${text.split('\n').slice(0, eventCount - 1).join('\n')}\n`);
  });

  it('a corrupt line in the middle is BROKEN, never skipped', () => {
    const { text } = seededLedgerText();
    const lines = text.split('\n');
    lines[2] = '{not json';
    expect(loadCase(lines.join('\n')).integrity).toBe('BROKEN');
    expect(loadCase(text.replace('\n', '\n\n')).integrity).toBe('BROKEN');
  });

  it('removing or reordering a line is BROKEN', () => {
    const { text } = seededLedgerText();
    const lines = text.trimEnd().split('\n');
    expect(loadCase([lines[0], ...lines.slice(2)].join('\n') + '\n').integrity).toBe('BROKEN');
    expect(loadCase([lines[1], lines[0], ...lines.slice(2)].join('\n') + '\n').integrity).toBe('BROKEN');
  });
});
