// @vitest-environment jsdom
// Lane T (T5/T6, DEC-366/367): the Telugu customer screen pieces.
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { teluguTables } from '../../../src/render/telugu.ts';
import { DisplayProvider, DisplayToggle } from '../ui/bilingual.tsx';
import { TeluguDraftBanner } from './Banners.tsx';
import { ConfirmButton } from './ConfirmButton.tsx';
import { reviewView } from './fixtures.ts';
import { pair, setCustomerNative } from './strings.ts';

afterEach(() => {
  cleanup();
  setCustomerNative('hi');
});

describe('Telugu customer screen', () => {
  it('DEC-367: the draft banner shows for a Telugu case with drafts, has no close control, and never shows otherwise', () => {
    const { container, rerender } = render(<TeluguDraftBanner view={{ language: 'te', telugu_draft: true }} />);
    expect(screen.getByRole('note').textContent).toBe('Draft translation, not yet reviewed by a native speaker');
    expect(container.querySelector('button')).toBeNull();
    rerender(<TeluguDraftBanner view={{ language: 'te' }} />);
    expect(container.textContent).toBe('');
    rerender(<TeluguDraftBanner view={{ language: 'hi', telugu_draft: true }} />);
    expect(container.textContent).toBe('');
  });

  it('the display toggle mirrors the Hindi one: తెలుగు + English, తెలుగు, English', () => {
    render(<DisplayToggle side="customer" pref="both" onChange={() => {}} customerNative="te" />);
    const radios = screen.getAllByRole('radio');
    expect(radios.map((r) => r.textContent)).toEqual(['తెలుగు + EnglishEN', 'తెలుగు', 'EnglishEN']);
  });

  it('strings: a Telugu case gets the Telugu table text and English that names Telugu; no Hindi leaks', () => {
    setCustomerNative('te');
    expect(pair('confirmWord')).toEqual({ te: teluguTables().strings.entries['c.confirmWord']!.text, en: 'Confirm' });
    expect(pair('askHint').en).toBe('Ask Selvam anything. His answer comes back in Telugu.');
    // Outside the core flow: English only (no Hindi).
    expect(pair('micInsecure')).toEqual({ en: 'The microphone needs a secure (https) link.' });
  });

  it('the confirm button in a Telugu case: Telugu label from the table with the ledger amount; no Hindi', () => {
    render(
      <DisplayProvider side="customer" pref="both" customerNative="te">
        <ConfirmButton selection={reviewView().selection} connection="live" busy={false} onConfirm={() => {}} />
      </DisplayProvider>,
    );
    const btn = screen.getByRole('button');
    expect(btn.textContent).toContain(teluguTables().strings.entries['c.x_confirm_amount']!.text!.replace('{amount}', '₹570'));
    expect(btn.textContent).toContain('Confirm ₹570');
    expect(btn.textContent).not.toContain('पक्का');
  });
});
