// @vitest-environment jsdom
// DEC-323/324: the confirmation fingerprint on /verify (#h= full hash, #fp= short code), the chain explorer
// (metadata only), and the customer's short code and QR URL (DEC-322).
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import seed from '../../../samples/receipt-seed.json';
import { canonicalJson, webCryptoSha256 } from '../../../src/ledger/verify-core.ts';
import { fingerprintUrl, shortFingerprint } from '../customer/CustomerApp.tsx';
import { exploreChain, matchFingerprint, parseFingerprintFragment } from './verify-logic.ts';
import { VerifyPage } from './VerifyPage.tsx';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

type Line = { seq: number; prev_hash: string; event: Record<string, unknown> & { type: string }; hash: string };
type File = { format: string; receipt: Record<string, unknown>; events: Line[] };
const fresh = (): File => JSON.parse(JSON.stringify(seed)) as File;
const confirmLine = (f: File) => f.events.find((l) => l.event.type === 'CUSTOMER_CONFIRM')!;

/** Appends a correctly chained copy of an event (a later entry after the confirm), using the same hash rule. */
async function appendLater(f: File): Promise<File> {
  const last = f.events.at(-1)!;
  const event = { ...f.events[1]!.event, event_id: 'later-1', at: '2030-01-01T00:00:00.000Z' };
  const hash = await webCryptoSha256(last.hash + canonicalJson(event));
  f.events.push({ seq: last.seq + 1, prev_hash: last.hash, event, hash });
  return f;
}

const check = async (f: File) => {
  fireEvent.change(screen.getByRole('textbox'), { target: { value: JSON.stringify(f) } });
  fireEvent.click(screen.getByRole('button', { name: 'Check pasted text' }));
  await waitFor(() => expect(document.querySelector('[data-verdict]')).toBeTruthy());
};

describe('DEC-322 customer fingerprint', () => {
  it('short code is the first 8 hex in two groups; the QR URL carries the FULL hash in the fragment', () => {
    const h = 'AB12CD34' + 'e'.repeat(56);
    expect(shortFingerprint(h)).toBe('ab12 cd34');
    expect(fingerprintUrl('https://x.example', h)).toBe(`https://x.example/verify#h=${h.toLowerCase()}`);
  });
});

describe('DEC-323 fragment parsing and matching', () => {
  it('only #h=<64 hex> or #fp=<8 hex>; anything else is ignored', () => {
    const h = 'a'.repeat(64);
    expect(parseFingerprintFragment(`#h=${h}`)).toEqual({ kind: 'full', value: h });
    expect(parseFingerprintFragment('#fp=AB12CD34')).toEqual({ kind: 'short', value: 'ab12cd34' });
    for (const bad of ['', '#', '#h=abc', `#h=${h}0`, '#fp=ab12', '#fp=<script>', '#x=1']) expect(parseFingerprintFragment(bad)).toBeNull();
  });

  it('full match reports the entry; later entries do not break it; an altered earlier entry does', async () => {
    const f = await appendLater(fresh());
    const c = confirmLine(f);
    const ex = (await exploreChain(f))!;
    expect(ex.failSeq).toBeNull();
    expect(matchFingerprint(ex.lines, { kind: 'full', value: c.hash }, ex.failSeq)).toMatchObject({ kind: 'match', strength: 'full', seq: c.seq, type: 'CUSTOMER_CONFIRM', valid_up_to: true, later: f.events.length - c.seq });
    expect(matchFingerprint(ex.lines, { kind: 'short', value: c.hash.slice(0, 8) }, ex.failSeq)).toMatchObject({ kind: 'match', strength: 'short', seq: c.seq });
    expect(matchFingerprint(ex.lines, { kind: 'full', value: 'f'.repeat(64) }, ex.failSeq)).toEqual({ kind: 'no_match' });
    // an entry before the confirm altered: the stored hash still matches, but the chain fails before it
    const g = fresh();
    g.events[1]!.event["at"] = '2000-01-01T00:00:00.000Z';
    const ex2 = (await exploreChain(g))!;
    expect(ex2.failSeq).toBe(2);
    expect(matchFingerprint(ex2.lines, { kind: 'full', value: confirmLine(g).hash }, ex2.failSeq)).toMatchObject({ kind: 'match', valid_up_to: false });
  });

  it('explorer rows are metadata only, with link status per entry', async () => {
    const g = fresh();
    g.events[1]!.event["at"] = '2000-01-01T00:00:00.000Z';
    const { rows } = (await exploreChain(g))!;
    expect(Object.keys(rows[0]!).sort()).toEqual(['actor', 'at', 'hash8', 'link', 'prev8', 'seq', 'type']);
    expect(rows.map((r) => r.link)).toEqual(['ok', 'bad', ...Array(rows.length - 2).fill('unchecked')]);
    expect(rows[0]!.prev8).toBe('00000000');
    expect(rows.find((r) => r.type === 'CUSTOMER_CONFIRM')!.actor).toBe('customer');
  });
});

describe('DEC-323/324 /verify page', () => {
  it('#h= of the confirm entry: match shown with its entry; mismatch shows the red message', async () => {
    const f = await appendLater(fresh());
    const c = confirmLine(f);
    window.history.replaceState(null, '', `/verify#h=${c.hash}`);
    const { unmount } = render(<VerifyPage />);
    expect(document.querySelector('[data-fp-ref="full"]')).toBeTruthy();
    await check(f);
    await waitFor(() => expect(document.querySelector('[data-fp-match="full"]')?.getAttribute('data-fp-seq')).toBe(String(c.seq)));
    expect(screen.getByText(/(entry was|entries were) added after it/)).toBeTruthy();
    unmount();
    window.history.replaceState(null, '', `/verify#h=${'f'.repeat(64)}`);
    render(<VerifyPage />);
    await check(f);
    await waitFor(() => expect(screen.getByText('No event with this fingerprint in this record.')).toBeTruthy());
  });

  it('#fp= is labelled the weaker short code match; no fragment shows nothing extra', async () => {
    const f = fresh();
    window.history.replaceState(null, '', `/verify#fp=${confirmLine(f).hash.slice(0, 8)}`);
    const { unmount } = render(<VerifyPage />);
    await check(f);
    await waitFor(() => expect(screen.getByText(/Short code match \(weaker\)/)).toBeTruthy());
    unmount();
    window.history.replaceState(null, '', '/verify');
    render(<VerifyPage />);
    await check(f);
    expect(document.querySelector('[data-fp-ref]')).toBeNull();
    expect(document.querySelector('[data-fp-match]')).toBeNull();
  });

  it('chain explorer: collapsed table, ticks per entry; opening it asks only for the public key and says when the server does not sign', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ code: 'SIGNING_DISABLED' }), { status: 404 }));
    vi.stubGlobal('fetch', fetchMock);
    const f = fresh();
    render(<VerifyPage />);
    await check(f);
    const details = document.querySelector('[data-chain-explorer]') as HTMLDetailsElement;
    expect(details.open).toBe(false);
    expect(details.querySelectorAll('tbody tr[data-link="ok"]').length).toBe(f.events.length);
    expect(fetchMock).not.toHaveBeenCalled();
    details.open = true;
    fireEvent(details, new Event('toggle'));
    await waitFor(() => expect(screen.getByText('This server does not sign records.')).toBeTruthy());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('/api/signing-key', expect.anything());
    // metadata only: no item label or price text in the explorer
    expect(details.textContent).not.toMatch(/₹|Brake|ब्रेक/);
  });
});
