// B4 Decision Receipt: content recomputed from ledger lines, approval history with voids, wording discipline.
import { describe, expect, it } from 'vitest';
import type { EngineEvent } from '../engine/events.ts';
import { confirmTap, seededHarness, selectBrakeChain, testRateCard, type Harness } from '../engine/test-helpers.ts';
import { buildLines, type LedgerLine } from '../ledger/chain.ts';
import { GENESIS_HASH } from '../ledger/verify-core.ts';
import { formatRupees } from './numbers.ts';
import {
  buildExport,
  buildReceipt,
  checkPrintedReceipt,
  DISCLAIMER,
  PRIVACY_NOTICE,
  RECEIPT_FORMAT,
  RECEIPT_TEXT,
  receiptText,
  receiptWording,
  shareText,
  whatsappUrl,
  type Receipt,
} from './receipt.ts';

const card = testRateCard();
const NOW = '2026-11-28T13:10:00.000Z'; // 18:40 IST

function seedUntilEdit(): Harness {
  const h = seededHarness();
  h.run({ command_id: h.nextCommandId(), type: 'set_budget', actor: 'customer', source: 'tap', budget_paise: 70000 });
  const sel = selectBrakeChain(h);
  const r = confirmTap(h, sel, 57000);
  if (!r.ok) throw new Error('confirm failed');
  h.run({ command_id: h.nextCommandId(), type: 'edit_item', actor: 'mechanic', source: 'typed', item_id: h.itemId('brake_pad_set'), changes: { unit_price_paise: 48000 } });
  return h;
}

function seedFull(): Harness {
  const h = seedUntilEdit();
  const [e] = h.run({ command_id: h.nextCommandId(), type: 'propose_selection', actor: 'customer', source: 'tap', item_ids: [h.itemId('brake_pad_set')] });
  if (!e || e.type !== 'SELECTION_PROPOSED' || e.payload.origin !== 'customer_tap') throw new Error('no selection');
  const r = confirmTap(h, e.payload.selection_id, 48000);
  if (!r.ok) throw new Error('re-confirm failed');
  return h;
}

const linesOf = (events: readonly EngineEvent[]): LedgerLine[] => buildLines(null, events);

describe('B4 receipt model (FR-C7, GL-5, GL-9)', () => {
  const lines = linesOf(seedFull().events);
  const r = buildReceipt(lines, card, NOW);

  it('seed: authorised items at current versions, total, budget fit, Later', () => {
    expect(r.authorised.map((l) => [l.key, l.version, l.qty, l.unit_price_paise, l.line_total_paise, l.price_source])).toEqual([
      ['brake_pad_set', 2, 1, 48000, 48000, 'mechanic_typed'],
      ['chain_set', 1, 1, 12000, 12000, 'rate_card'],
    ]);
    expect(r.authorised[0]!.names).toEqual({ en: 'Brake pad set (front)', hi: 'ब्रेक पैड सेट', ta: 'பிரேக் பேட் செட்' });
    expect(r.authorised[0]!.urgency).toBe('urgent');
    expect(r.authorised[1]!.urgency).toBeNull(); // the mechanic did not state it
    for (const l of r.authorised) {
      expect(l.selection_id).toMatch(/^id/);
      expect(l.confirmed_at).toMatch(/^2026-11-28T/);
    }
    expect(r.total_paise).toBe(60000);
    expect(r.budget).toEqual({ budget_paise: 70000, fits: true });
    expect(r.later.map((l) => l.key)).toEqual(['horn']);
    expect(r.pending).toEqual([]);
    expect(r.ledger_length).toBe(lines.length);
    expect(r.generated_at).toBe(NOW);
    expect(r.generated_at_ist).toBe('28 Nov 2026, 18:40 IST');
    expect(r.case_short_id).toBe('case-seed');
  });

  it('approval history includes the voided brake v1 with the change, then v2 (GL-3)', () => {
    expect(r.history.map((h) => [h.key, h.version, h.unit_price_paise, h.status])).toEqual([
      ['brake_pad_set', 1, 45000, 'voided'],
      ['chain_set', 1, 12000, 'current'],
      ['brake_pad_set', 2, 48000, 'current'],
    ]);
    const v1 = r.history[0]!;
    expect(v1.actor).toBe('customer');
    expect(v1.source).toBe('tap');
    expect(v1.voided).toMatchObject({ reason: 'edited', change: { kind: 'price', to_paise: 48000 } });
    expect(r.confirmations).toHaveLength(2);
    expect(r.confirmations.map((c) => [c.total_paise, c.actor, c.source])).toEqual([
      [57000, 'customer', 'tap'],
      [48000, 'customer', 'tap'],
    ]);
    const text = receiptText(r, 'en');
    expect(text).toMatch(/Brake pad set \(front\) v1 ₹450 confirmed \d\d:\d\d by customer tap, voided \d\d:\d\d when price changed to ₹480/);
    expect(text).toMatch(/Brake pad set \(front\) v2 ₹480 confirmed \d\d:\d\d by customer tap/);
  });

  it('verification block: length, head, 8-char record code, genesis, algorithm', () => {
    const head = lines.at(-1)!.hash;
    expect(r.verification).toEqual({
      ledger_length: lines.length,
      head_hash: head,
      record_code: head.slice(0, 8),
      genesis_hash: GENESIS_HASH,
      algorithm: 'sha256(prev_hash + canonical JSON of the event)',
    });
  });

  it('pending re-confirmation is listed separately and never counted (GL-5)', () => {
    const mid = buildReceipt(linesOf(seedUntilEdit().events), card, NOW);
    expect(mid.authorised.map((l) => l.key)).toEqual(['chain_set']);
    expect(mid.total_paise).toBe(12000);
    expect(mid.pending.map((l) => [l.key, l.version, l.line_total_paise])).toEqual([['brake_pad_set', 2, 48000]]);
    const en = receiptText(mid, 'en');
    expect(en).toContain('Needs confirming again (not in the total)');
    expect(en).toContain('Total ₹120');
    expect(mid.history.find((h) => h.key === 'brake_pad_set')!.status).toBe('voided');
  });

  it('hi, ta and en renderings exist, carry the disclaimer, and the en disclaimer is exact', () => {
    expect(DISCLAIMER.en).toBe(
      'This is a tamper-evident record of what the customer authorised by tapping Confirm. If an entry were changed after the fact, verification fails. Removing the most recent entries cannot be detected without an external reference. It is not a bill, an invoice, a contract or proof of payment.',
    );
    const hi = receiptText(r, 'hi');
    const ta = receiptText(r, 'ta');
    const en = receiptText(r, 'en');
    expect(hi).toMatch(/[\u0900-\u097F]/);
    expect(ta).toMatch(/[\u0B80-\u0BFF]/);
    expect(hi).toContain(DISCLAIMER.hi);
    expect(ta).toContain(DISCLAIMER.ta);
    expect(en).toContain(DISCLAIMER.en);
    expect(hi).toContain('ब्रेक पैड सेट');
    expect(ta).toContain('பிரேக் பேட் செட்');
  });

  it('share text: templates + ledger values, en and the customer language, short wa.me link', () => {
    const code = r.verification.record_code;
    expect(shareText(r, 'en')).toBe(`Greenlight record: work confirmed by tap — Brake pad set ₹480; Chain set ₹120. Total ₹600. Later: Horn. Record code ${code}.`);
    const hi = shareText(r, 'hi');
    expect(hi).toContain('ब्रेक पैड सेट ₹480');
    expect(hi).toContain('कुल ₹600');
    expect(hi).toContain(code);
    const url = whatsappUrl(r);
    expect(url.startsWith('https://wa.me/?text=')).toBe(true);
    expect(url.length).toBeLessThan(1500);
    const decoded = decodeURIComponent(url.slice('https://wa.me/?text='.length));
    expect(decoded).toContain(hi);
    expect(decoded).toContain(shareText(r, 'en'));
  });

  it('share link stays under 1,500 characters with many items and long labels', () => {
    const big: Receipt = { ...r, authorised: Array.from({ length: 10 }, (_, i) => ({ ...r.authorised[0]!, item_id: `x${i}` })) };
    expect(whatsappUrl(big).length).toBeLessThan(1500);
  });

  it('GL-9: every number in customer-visible text is a ledger value (prices, versions, times, ids, code)', () => {
    const allowed = new Set<string>();
    const add = (s: string) => allowed.add(s);
    for (const l of [...r.authorised, ...r.later, ...r.pending, ...r.declined]) {
      add(formatRupees(l.unit_price_paise));
      add(formatRupees(l.line_total_paise));
      add(`v${l.version}`);
      if (l.qty > 1) add(String(l.qty));
    }
    for (const h of r.history) {
      add(formatRupees(h.unit_price_paise));
      add(`v${h.version}`);
    }
    add(formatRupees(r.total_paise));
    add(formatRupees(r.budget!.budget_paise));
    add(r.verification.record_code);
    add(r.verification.head_hash);
    add(r.verification.genesis_hash);
    add(String(r.ledger_length));
    add(r.generated_at_ist);
    add('sha256');
    for (const s of [r.case_short_id]) add(s);
    for (const text of [receiptText(r, 'en'), receiptText(r, 'hi'), receiptText(r, 'ta'), shareText(r, 'en'), shareText(r, 'hi'), shareText(r, 'ta')]) {
      let rest = text;
      for (const a of [...allowed].sort((x, y) => y.length - x.length)) rest = rest.split(a).join('');
      rest = rest.replace(/\b\d\d:\d\d\b/g, ''); // IST times, derived from event timestamps
      rest = rest.replace(/\bid\d{4}\b/g, ''); // selection ids from the ledger
      expect(rest, text).not.toMatch(/\d/);
    }
  });

  it('forbidden wording: no legal, guarantee or ranking claims in any receipt, share or verify text', () => {
    const texts: string[] = [];
    const collect = (v: unknown): void => {
      if (typeof v === 'string') texts.push(v);
      else if (typeof v === 'function') {
        const f = v as (...a: unknown[]) => unknown;
        texts.push(String(f('X', 'Y', 'Z')));
      } else if (v && typeof v === 'object') for (const x of Object.values(v)) collect(x);
    };
    collect(RECEIPT_TEXT);
    for (const lang of ['en', 'hi', 'ta'] as const) texts.push(receiptText(r, lang), shareText(r, lang));
    const allowedSentences = [DISCLAIMER.en, PRIVACY_NOTICE.en];
    for (const raw of texts) {
      let t = raw;
      for (const s of allowedSentences) t = t.split(s).join('');
      const lower = t.toLowerCase();
      for (const bad of ['legally binding', 'legal', 'guarantee', 'prevents overcharging', 'proof of payment', 'certified', 'proof of consent', 'invoice']) {
        expect(lower, raw).not.toContain(bad);
      }
      expect(lower, raw).not.toMatch(/\bfirst\b/);
      expect(lower, raw).not.toMatch(/\bonly\b/);
    }
    // the disclaimer is the one place "proof of payment" and "invoice" appear, as a negation
    expect(DISCLAIMER.en).toContain('It is not a bill, an invoice, a contract or proof of payment.');
  });
});

describe('B4 export file (GL-13)', () => {
  const lines = linesOf(seedFull().events);
  const exp = buildExport(lines, card, NOW);

  it('has the format tag, the receipt and every full ledger line', () => {
    expect(exp.format).toBe(RECEIPT_FORMAT);
    expect(exp.format).toBe('greenlight-receipt/1');
    expect(exp.events).toHaveLength(lines.length);
    expect(exp.events[0]).toEqual(lines[0]);
    expect(exp.receipt.verification.head_hash).toBe(lines.at(-1)!.hash);
  });

  it('contains no audio, token or cookie fields anywhere', () => {
    const keys: string[] = [];
    const walk = (v: unknown): void => {
      if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) (keys.push(k), walk(x));
    };
    walk(JSON.parse(JSON.stringify(exp)));
    expect(keys.filter((k) => /audio|token|cookie|passcode|secret/i.test(k))).toEqual([]);
  });
});

describe('B4 printed summary check', () => {
  const lines = linesOf(seedFull().events);
  const printed = buildReceipt(lines, card, NOW);

  it('a matching printed receipt passes', () => {
    expect(checkPrintedReceipt(printed, lines)).toEqual({ ok: true, mismatches: [] });
  });

  it('an edited printed total is flagged while the events are untouched', () => {
    const edited = { ...printed, total_paise: 50000 };
    const res = checkPrintedReceipt(edited, lines);
    expect(res.ok).toBe(false);
    expect(res.mismatches.join(' ')).toContain('total');
  });

  it('an edited printed item price is flagged', () => {
    const edited = { ...printed, authorised: printed.authorised.map((l, i) => (i === 0 ? { ...l, unit_price_paise: 40000, line_total_paise: 40000 } : l)) };
    expect(checkPrintedReceipt(edited, lines).ok).toBe(false);
  });

  it('a printed receipt for a longer record than the file holds is flagged (tail removed)', () => {
    const res = checkPrintedReceipt(printed, lines.slice(0, -2));
    expect(res.ok).toBe(false);
    expect(res.mismatches.join(' ')).toContain('entries');
  });

  it('an unreadable printed receipt is flagged, not trusted', () => {
    expect(checkPrintedReceipt({ nonsense: true }, lines).ok).toBe(false);
  });
});

// DEC-382: the receipt's urgency line per domain and language, as given by native speakers on 11 Dec 2026. Garage
// English, Telugu and Tamil stay byte-identical; garage Hindi moves to "अर्जेंट".
describe('DEC-382: receipt urgency line, every language x both domains', () => {
  const GARAGE = { en: 'Mechanic said: urgent', hi: 'मैकेनिक ने कहा: अर्जेंट', ta: 'மெக்கானிக் சொன்னது: அவசரம்', te: 'మెకానిక్ చెప్పారు: అర్జెంట్' } as const;
  const RO = { en: 'Technician said: urgent', hi: 'टेक्नीशियन ने कहा: अर्जेंट', ta: 'டெக்னீஷியன் சொன்னார்: அவசரம்', te: 'టెక్నీషియన్ చెప్పారు: అర్జెంట్' } as const;
  const r = buildReceipt(linesOf(seedFull().events), card, NOW);
  const asRo: Receipt = { ...r, case_id: `ro-${r.case_id}` };
  it('wording and the rendered receipt', () => {
    for (const lang of ['en', 'hi', 'ta', 'te'] as const) {
      expect(receiptWording(lang, r.case_id).urgent, `garage ${lang}`).toBe(GARAGE[lang]);
      expect(RECEIPT_TEXT[lang].urgent, `base ${lang}`).toBe(GARAGE[lang]);
      expect(receiptWording(lang, asRo.case_id).urgent, `ro ${lang}`).toBe(RO[lang]);
      expect(receiptText(r, lang), `garage text ${lang}`).toContain(`; ${GARAGE[lang]}; `);
      expect(receiptText(asRo, lang), `ro text ${lang}`).toContain(`; ${RO[lang]}; `);
      expect(receiptText(asRo, lang)).not.toContain(GARAGE[lang]);
    }
  });
  it('the Hindi garage receipt and chip no longer say ज़रूरी', () => {
    expect(receiptText(r, 'hi')).not.toContain('ज़रूरी');
    expect(receiptWording('hi', r.case_id).urgent).not.toContain('ज़रूरी');
  });
  it('an RO receipt changes only the vehicle noun and the urgency line', () => {
    const g = receiptWording('hi', r.case_id) as unknown as Record<string, unknown>;
    const o = receiptWording('hi', asRo.case_id) as unknown as Record<string, unknown>;
    expect(Object.keys(o).filter((k) => o[k] !== g[k]).sort()).toEqual(['urgent', 'vehicle']);
  });
});
