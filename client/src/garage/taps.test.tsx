// @vitest-environment jsdom
// taps-and-stats Task C (WhatsApp share) and Task D (the numbers card shows only measured or recorded figures).
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { whatsAppShareUrl } from './GarageApp.tsx';
import { JobNumbers } from './JobNumbers.tsx';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Send on WhatsApp (Task C)', () => {
  it('wa.me with a short English message, the garage name and the link, URL-encoded', () => {
    const link = 'https://x.onrender.com/c/abc_DEF-123';
    expect(whatsAppShareUrl(link, 'Selvam Two Wheeler Works')).toBe(`https://wa.me/?text=${encodeURIComponent(`Your repair details from Selvam Two Wheeler Works: ${link}`)}`);
    expect(decodeURIComponent(whatsAppShareUrl(link, null).split('text=')[1]!)).toBe(`Your repair details from the garage: ${link}`);
    expect(decodeURIComponent(whatsAppShareUrl(link, '  ').split('text=')[1]!)).toBe(`Your repair details from the garage: ${link}`);
  });
});

describe('This job in numbers (Task D)', () => {
  it('shows the ledger figures and "not measured yet" for round trips this device has not measured', async () => {
    const stats = { accept_to_confirm_ms: 125_000, sources: { stt: 3, tap: 7, typed: 0, rules: 2 }, questions_asked: 1, questions_answered: 1, approvals_voided: 1, reconfirmed: 1, confirms: 2, garage_name: null };
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ stats }), { status: 200, headers: { 'content-type': 'application/json' } }));
    const { container } = render(<JobNumbers caseId="c1" revision={3} />);
    expect(await screen.findByText('Measured on this case')).toBeTruthy();
    const stat = (k: string) => container.querySelector(`[data-stat="${k}"]`)?.textContent ?? '';
    expect(stat('accept-to-confirm')).toBe('02:05');
    expect(stat('sources')).toBe('spoken 3 · tap 7 · tap on a speech finding 2');
    expect(stat('questions')).toBe('1 asked · 1 answered');
    expect(stat('voided')).toBe('1 voided · 1 re-confirmed');
    expect(stat('timings')).toContain('speech-to-text not measured yet');
    expect(stat('timings')).toContain('Confirm not measured yet');
    expect(container.textContent).not.toMatch(/cost|paise|₹/i);
  });
});
