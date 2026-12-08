// @vitest-environment jsdom
// Batch E (E4, DEC-191): the Live (i) popover is portalled and placed inside the viewport (12 px margins, flips left and
// up, width min(320, 100vw - 24)). Off (the Guided demo and the keyless app) the markup is exactly the old inline one.
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { InfoTip } from './InfoTip.tsx';
import { enableLivePopovers, placePopover, POP_MARGIN, popoverWidth, resetPopoversForTest } from './popover.tsx';

const icon = (left: number, top: number) => ({ left, top, right: left + 44, bottom: top + 44 });

describe('E4: placement keeps the popover inside the viewport', () => {
  const inside = (p: { left: number; top: number; width: number }, h: number, vw: number, vh: number) => p.left >= POP_MARGIN && p.left + p.width <= vw - POP_MARGIN && p.top >= POP_MARGIN && p.top + h <= vh - POP_MARGIN;
  it('width is min(320, viewport - 24)', () => {
    expect([popoverWidth(1440), popoverWidth(1280), popoverWidth(390), popoverWidth(320)]).toEqual([320, 320, 320, 296]);
  });
  for (const [vw, vh] of [
    [1280, 800],
    [1440, 900],
    [390, 844],
  ] as const) {
    it(`${vw}x${vh}: icons at the left edge, the right edge and the bottom corner all fit (flip left, flip up)`, () => {
      const left = placePopover(icon(4, 100), 120, { width: vw, height: vh });
      expect(inside(left, 120, vw, vh)).toBe(true);
      const right = placePopover(icon(vw - 50, 100), 120, { width: vw, height: vh });
      expect(inside(right, 120, vw, vh)).toBe(true);
      expect(right.left + right.width).toBeLessThanOrEqual(vw - POP_MARGIN);
      const corner = placePopover(icon(vw - 50, vh - 60), 120, { width: vw, height: vh });
      expect(inside(corner, 120, vw, vh)).toBe(true);
      expect(corner.side).toBe('above');
    });
  }
  it('opens to the right of the icon when it fits, and ends at the icon when aligned to the end', () => {
    expect(placePopover(icon(100, 100), 80, { width: 1440, height: 900 })).toMatchObject({ left: 100, top: 150, side: 'below' });
    expect(placePopover(icon(800, 100), 80, { width: 1440, height: 900 }, 'end').left).toBe(800 + 44 - 320);
  });
  it('a body taller than the viewport is capped (scrolls inside) and starts at the margin', () => {
    const p = placePopover(icon(10, 400), 5000, { width: 390, height: 844 });
    expect(p.maxHeight).toBe(844 - 2 * POP_MARGIN);
    expect(p.top).toBe(POP_MARGIN);
  });
});

describe('E4: Live popover is portalled to <body>', () => {
  beforeEach(() => enableLivePopovers(true));
  afterEach(() => {
    cleanup();
    resetPopoversForTest();
    enableLivePopovers(false);
  });
  it('the open body is portalled to <body> (never inside a clipping card) and placed with fixed position', async () => {
    const r = render(<InfoTip label="First">First note</InfoTip>);
    const a = r.container.querySelector('details')!;
    await act(async () => {
      a.open = true;
      fireEvent(a, new Event('toggle'));
    });
    const pop = document.body.querySelector<HTMLElement>('.infotip-pop')!;
    expect(pop.textContent).toBe('First note');
    expect(r.container.contains(pop)).toBe(false);
    expect(pop.style.position).toBe('fixed');
    expect(pop.style.width).toMatch(/px$/);
  });
});

describe('Guided demo and keyless app (switch off): the old inline markup, untouched', () => {
  afterEach(cleanup);
  it('the body stays inside <details>, no portal, no inline style', () => {
    enableLivePopovers(false);
    const r = render(<InfoTip label="About">Note</InfoTip>);
    expect(r.container.innerHTML).toBe('<details class="infotip infotip-start"><summary aria-label="About" title="About">' + r.container.querySelector('summary')!.innerHTML + '</summary><div class="infotip-body">Note</div></details>');
    expect(document.body.querySelector('.infotip-pop')).toBeNull();
  });
});
