// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { UiLocale } from '../lib/locale.ts';
import { Banners } from './Banners.tsx';
import { ConfirmButton } from './ConfirmButton.tsx';
import { autoStep, LocaleToggle, ReviewScreen } from './CustomerApp.tsx';
import { reviewView } from './fixtures.ts';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Confirm control (FR-C9, GL-1, GL-2)', () => {
  it('is enabled only for an ACTIVE selection on a live connection, and shows the exact total', () => {
    const onConfirm = vi.fn();
    render(<ConfirmButton selection={reviewView().selection} connection="live" busy={false} onConfirm={onConfirm} />);
    const btn = screen.getByRole('button');
    expect(btn).toHaveProperty('disabled', false);
    expect(btn.textContent).toContain('Confirm ₹570');
    expect(btn.textContent).toContain('पक्का करें ₹570');
    fireEvent.click(btn);
    expect(onConfirm).toHaveBeenCalledExactlyOnceWith('sel-570', 57000);
  });

  it.each([
    ['STALE selection', reviewView({}, 'STALE').selection, 'live'],
    ['CONFIRMED selection', reviewView({}, 'CONFIRMED').selection, 'live'],
    ['no selection', null, 'live'],
    ['reconnecting', reviewView().selection, 'reconnecting'],
  ] as const)('is disabled for %s and a click sends nothing', (_name, selection, connection) => {
    const onConfirm = vi.fn();
    render(<ConfirmButton selection={selection} connection={connection} busy={false} onConfirm={onConfirm} />);
    const btn = screen.getByRole('button');
    expect(btn).toHaveProperty('disabled', true);
    fireEvent.click(btn);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('is disabled while a confirm is in flight (no double tap)', () => {
    render(<ConfirmButton selection={reviewView().selection} connection="live" busy onConfirm={vi.fn()} />);
    expect(screen.getByRole('button')).toHaveProperty('disabled', true);
  });
});

describe('banners (FR-C11, FR-C12)', () => {
  it('shows the price-changed banner in Hindi, with the English twin in the English UI', () => {
    const view = reviewView({ banners: ['price_changed', 'stale_selection'] }, 'STALE');
    const { rerender, container } = render(<Banners view={view} connection="live" locale="hi" />);
    expect(container.querySelector('[data-banner="price_changed"]')?.textContent).toContain('सेल्वम ने कीमत या विवरण बदला है। कृपया फिर से देखकर पक्का कीजिए।');
    rerender(<Banners view={view} connection="live" locale="en" />);
    expect(container.querySelector('[data-banner="price_changed"]')?.textContent).toContain('Selvam changed a price or details.');
  });
  it('shows the stale template when only the selection is stale, and Reconnecting on network loss', () => {
    const view = reviewView({ banners: ['stale_selection'] }, 'STALE');
    render(<Banners view={view} connection="reconnecting" locale="hi" />);
    expect(screen.getByText('कुछ बदल गया है। कृपया नया विवरण देखिए।')).toBeTruthy();
    expect(screen.getByText('दोबारा जुड़ रहे हैं…')).toBeTruthy();
  });
  it('a stale or re-authorisation state forces the Choose screen; ACTIVE forces Review', () => {
    expect(autoStep(reviewView())).toBe('review');
    expect(autoStep(reviewView({}, 'STALE'))).toBe('choose');
    expect(autoStep(reviewView({}, 'CONFIRMED'))).toBe('done');
  });
});

describe('UI locale is independent of the customer language (A1)', () => {
  function Harness({ onConfirm }: { onConfirm: (id: string, total: number) => void }) {
    const [locale, setLocale] = useState<UiLocale>('hi');
    return (
      <>
        <LocaleToggle locale={locale} setLocale={setLocale} />
        <ReviewScreen view={reviewView()} locale={locale} connection="live" busy={false} onConfirm={onConfirm} onChange={() => undefined} />
      </>
    );
  }

  it('toggling never calls the server and Confirm sends the identical selection_id and total in both locales', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const onConfirm = vi.fn();
    render(<Harness onConfirm={onConfirm} />);
    const confirm = () => fireEvent.click(screen.getByRole('button', { name: /Confirm ₹570/ }));
    confirm();
    fireEvent.click(screen.getByRole('button', { name: 'EN' }));
    expect(screen.getByText('Review what I heard. Tap Confirm only if the selection and amount are correct.')).toBeTruthy();
    expect(screen.getByText('मैंने जो सुना वह देखिए। चयन और रकम सही हो तभी हरा बटन दबाइए।')).toBeTruthy();
    expect(screen.getByText(/You selected: Brake pad set/)).toBeTruthy();
    confirm();
    fireEvent.click(screen.getByRole('button', { name: 'हिन्दी' }));
    confirm();
    expect(onConfirm.mock.calls).toEqual([
      ['sel-570', 57000],
      ['sel-570', 57000],
      ['sel-570', 57000],
    ]);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('the Play control always requests the selection audio (customer language), whatever the UI locale', () => {
    const play = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(HTMLMediaElement.prototype, 'play', { configurable: true, value: play });
    render(<Harness onConfirm={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'EN' }));
    fireEvent.click(screen.getByRole('button', { name: /Listen/ }));
    const audio = document.querySelector('audio')!;
    expect(audio.getAttribute('src') ?? audio.src).toContain('/api/me/selection/sel-570/audio');
    expect(audio.src).not.toMatch(/locale|lang/);
    expect(play).toHaveBeenCalledOnce();
  });
});
