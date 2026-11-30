// @vitest-environment jsdom
// B4 /verify: the browser verifier (WebCrypto) on the committed seed record and on every tamper; the page renders
// VALID, the printed-summary check, and the tampering demo failing.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import seed from '../../../samples/receipt-seed.json';
import { verifyRecord, tamperOnePrice, plainReason } from './verify-logic.ts';
import { VerifyPage } from './VerifyPage.tsx';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

type Line = { seq: number; prev_hash: string; event: Record<string, unknown> & { type: string }; hash: string };
type File = { format: string; receipt: Record<string, unknown> & { total_paise: number }; events: Line[] };
const fresh = (): File => JSON.parse(JSON.stringify(seed)) as File;

describe('B4 browser verifier (WebCrypto) on the seed record', () => {
  it('the committed seed verifies VALID and its printed summary matches', async () => {
    const r = await verifyRecord(fresh());
    expect(r.kind).toBe('valid');
    if (r.kind !== 'valid') return;
    expect(r.length).toBe(seed.events.length);
    expect(r.head).toBe(seed.receipt.verification.head_hash);
    expect(r.printed).toEqual({ ok: true, mismatches: [] });
    expect(r.receipt?.total_paise).toBe(60000);
    expect(r.receipt?.history.map((h) => [h.key, h.version, h.status])).toEqual([
      ['brake_pad_set', 1, 'voided'],
      ['chain_set', 1, 'current'],
      ['brake_pad_set', 2, 'current'],
    ]);
  });

  const cases: [string, (f: File) => void, number, RegExp][] = [
    ['changed price', (f) => (((f.events[1]!.event['payload'] as { item: { unit_price_paise: number } }).item.unit_price_paise = 40000), undefined), 2, /hash mismatch/],
    ['deleted middle line', (f) => void f.events.splice(4, 1), 6, /sequence gap: expected 5, found 6/],
    ['reordered lines', (f) => void ([f.events[2], f.events[3]] = [f.events[3]!, f.events[2]!]), 4, /sequence gap/],
    ['changed event type', (f) => void (f.events[5]!.event.type = 'ITEM_REMOVED'), 6, /hash mismatch/],
    ['edited prev_hash', (f) => void (f.events[7]!.prev_hash = 'a'.repeat(64)), 8, /prev_hash mismatch/],
  ];
  for (const [name, mutate, seq, reason] of cases) {
    it(`${name}: INVALID at seq ${seq}`, async () => {
      const f = fresh();
      mutate(f);
      const r = await verifyRecord(f);
      expect(r.kind).toBe('invalid');
      if (r.kind === 'invalid') {
        expect(r.seq).toBe(seq);
        expect(r.reason).toMatch(reason);
        expect(r.plain).toContain(`${seq}`);
      }
    });
  }

  it('tail truncation is VALID by design; the printed receipt (an external reference) then disagrees', async () => {
    const f = fresh();
    f.events = f.events.slice(0, -2);
    const r = await verifyRecord(f);
    expect(r.kind).toBe('valid');
    if (r.kind === 'valid') {
      expect(r.printed.ok).toBe(false);
      expect(r.printed.mismatches.join(' ')).toContain('number of entries');
    }
  });

  it('an edited printed total with untouched events: VALID chain, "printed summary does not match"', async () => {
    const f = fresh();
    f.receipt.total_paise = 50000;
    const r = await verifyRecord(f);
    expect(r.kind).toBe('valid');
    if (r.kind === 'valid') {
      expect(r.printed.ok).toBe(false);
      expect(r.printed.mismatches.join(' ')).toMatch(/total differs \(printed ₹500, record ₹600\)/);
    }
  });

  it('tamperOnePrice edits one proposed price in a copy; the original is untouched', async () => {
    const f = fresh();
    const t = tamperOnePrice(f)!;
    expect(t.seq).toBe(2);
    expect([t.from_paise, t.to_paise]).toEqual([45000, 40000]);
    expect(f.events[1]!.event).toEqual(seed.events[1]!.event);
    expect((await verifyRecord(t.file)).kind).toBe('invalid');
  });

  it('a non-record file is unreadable, not VALID', async () => {
    expect((await verifyRecord({ hello: 1 })).kind).toBe('unreadable');
    expect((await verifyRecord(null)).kind).toBe('unreadable');
    expect(plainReason(3, 'hash mismatch at seq 3')).toBe('Entry 3 was changed after it was recorded.');
  });
});

describe('B4 /verify page', () => {
  it('loads the sample, shows VALID and the match, then the tampering demo shows INVALID; limits line present', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(seed), { status: 200, headers: { 'content-type': 'application/json' } })));
    render(<VerifyPage />);
    expect(screen.getByText(/removing the most recent entries, unless you compare the fingerprint/i)).toBeTruthy();
    expect(screen.getByText(/whether anything was paid/i)).toBeTruthy();
    expect(screen.getByRole('heading', { name: /^Checked$/ })).toBeTruthy();
    expect(screen.getByRole('heading', { name: /^Not checked$/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Load the sample record' }));
    await waitFor(() => expect(document.querySelector('[data-verdict="VALID"]')).toBeTruthy());
    expect(fetch).toHaveBeenCalledWith('/samples/receipt-seed.json', expect.anything());
    expect(document.querySelector('[data-printed="match"]')).toBeTruthy();
    expect(screen.getByText('Recomputed from the entries')).toBeTruthy();
    expect(screen.getAllByText('₹600').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Try tampering' }));
    await waitFor(() => expect(document.querySelector('[data-verdict="INVALID"]')).toBeTruthy());
    expect(screen.getByText('Entry 2 was changed after it was recorded.')).toBeTruthy();
    expect(document.querySelector('[data-tamper="on"]')?.textContent).toMatch(/₹450 to ₹400/);
    fireEvent.click(screen.getByRole('button', { name: 'Undo tampering' }));
    await waitFor(() => expect(document.querySelector('[data-verdict="VALID"]')).toBeTruthy());
    // the check itself made no request beyond the static sample
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('pasted text with an edited printed total is flagged', async () => {
    const f = fresh();
    f.receipt.total_paise = 50000;
    render(<VerifyPage />);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: JSON.stringify(f) } });
    fireEvent.click(screen.getByRole('button', { name: 'Check pasted text' }));
    await waitFor(() => expect(document.querySelector('[data-printed="mismatch"]')).toBeTruthy());
    expect(screen.getByText('Printed summary does not match the record.')).toBeTruthy();
  });

  it('B9: ?code= from a receipt is compared with the checked file (match and mismatch)', async () => {
    const f = fresh();
    const code = String((f.receipt as unknown as { verification: { record_code: string } }).verification.record_code);
    try {
      window.history.replaceState(null, '', `/verify?code=${code}`);
      const { unmount } = render(<VerifyPage />);
      expect(document.querySelector(`[data-expected-code="${code}"]`)).toBeTruthy();
      fireEvent.change(screen.getByRole('textbox'), { target: { value: JSON.stringify(f) } });
      fireEvent.click(screen.getByRole('button', { name: 'Check pasted text' }));
      await waitFor(() => expect(document.querySelector('[data-code-match="yes"]')).toBeTruthy());
      unmount();
      const other = code === '00000000' ? '11111111' : '00000000';
      window.history.replaceState(null, '', `/verify?code=${other}`);
      render(<VerifyPage />);
      fireEvent.change(screen.getByRole('textbox'), { target: { value: JSON.stringify(f) } });
      fireEvent.click(screen.getByRole('button', { name: 'Check pasted text' }));
      await waitFor(() => expect(document.querySelector('[data-code-match="no"]')).toBeTruthy());
      // the verdict itself is still computed from the file
      expect(document.querySelector('[data-verdict="VALID"]')).toBeTruthy();
    } finally {
      window.history.replaceState(null, '', '/');
    }
  });

  it('B9: a malformed ?code= is ignored', () => {
    try {
      window.history.replaceState(null, '', '/verify?code=<script>');
      render(<VerifyPage />);
      expect(document.querySelector('[data-expected-code]')).toBeNull();
    } finally {
      window.history.replaceState(null, '', '/');
    }
  });
});
