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
    it('a case opened earlier in this browser changes nothing: no "Back to the Live garage", and only /api/config is fetched', async () => {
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
      expect(calls).toEqual(['/api/config']);
    });
  });
});
