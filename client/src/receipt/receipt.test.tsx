// @vitest-environment jsdom
// B4 receipt screen: renders the seed receipt in Hindi with the English twin and for the garage in English with Tamil
// names; actions present; the privacy notice appears before download; the share link is short; print CSS exists.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import seed from '../../../samples/receipt-seed.json';
import { DISCLAIMER, PRIVACY_NOTICE, whatsappUrl, type Receipt } from '../../../src/render/receipt.ts';
import { ReceiptView } from './ReceiptView.tsx';

afterEach(cleanup);
const receipt = seed.receipt as unknown as Receipt;

describe('B4 ReceiptView', () => {
  it('customer: Hindi with English twin, total, Later, history with the voided v1, disclaimer, collapsed details', () => {
    render(<ReceiptView receipt={receipt} primary="hi" twin="en" actions={{ downloadUrl: '/api/me/receipt.json' }} />);
    expect(screen.getByText('पक्का किया गया काम')).toBeTruthy();
    expect(screen.getByText('Confirmed work')).toBeTruthy();
    expect(screen.getAllByText('₹600').length).toBeGreaterThan(0);
    expect(screen.getAllByText('ब्रेक पैड सेट').length).toBeGreaterThan(0);
    expect(screen.getByText(/हॉर्न/)).toBeTruthy();
    const voided = document.querySelector('.history li.voided');
    expect(voided?.textContent).toMatch(/₹450/);
    expect(voided?.textContent).toMatch(/₹480/);
    expect(screen.getByText(DISCLAIMER.hi)).toBeTruthy();
    expect(screen.getByText(DISCLAIMER.en)).toBeTruthy();
    expect(screen.getByText('इस रिकॉर्ड को कोई भी /verify पर जाँच सकता है')).toBeTruthy();
    // "hash" stays inside the collapsed Technical details
    const main = document.querySelector('.receipt')!.cloneNode(true) as HTMLElement;
    main.querySelectorAll('details, .print-only').forEach((n) => n.remove());
    expect(main.textContent).not.toMatch(/hash|हैश/i);
    expect(document.querySelector('details summary')?.textContent).toMatch(/तकनीकी जानकारी/);
  });

  it('actions: WhatsApp link under 1,500 chars, print, copy, verify link, notice before download', () => {
    render(<ReceiptView receipt={receipt} primary="hi" twin="en" actions={{ downloadUrl: '/api/me/receipt.json' }} />);
    const wa = screen.getByRole('link', { name: /WhatsApp/ }) as HTMLAnchorElement;
    expect(wa.href.startsWith('https://wa.me/?text=')).toBe(true);
    expect(wa.href.length).toBeLessThan(1500);
    expect(wa.href).toBe(whatsappUrl(receipt));
    expect(screen.getByRole('button', { name: /प्रिंट करें या PDF/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /सारांश कॉपी करें/ })).toBeTruthy();
    expect((screen.getByRole('link', { name: /जाँच करें/ }) as HTMLAnchorElement).getAttribute('href')).toBe('/verify');
    expect(screen.queryByText(PRIVACY_NOTICE.en)).toBeNull();
    fireEvent.click(document.querySelector('[data-action="download"]')!);
    expect(screen.getByText(PRIVACY_NOTICE.hi)).toBeTruthy();
    expect(screen.getByText(PRIVACY_NOTICE.en)).toBeTruthy();
    expect(document.querySelector('[data-action="download-now"]')).toBeTruthy();
  });

  it('garage: English with Tamil names; an updated record names the customer and lists the voided approval', () => {
    const pending: Receipt = {
      ...receipt,
      authorised: receipt.authorised.filter((l) => l.key === 'chain_set'),
      pending: receipt.authorised.filter((l) => l.key === 'brake_pad_set'),
      history: receipt.history.slice(0, 2),
      total_paise: 12000,
    };
    render(<ReceiptView receipt={pending} primary="en" extraName="ta" actions={{ downloadUrl: '/x.json' }} />);
    expect(screen.getByText('Updated record: Deepak needs to confirm again')).toBeTruthy();
    expect(document.querySelector('.banner li.voided')?.textContent).toMatch(/Brake pad set \(front\) v1 ₹450.*voided .* when price changed to ₹480/);
    expect(screen.getAllByText(/பிரேக் பேட் செட்/).length).toBeGreaterThan(0);
    expect(screen.getByText('Needs confirming again (not in the total)')).toBeTruthy();
    expect(screen.getAllByText('₹120').length).toBeGreaterThan(0);
  });

  it('B9: sealed band: "Record sealed", approval by the customer\'s own confirm tap, fingerprint with copy and a prefilled /verify link, short note', () => {
    render(<ReceiptView receipt={receipt} primary="hi" twin="en" actions={{ downloadUrl: '/x.json' }} />);
    const band = document.querySelector('[data-receipt="sealed"]')!;
    expect(band).toBeTruthy();
    expect(band.textContent).toMatch(/रिकॉर्ड सील हुआ/);
    expect(band.textContent).toMatch(/Record sealed/);
    expect(band.textContent).toMatch(/Approved by the customer's own confirm tap/);
    expect(band.textContent).toMatch(/A tamper-evident record of what was approved\. Not a bill or a contract\./);
    const code = receipt.verification.record_code;
    expect(band.querySelector(`[data-fingerprint="${code}"]`)?.textContent).toBe(code);
    expect(band.querySelector('[data-action="verify-fingerprint"]')?.getAttribute('href')).toBe(`/verify?code=${code}`);
    expect(band.querySelector('[data-action="copy-fingerprint"]')).toBeTruthy();
  });

  it('B9: no sealed band while an item waits to be confirmed again, or before anything is confirmed', () => {
    const pending: Receipt = { ...receipt, pending: receipt.authorised.slice(0, 1), authorised: receipt.authorised.slice(1) };
    const { unmount } = render(<ReceiptView receipt={pending} primary="en" />);
    expect(document.querySelector('[data-receipt="sealed"]')).toBeNull();
    unmount();
    render(<ReceiptView receipt={{ ...receipt, authorised: [], pending: [] }} primary="en" />);
    expect(document.querySelector('[data-receipt="sealed"]')).toBeNull();
  });

  it('print stylesheet: A4, black on white, controls hidden', () => {
    const css = readFileSync('client/src/styles.css', 'utf8');
    const print = css.slice(css.indexOf('@media print'));
    expect(print).toMatch(/size: A4/);
    expect(print).toMatch(/background: #fff !important/);
    expect(print).toMatch(/color: #000 !important/);
    expect(print).toMatch(/button,[\s\S]*display: none !important/);
  });

  it('DEC-236: an ro- case names its subject "Water purifier" (receiptWording); a garage case keeps "Vehicle"', () => {
    const ro: Receipt = { ...receipt, case_id: 'ro-0123456789abcde', vehicle_label: 'Kitchen RO' };
    render(<ReceiptView receipt={ro} primary="en" />);
    expect(document.body.textContent).toContain('Water purifier Kitchen RO');
    cleanup();
    render(<ReceiptView receipt={{ ...receipt, vehicle_label: 'Bike' }} primary="en" />);
    expect(document.body.textContent).toContain('Vehicle Bike');
  });
});
