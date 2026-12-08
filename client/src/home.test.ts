// @vitest-environment jsdom
// Batch E (E8, DEC-195): the home page's actions. On a Live server (with or without the Guided demo): "Open the Live
// garage" first; "Back to the Live garage" when this browser has an open Live case, or "Start a new case in the Live
// garage" once it is clear there is none; the Guided demo stays. The keyless app and the unknown state are unchanged.
import { describe, expect, it } from 'vitest';
import { heroCtas, type LiveState } from './Home.tsx';

const live = (sampleEnabled: boolean): LiveState => ({ kind: 'known', liveAvailable: true, mode: 'live', sampleEnabled, liveDemoUrl: null });
const keyless: LiveState = { kind: 'known', liveAvailable: false, mode: 'sample', sampleEnabled: true, liveDemoUrl: null };
const row = (c: ReturnType<typeof heroCtas>) => c.map((x) => `${x.variant}:${x.label} -> ${x.href}`);

describe('E8: home page actions', () => {
  it('keyless app (sample mode) and while checking: only "Explore the demo", as before', () => {
    expect(row(heroCtas(keyless, null))).toEqual(['primary:Explore the demo -> /sample']);
    expect(row(heroCtas(keyless, undefined))).toEqual(['primary:Explore the demo -> /sample']);
    expect(row(heroCtas({ kind: 'checking' }, undefined))).toEqual(['primary:Explore the demo -> /sample']);
  });
  it('Live + Guided demo, no open case: Open the Live garage, Start a new case, Explore the demo', () => {
    expect(row(heroCtas(live(true), null))).toEqual(['primary:Open the Live garage -> /garage', 'secondary:Start a new case in the Live garage -> /garage#new-case', 'secondary:Explore the demo -> /sample']);
  });
  it('Live without the Guided demo, no open case: the two Live actions only', () => {
    expect(row(heroCtas(live(false), null))).toEqual(['primary:Open the Live garage -> /garage', 'secondary:Start a new case in the Live garage -> /garage#new-case']);
  });
  it('Live with an open case in this browser: Back to the Live garage instead of Start a new case', () => {
    expect(row(heroCtas(live(true), '/garage/case/c9abe0ff55475a96'))).toEqual(['primary:Open the Live garage -> /garage', 'secondary:Back to the Live garage -> /garage/case/c9abe0ff55475a96', 'secondary:Explore the demo -> /sample']);
  });
  it('Live while the open case is still being checked: no "Start a new case" yet (it is not clear there is none)', () => {
    expect(row(heroCtas(live(true), undefined))).toEqual(['primary:Open the Live garage -> /garage', 'secondary:Explore the demo -> /sample']);
  });
});
