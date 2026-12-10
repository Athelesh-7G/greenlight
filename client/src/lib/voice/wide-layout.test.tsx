// @vitest-environment jsdom
// DEC-309: the wide layout (>= 1100 px, the workspace breakpoint) keeps the voice controls exactly as before the
// mobile change: the expandable "Voice N" panel, the state chip and the labelled mic pill. This snapshot was written
// against the pre-DEC-309 component and must not change.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SpeechSource } from './listener.ts';
import { ContinuousVoice } from './VoiceLayer.tsx';
import { bottomBarOffset, NARROW_QUERY, toastResult } from './MobileVoice.tsx';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const src: SpeechSource = { start: async () => {}, pause: async () => {}, resume: async () => {}, flush: async () => {}, destroy: async () => {} };
const wideMedia = () => vi.stubGlobal('matchMedia', (q: string) => ({ matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {} }));

describe('DEC-309: wide voice layout unchanged', () => {
  it('off, debug box on: same markup as before', () => {
    wideMedia();
    const { container } = render(<ContinuousVoice side="customer" source={async () => src} debug />);
    expect(container.innerHTML).toMatchSnapshot();
  });
  it('listening: same markup as before', async () => {
    wideMedia();
    const { container } = render(<ContinuousVoice side="mechanic" source={async () => src} />);
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: /Start listening/ })));
    expect(container.innerHTML).toMatchSnapshot();
  });
});

describe('DEC-309: narrow voice layout', () => {
  const narrowMedia = () => vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === NARROW_QUERY, media: q, addEventListener: () => {}, removeEventListener: () => {} }));
  it('one round icon-only mic, no "Voice N" bar; history button only with entries or the debug box', async () => {
    narrowMedia();
    const { container } = render(<ContinuousVoice side="customer" source={async () => src} />);
    expect(container.querySelector('[data-voice="feed-toggle"]')).toBeNull();
    expect(container.querySelector('.voice-panel')).toBeNull();
    const mic = screen.getByRole('button', { name: 'Start listening' });
    expect(mic.className).toBe('voice-fab');
    expect(mic.textContent).toBe('');
    expect(container.querySelector('[data-voice="history"]')).toBeNull();
    expect(document.documentElement.classList.contains('gl-voice-narrow')).toBe(true);
    await act(async () => void fireEvent.click(mic));
    expect(screen.getByRole('button', { name: 'Stop listening' }).className).toBe('voice-fab on');
  });
  it('the debug box lives in a closed-by-default bottom sheet with a close button', async () => {
    narrowMedia();
    const { container } = render(<ContinuousVoice side="mechanic" source={async () => src} debug />);
    expect(container.querySelector('[data-voice="sheet"]')).toBeNull();
    await act(async () => void fireEvent.click(container.querySelector('[data-voice="history"]')!));
    const sheet = container.querySelector('[data-voice="sheet"]')!;
    expect(sheet.querySelector('[data-voice="debug-text"]')).not.toBeNull();
    expect(sheet.querySelector('[data-voice="feed-toggle"]')).toBeNull();
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Close' })));
    expect(container.querySelector('[data-voice="sheet"]')).toBeNull();
  });
  it('toast wording: note, Tap <button>, Doing <action>', () => {
    const e = { id: 'e', at: 0, heard: 'x', undoable: false };
    expect(toastResult({ ...e, note: 'Not understood', actions: [] })).toBe('Not understood');
    expect(toastResult({ ...e, actions: [{ id: 'a', label: 'Tap Confirm', status: 'needs-tap' }] })).toBe('Tap Confirm');
    expect(toastResult({ ...e, actions: [{ id: 'a', label: 'Next', status: 'running' }, { id: 'b', label: 'Back', status: 'queued' }] })).toBe('Doing: Next (+1)');
  });
  it('bottom bar offset: the visible part of [data-gl-bottom-bar] from the viewport bottom, 0 when none', () => {
    document.body.innerHTML = '';
    expect(bottomBarOffset(document, 844)).toBe(0);
    const bar = document.createElement('div');
    bar.setAttribute('data-gl-bottom-bar', '');
    bar.getBoundingClientRect = () => ({ top: 764, bottom: 844, height: 80, left: 0, right: 390, width: 390, x: 0, y: 764, toJSON: () => ({}) });
    document.body.append(bar);
    expect(bottomBarOffset(document, 844)).toBe(80);
    bar.remove();
  });
});
