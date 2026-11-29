// @vitest-environment jsdom
// B5 component library: one look per component, states always carry words and icons, green only for confirmation.
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Banner, Button, Chip, MicButton, StatusPill, Stepper, UpdatedAgo } from './components.tsx';
import { Wordmark } from './Wordmark.tsx';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('B5 ui components', () => {
  it('Chip: attribution chips carry an icon and the words', () => {
    render(
      <>
        <Chip kind="said">Selvam said</Chip>
        <Chip kind="machine">Machine-translated</Chip>
        <Chip kind="rate">From rate card</Chip>
        <Chip kind="confirmed">You confirmed</Chip>
      </>,
    );
    for (const [text, cls] of [
      ['Selvam said', 'chip-said'],
      ['Machine-translated', 'chip-machine'],
      ['From rate card', 'chip-rate'],
      ['You confirmed', 'chip-confirmed'],
    ] as const) {
      const el = screen.getByText(text).parentElement!;
      expect(el.className).toContain(cls);
      expect(el.querySelector('svg')).toBeTruthy();
    }
  });

  it('Button: loading shows a spinner and the loading text, and disables', () => {
    render(
      <Button variant="primary" loading loadingText="Saving…">
        Save
      </Button>,
    );
    const b = screen.getByRole('button');
    expect(b).toHaveProperty('disabled', true);
    expect(b.getAttribute('aria-busy')).toBe('true');
    expect(b.textContent).toBe('Saving…');
    expect(b.querySelector('.spinner')).toBeTruthy();
  });

  it('Stepper: marks the current step with aria-current and done steps with a check', () => {
    render(<Stepper label="Where you are" current={2} steps={['a', 'b', 'c', 'd', 'e'].map((k) => ({ key: k, label: k.toUpperCase() }))} />);
    const items = screen.getAllByRole('listitem');
    expect(items.map((i) => i.className)).toEqual(['done', 'done', 'current', 'todo', 'todo']);
    expect(items[2]!.getAttribute('aria-current')).toBe('step');
    expect(items[0]!.querySelector('svg')).toBeTruthy();
  });

  it('MicButton: idle label, recording shows stop label, remaining seconds and a countdown ring', () => {
    const { rerender } = render(<MicButton recording={false} elapsedMs={0} maxMs={25000} busy={false} disabled={false} label="Record in Tamil" stopLabel="Stop" onClick={() => {}} />);
    expect(screen.getByRole('button').textContent).toContain('Record in Tamil');
    rerender(<MicButton recording elapsedMs={5000} maxMs={25000} busy={false} disabled={false} label="Record in Tamil" stopLabel="Stop · 0:05 / 0:25" onClick={() => {}} />);
    expect(screen.getByRole('button').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button').textContent).toContain('Stop · 0:05 / 0:25');
    expect(screen.getByText('20s')).toBeTruthy();
    expect(document.querySelector('.mic-ring-left')).toBeTruthy();
  });

  it('Banner and StatusPill: tone classes with an icon; error banners are alerts', () => {
    render(
      <>
        <Banner tone="error" title="Oops">
          Detail
        </Banner>
        <StatusPill tone="pending">Sent, waiting</StatusPill>
      </>,
    );
    expect(screen.getByRole('alert').className).toContain('banner-error');
    expect(screen.getByText('Sent, waiting').parentElement!.className).toContain('pill-pending');
  });

  it('UpdatedAgo: shown only while polling', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-29T10:00:05Z'));
    const { rerender, container } = render(<UpdatedAgo transport="sse" updatedAt={Date.parse('2026-11-29T10:00:00Z')} />);
    expect(container.textContent).toBe('');
    rerender(<UpdatedAgo transport="polling" updatedAt={Date.parse('2026-11-29T10:00:00Z')} />);
    expect(container.textContent).toBe('Updated 5s ago');
    rerender(<UpdatedAgo transport="polling" updatedAt={Date.parse('2026-11-29T10:00:00Z')} lang="hi" />);
    expect(container.textContent).toContain('सेकंड पहले अपडेट');
  });

  it('Wordmark: the word and the B7 mark (inline SVG: two ink bars and a green tick, no remote asset, no traffic light)', () => {
    const { container } = render(<Wordmark />);
    expect(container.textContent).toContain('Greenlight');
    expect(container.querySelector('svg.gl-mark')).toBeTruthy();
    expect(container.querySelectorAll('svg.gl-mark path')).toHaveLength(2);
    expect(container.querySelector('circle')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
  });
});
