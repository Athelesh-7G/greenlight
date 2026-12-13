// @vitest-environment jsdom
// Batch G (G1, DEC-200; was F2, DEC-198): the home page's actions. On a Live server: "Open the live garage" (no "Start a
// new case", no "Back to the Live garage", no open-case check), with "Go to the guided demo" beside it only when the Guided
// demo is enabled. The keyless app and the unknown state are unchanged.
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { heroCtas, Home, type LiveState } from './Home.tsx';

const live = (sampleEnabled: boolean): LiveState => ({ kind: 'known', liveAvailable: true, mode: 'live', sampleEnabled, liveDemoUrl: null });
const keyless: LiveState = { kind: 'known', liveAvailable: false, mode: 'sample', sampleEnabled: true, liveDemoUrl: null };
const row = (c: ReturnType<typeof heroCtas>) => c.map((x) => `${x.variant}:${x.label} -> ${x.href}`);

describe('F2: home page actions', () => {
  it('keyless app (sample mode) and while checking: only "Go to the guided demo", as before', () => {
    expect(row(heroCtas(keyless))).toEqual(['primary:Go to the guided demo -> /sample']);
    expect(row(heroCtas({ kind: 'checking' }))).toEqual(['primary:Go to the guided demo -> /sample']);
  });
  it('Live + Guided demo: Open the live garage, then Go to the guided demo', () => {
    expect(row(heroCtas(live(true)))).toEqual(['primary:Open the live garage -> /garage', 'secondary:Go to the guided demo -> /sample']);
  });
  it('Live without the Guided demo (GL_SAMPLE_ENABLED unset): only Open the live garage, no Guided button (it would 404)', () => {
    expect(row(heroCtas(live(false)))).toEqual(['primary:Open the live garage -> /garage']);
  });

  describe('rendered home on a Live server', () => {
    afterEach(() => {
      cleanup();
      vi.unstubAllGlobals();
      window.localStorage.clear();
    });
    it('a case opened earlier in this browser changes nothing: no "Back to the Live garage", and only /api/config (and the static sample record) is fetched', async () => {
      window.localStorage.setItem('gl-live-case', 'c9abe0ff55475a96');
      const calls: string[] = [];
      vi.stubGlobal(
        'fetch',
        vi.fn(async (u: string) => {
          calls.push(String(u));
          return new Response(JSON.stringify({ liveAvailable: true, mode: 'live', sampleEnabled: true, liveDemoUrl: null }), { status: 200, headers: { 'content-type': 'application/json' } });
        }),
      );
      const r = render(<Home initialLive={true} />);
      await vi.waitFor(() => expect(r.container.querySelector('[data-action="open-sample"]')).not.toBeNull());
      const labels = [...r.container.querySelectorAll('.hero-ctas a')].map((a) => a.textContent);
      expect(labels).toEqual(['Open the live garage', 'Go to the guided demo', 'See how it works']);
      expect(r.container.textContent).not.toContain('Start a new case');
      expect(r.container.textContent).not.toContain('Back to the Live garage');
      // guide-heroes-open (DEC-405): plus the static sample record for the "Recorded demo job" card; still no case check.
      expect([...calls].sort()).toEqual(['/api/config', '/samples/receipt-seed.json']);
    });
  });
});

describe('guide-heroes-open: home sections (DEC-405, DEC-406)', () => {
  it('hands-free counts come from the voice registry logic (scripts/voice-share.ts uses the same functions)', async () => {
    const { voiceShareTotals } = await import('./lib/voice/voice-share.ts');
    const { HandsFreeSection } = await import('./home-sections.tsx');
    const t = voiceShareTotals();
    const r = render(<HandsFreeSection />);
    expect(r.container.querySelector('[data-voice-count]')?.getAttribute('data-voice-count')).toBe(`${t['voice-run']}/${t.steps}`);
    expect(r.container.querySelectorAll('[data-share]')).toHaveLength(t.steps);
    expect(r.container.querySelectorAll('[data-share="tap-only"]')).toHaveLength(t['tap-only']);
    cleanup();
  });
  it('the demo job card is caseStats over the sample record, and the mini receipt matches that record', async () => {
    const fs = await import('node:fs');
    const rec = JSON.parse(fs.readFileSync('samples/receipt-seed.json', 'utf8')) as { events: { event: unknown }[]; receipt: { total_paise: number; authorised: { line_total_paise: number; names: { en: string } }[]; later: { line_total_paise: number; names: { en: string } }[] } };
    const { jobCardFrom } = await import('./home-sections.tsx');
    const { caseStats } = await import('../../src/render/case-stats.ts');
    const card = jobCardFrom(rec);
    expect(card.stats).toEqual(caseStats(rec.events));
    expect(card.entries).toBe(rec.events.length);
    expect(card.totalPaise).toBe(rec.receipt.total_paise);
    // The static mini receipt on the home page shows exactly these values.
    const home = fs.readFileSync('client/src/Home.tsx', 'utf8');
    for (const a of [...rec.receipt.authorised, ...rec.receipt.later]) {
      expect(home).toContain(a.names.en);
      expect(home).toContain(`₹${a.line_total_paise / 100}`);
    }
    expect(home).toContain(`₹${rec.receipt.total_paise / 100}`);
  });
  it('business figures are derived from the stated assumptions and labelled as estimates', async () => {
    const bm = await import('./business-model.ts');
    const [g, ro, tr] = bm.WEDGES;
    expect([bm.costPerMonth(g!), bm.costPerMonth(ro!), bm.costPerMonth(tr!)]).toEqual([217, 543, 87]);
    expect([bm.marginPct(g!), bm.marginPct(ro!), bm.marginPct(tr!)]).toEqual([56.5, 45.6, 56.3]);
    expect([bm.crore(bm.revenuePerYear(g!)), bm.crore(bm.revenuePerYear(ro!)), bm.crore(bm.revenuePerYear(tr!))]).toEqual([299.4, 38, 238.8]);
    expect(bm.totalCrore()).toBe(576.2);
    expect(bm.onePercentGaragesCrore()).toBe(3);
    expect(bm.twoWheelersCrore()).toBe(24);
    const { BusinessSection } = await import('./home-sections.tsx');
    const r = render(<BusinessSection />);
    expect(r.container.textContent).toContain('Estimates, not results.');
    expect(r.container.textContent).not.toMatch(/\bWispr\b|\bpilot(s)? (with|at)\b|\bour (users|customers)\b/i);
    expect(r.container.querySelectorAll('svg [data-bar]')).toHaveLength(3);
    cleanup();
  });
});
