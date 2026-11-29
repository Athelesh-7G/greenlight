// @vitest-environment jsdom
// B8 amendment A1 (test 3): no walkthrough control emits an approval (or any decision) request. The coach is
// rendered at the confirm step (an ACTIVE selection on Deepak's phone) and every one of its buttons is pressed.
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SampleRun } from './SamplePage.tsx';

const FORBIDDEN = [/\/api\/me\/confirm/, /\/api\/me\/selection/, /\/api\/me\/budget/, /\/api\/me\/questions/, /\/findings\//, /\/send$/, /\/answers/, /\/link$/, /\/items\//];

const sel = { selection_id: 'sel-1', status: 'ACTIVE', total_paise: 57000, total_display: '₹570', items: [], deferred: [] };
const mechanic = {
  scenario_id: 'S1',
  turns: [{ turn_id: 't1' }],
  findings: [{ status: 'accepted' }],
  items: [{ state: 'SENT', key: 'brake_pad_set', unit_price_paise: 45000 }],
  questions: [{ answers: [{}] }],
  has_receipt: false,
  selection: sel,
};
const customer = { items: [{}], budget_paise: 70000, selection: sel };

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('A1: walkthrough controls never approve', () => {
  it('pressing every coach control at the confirm step sends no approval, decision or selection request', async () => {
    const calls: Array<{ url: string; method: string }> = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      calls.push({ url, method: (init?.method ?? 'GET').toUpperCase() });
      if (url.includes('/api/cases/')) return new Response(JSON.stringify({ view: mechanic }), { status: 200, headers: { 'content-type': 'application/json' } });
      if (url.endsWith('/api/me')) return new Response(JSON.stringify({ view: customer }), { status: 200, headers: { 'content-type': 'application/json' } });
      if (url.includes('/api/sample/scenarios')) return new Response(JSON.stringify({ scenarios: [{ id: 'S1', answer: { kind: 'clip' }, price_edit: { key: 'brake_pad_set', to_paise: 48000 }, customer_lines: [], texts: [], findings: {} }] }), { status: 200 });
      return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
    });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { container } = render(<SampleRun caseId="s-s1-000000000000" />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    const coach = container.querySelector('.coach')!;
    expect(coach.getAttribute('data-coach-step')).toBe('confirm');
    expect(coach.querySelector('[data-coach="real-tap-only"]')).not.toBeNull();
    expect(coach.querySelector('[data-action="do-for-me"]')).toBeNull();
    for (const b of Array.from(coach.querySelectorAll('button'))) {
      await act(async () => {
        fireEvent.click(b);
        await vi.advanceTimersByTimeAsync(800);
      });
    }
    const writes = calls.filter((c) => c.method !== 'GET');
    for (const w of writes) for (const bad of FORBIDDEN) expect(bad.test(w.url), `${w.method} ${w.url}`).toBe(false);
    vi.useRealTimers();
  });
});
