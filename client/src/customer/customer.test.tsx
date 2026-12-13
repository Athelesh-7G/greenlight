// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { UiLocale } from '../lib/locale.ts';
import { Banners } from './Banners.tsx';
import { ConfirmButton } from './ConfirmButton.tsx';
import { autoStep, ReviewScreen, stepIndex } from './CustomerApp.tsx';
import { DisplayProvider, DisplayToggle, type DisplayPref } from '../ui/bilingual.tsx';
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

describe('UI locale / B7 display preference is independent of the customer language (A1)', () => {
  // B7: the three-way display preference (हिंदी + English | हिंदी | English) replaces the हिन्दी/EN toggle.
  function Harness({ onConfirm }: { onConfirm: (id: string, total: number) => void }) {
    const [pref, setPref] = useState<DisplayPref>('native');
    const locale: UiLocale = pref === 'native' ? 'hi' : 'en';
    return (
      <DisplayProvider side="customer" pref={pref}>
        <DisplayToggle side="customer" pref={pref} onChange={setPref} />
        <ReviewScreen view={reviewView()} locale={locale} connection="live" busy={false} onConfirm={onConfirm} onChange={() => undefined} />
      </DisplayProvider>
    );
  }

  it('toggling never calls the server and Confirm sends the identical selection_id and total in both locales', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('RIFF', { status: 200 }));
    const onConfirm = vi.fn();
    render(<Harness onConfirm={onConfirm} />);
    await screen.findByRole('button', { name: /सुनिए/ }); // read-back prefetched once (B3 fix 5)
    const callsAfterMount = fetchSpy.mock.calls.length;
    const confirm = () => fireEvent.click(screen.getByRole('button', { name: /Confirm ₹570|पक्का करें ₹570/ }));
    confirm();
    fireEvent.click(screen.getByRole('radio', { name: /\+ English/ }));
    expect(screen.getByText('Review your selection. Tap Confirm only if the selection and amount are correct.')).toBeTruthy();
    expect(screen.getByText('अपना चयन देखिए। चयन और रकम सही हो तभी हरा बटन दबाइए।')).toBeTruthy();
    expect(screen.getByText(/You selected: Brake pad set/)).toBeTruthy();
    confirm();
    fireEvent.click(screen.getByRole('radio', { name: 'English' }));
    confirm();
    fireEvent.click(screen.getByRole('radio', { name: 'हिंदी' }));
    confirm();
    expect(onConfirm.mock.calls).toEqual([
      ['sel-570', 57000],
      ['sel-570', 57000],
      ['sel-570', 57000],
      ['sel-570', 57000],
    ]);
    expect(fetchSpy.mock.calls.length).toBe(callsAfterMount);
  });

  it('the Play control always requests the selection audio (customer language), whatever the UI locale', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('RIFF', { status: 200 }));
    const play = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(HTMLMediaElement.prototype, 'play', { configurable: true, value: play });
    render(<Harness onConfirm={vi.fn()} />);
    fireEvent.click(screen.getByRole('radio', { name: 'English' }));
    fireEvent.click(await screen.findByRole('button', { name: /Listen/ }));
    const audio = document.querySelector('audio')!;
    expect(audio.src).toContain('/api/me/selection/sel-570/audio');
    expect(audio.src).not.toMatch(/locale|lang/);
    expect(play).toHaveBeenCalledOnce();
  });
});

describe('Review screen states (B3 fixes 4, 5, 8)', () => {
  it('while the selection is being created the Confirm bar is visible but disabled ("Preparing…")', () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('RIFF', { status: 200 }));
    render(<ReviewScreen view={reviewView()} locale="hi" connection="live" busy={false} pending onConfirm={vi.fn()} onChange={() => undefined} />);
    const btn = document.querySelector('button.confirm') as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    expect(btn.textContent).toContain('Preparing…');
    expect(screen.getByText(/चयन तैयार हो रहा है/)).toBeTruthy();
  });
  it('a selection that came from speech shows "Review what I heard"', () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('RIFF', { status: 200 }));
    const v = reviewView();
    const speech = { ...v, selection: { ...v.selection!, basis: 'speech' as const, review_line: v.texts.review_prompt } };
    render(<ReviewScreen view={speech} locale="en" connection="live" busy={false} onConfirm={vi.fn()} onChange={() => undefined} />);
    expect(screen.getByText('Review what I heard. Tap Confirm only if the selection and amount are correct.')).toBeTruthy();
  });
  it('a slow read-back shows "Preparing audio…" and no error; a failed fetch shows Retry and the message', async () => {
    let resolve: (r: Response) => void = () => undefined;
    vi.spyOn(globalThis, 'fetch').mockReturnValueOnce(new Promise<Response>((r) => (resolve = r)));
    const { unmount } = render(<ReviewScreen view={reviewView()} locale="en" connection="live" busy={false} onConfirm={vi.fn()} onChange={() => undefined} />);
    expect(screen.getByRole('button', { name: /Preparing audio/ })).toBeTruthy();
    expect(screen.queryByText('Audio could not be loaded.')).toBeNull();
    resolve(new Response('RIFF', { status: 200 }));
    expect(await screen.findByRole('button', { name: /Listen/ })).toBeTruthy();
    expect(screen.queryByText('Audio could not be loaded.')).toBeNull();
    unmount();
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('{}', { status: 503 }));
    render(<ReviewScreen view={reviewView()} locale="en" connection="live" busy={false} onConfirm={vi.fn()} onChange={() => undefined} />);
    expect(await screen.findByRole('button', { name: /Retry/ })).toBeTruthy();
    expect(screen.getByText('Audio could not be loaded.')).toBeTruthy();
  });
});

describe('phone stepper (Findings, Ask, Choose, Confirmed; taps-and-stats Task A drops the Review circle)', () => {
  const v = reviewView();
  it('after the confirm all four circles are ticked; a voided approval goes back to Choose with Confirmed pending', () => {
    const confirmed = { ...v, selection: v.selection ? { ...v.selection, status: 'CONFIRMED' as const } : v.selection, items: v.items.map((i) => ({ ...i, state: 'APPROVED' as const })) };
    expect(stepIndex('done', confirmed)).toBe(4);
    expect(stepIndex('items', confirmed)).toBe(4);
    const reauth = { ...confirmed, items: confirmed.items.map((i, n) => (n === 0 ? { ...i, state: 'REAUTH_REQUIRED' as const } : i)) };
    expect(stepIndex('choose', reauth)).toBe(2);
    expect(stepIndex('review', reauth)).toBe(2);
    // the Review fallback screen (an ACTIVE selection) is part of Choose
    expect(stepIndex('review', v)).toBe(2);
    expect(stepIndex('choose', v)).toBe(2);
    expect(stepIndex('budget', v)).toBe(2);
    expect(stepIndex('items', { ...v, selection: null, questions: [] })).toBe(0);
  });
});

describe('one-tap Confirm on Choose (taps-and-stats Task A, GL-1, GL-2)', () => {
  const none = () => {
    const v = reviewView({}, 'STALE');
    return { ...v, selection: null };
  };
  it('shows the ticked items\' total on the Confirm button and hands back exactly that total', async () => {
    const { ChooseScreen } = await import('./CustomerApp.tsx');
    const onConfirm = vi.fn();
    const preset = { ids: ['b', 'c'], deferred: ['h'], from: 'option' as const };
    render(<ChooseScreen view={none()} locale="hi" preset={preset} go={() => undefined} connection="live" busy={false} onConfirm={onConfirm} />);
    const btn = document.querySelector('button.confirm') as HTMLButtonElement;
    expect(btn.textContent).toContain('Confirm ₹570');
    expect(btn.textContent).toContain('पक्का करें ₹570');
    expect(document.querySelector('[data-action="review"]')).toBeNull();
    fireEvent.click(btn);
    expect(onConfirm).toHaveBeenCalledExactlyOnceWith(['b', 'c'], ['h'], 'taps', 57000);
    // unticking the chain changes the shown total, and the tap sends the new one
    fireEvent.click(document.querySelectorAll('[data-action="tick-item"]')[1]!);
    expect(btn.textContent).toContain('Confirm ₹450');
    fireEvent.click(btn);
    expect(onConfirm).toHaveBeenLastCalledWith(['b'], ['h'], 'taps', 45000);
  });
  it('a choice from speech keeps "Review what I heard" with the heard items ticked', async () => {
    const { ChooseScreen } = await import('./CustomerApp.tsx');
    const onConfirm = vi.fn();
    render(<ChooseScreen view={none()} locale="en" preset={{ ids: ['b', 'c'], deferred: [], from: 'speech' }} go={() => undefined} connection="live" busy={false} onConfirm={onConfirm} />);
    expect(screen.getByText('Review what I heard. Tap Confirm only if the selection and amount are correct.')).toBeTruthy();
    fireEvent.click(document.querySelector('button.confirm')!);
    expect(onConfirm).toHaveBeenCalledExactlyOnceWith(['b', 'c'], [], 'speech', 57000);
  });
  it.each([
    ['nothing ticked', null, 'live', false],
    ['reconnecting', { ids: ['b'], deferred: [], from: 'option' as const }, 'reconnecting', false],
    ['a confirm in flight', { ids: ['b'], deferred: [], from: 'option' as const }, 'live', true],
  ] as const)('is disabled with %s and a click sends nothing', async (_n, preset, connection, busy) => {
    const { ChooseScreen } = await import('./CustomerApp.tsx');
    const onConfirm = vi.fn();
    render(<ChooseScreen view={none()} locale="hi" preset={preset} go={() => undefined} connection={connection} busy={busy} onConfirm={onConfirm} />);
    const btn = document.querySelector('button.confirm') as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    fireEvent.click(btn);
    expect(onConfirm).not.toHaveBeenCalled();
  });
  it('after a price change voids an approval, the changed item is ticked again: one tap re-approves', async () => {
    const { ChooseScreen } = await import('./CustomerApp.tsx');
    const v = reviewView({}, 'CONFIRMED');
    const reauth = { ...v, items: v.items.map((i) => (i.item_id === 'b' ? { ...i, state: 'REAUTH_REQUIRED' as const, version: 2, price_paise: 48000, unit_price_paise: 48000, price_display: '₹480' } : i.item_id === 'c' ? { ...i, state: 'APPROVED' as const, selectable: false } : { ...i, state: 'DEFERRED' as const })) };
    const onConfirm = vi.fn();
    render(<ChooseScreen view={reauth} locale="hi" preset={null} go={() => undefined} connection="live" busy={false} onConfirm={onConfirm} />);
    fireEvent.click(document.querySelector('button.confirm')!);
    expect(onConfirm).toHaveBeenCalledExactlyOnceWith(['b'], [], 'taps', 48000);
  });
});

describe('finale Phase 1 (bug 3): a reason that could not be translated is said, never hidden or faked', () => {
  it('reason_pending shows the bilingual "not available yet" line; a translated reason does not', async () => {
    const { ItemRow } = await import('./CustomerApp.tsx');
    const item = reviewView().items[0]!;
    const { container, rerender } = render(<ItemRow item={{ ...item, reason: null, reason_pending: true }} locale="hi" showReason />);
    const line = container.querySelector('[data-reason-pending]');
    expect(line?.textContent).toContain('सेल्वम का कारण अभी उपलब्ध नहीं है');
    expect(line?.textContent).toContain("Selvam's reason is not available yet");
    rerender(<ItemRow item={{ ...item, reason: null, reason_pending: false }} locale="hi" showReason />);
    expect(container.querySelector('[data-reason-pending]')).toBeNull();
  });
});

describe('finale Phase 1 (fix 6): Deepak\'s unsent question survives a refresh', () => {
  afterEach(() => {
    sessionStorage.clear();
    vi.unstubAllGlobals();
  });
  it('restores the words (intent re-read by rules only), sends with the stored command id, then clears; other cases never see it', async () => {
    const { SpeakPanel } = await import('./CustomerApp.tsx');
    const { loadDraft, saveDraft } = await import('../lib/drafts.ts');
    saveDraft('customer', 'ref-a', 'speak:ask', { text: 'ब्रेक अभी बदलना ज़रूरी है क्या?', draft_id: 'd-1', send_cmd: 'cmd-q-1' });
    const bodies: Array<{ url: string; body: Record<string, unknown> }> = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      bodies.push({ url, body: init?.body ? JSON.parse(String(init.body)) : {} });
      return new Response(JSON.stringify(url.includes('/understand') ? { intent: { kind: 'question' } } : { ok: true, duplicate: true, view: null }), { status: 200 });
    }));
    const other = render(<SpeakPanel locale="en" onSelection={() => {}} onBudget={async () => {}} scope="ref-b" />);
    expect(screen.queryByDisplayValue('ब्रेक अभी बदलना ज़रूरी है क्या?')).toBeNull();
    other.unmount();
    render(<SpeakPanel locale="en" onSelection={() => {}} onBudget={async () => {}} scope="ref-a" />);
    expect(screen.getByDisplayValue('ब्रेक अभी बदलना ज़रूरी है क्या?')).toBeTruthy();
    const send = await screen.findByRole('button', { name: /Send/ }, { timeout: 2000 });
    expect(bodies.every((b) => b.url === '/api/me/understand')).toBe(true); // restoring calls no provider
    fireEvent.click(send);
    await vi.waitFor(() => expect(bodies.some((b) => b.url === '/api/me/questions')).toBe(true));
    expect(bodies.find((b) => b.url === '/api/me/questions')!.body).toMatchObject({ command_id: 'cmd-q-1', draft_id: 'd-1' });
    await vi.waitFor(() => expect(loadDraft('customer', 'ref-a', 'speak:ask')).toBeNull());
  });
});

// Finale Phase 4 D1: Selvam's answer arrived (it was in /api/me) while Deepak's ACTIVE selection held the phone on the
// Review screen, which never drew the questions; the answer was invisible until the selection changed.
describe('finale Phase 4 D1: an answer is visible on every step the phone can be held on', () => {
  const answered = (): ReturnType<typeof reviewView> =>
    reviewView({
      questions: [
        {
          question_id: 'q-d1',
          at: '2026-12-07T10:00:00Z',
          text: 'बैटरी में क्या दिक्कत है?',
          status: 'answered',
          provenance: [],
          gloss: null,
          answers: [{ answer_id: 'a-d1', at: '2026-12-07T10:01:00Z', text: 'नहीं, नहीं, कोई बात नहीं, कुछ नहीं। लेकिन battery dead है, बस।', label: { text: 'सेल्वम का जवाब', en: "Selvam's answer" }, has_audio: false, provenance: null, gloss: null }],
        },
      ],
    });
  it('Review (forced while the selection is ACTIVE) shows the question and the answer, and the confirm bar stays', () => {
    const { container } = render(<ReviewScreen view={answered()} locale="hi" connection="live" busy={false} onConfirm={vi.fn()} onChange={() => undefined} />);
    expect(container.textContent).toContain('battery dead है');
    expect(container.textContent).toContain('बैटरी में क्या दिक्कत है?');
    // the confirm bar is still the last block of the screen (sticky at the bottom)
    expect(container.querySelector('section.screen')!.lastElementChild!.className).toContain('confirm-bar');
  });
  it('Choose (forced on a stale selection or a re-confirmation) shows the answer too', async () => {
    const { ChooseScreen } = await import('./CustomerApp.tsx');
    const { container } = render(<ChooseScreen view={answered()} locale="hi" preset={null} go={() => undefined} connection="live" busy={false} onConfirm={() => undefined} />);
    expect(container.textContent).toContain('battery dead है');
    expect(container.querySelector('section.screen')!.lastElementChild!.className).toContain('confirm-bar');
  });
  it('the Review screen without questions is unchanged (no empty block)', () => {
    const { container } = render(<ReviewScreen view={reviewView()} locale="hi" connection="live" busy={false} onConfirm={vi.fn()} onChange={() => undefined} />);
    expect(container.querySelector('#q-title')).toBeNull();
  });
});
