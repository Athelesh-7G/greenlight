// @vitest-environment jsdom
// Batch E (E4, E5; DEC-191, DEC-192): the Live (i) popover is placed inside the viewport (12 px margins, flips left and
// up, width min(320, 100vw - 24)) and closes on an outside pointerdown, on Escape and when another (i) opens; a tap
// inside it keeps it open. Off (the Guided demo and the keyless app) the markup is exactly the old inline one.
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { InfoTip } from './InfoTip.tsx';
import { enableLivePopovers, placePopover, POP_MARGIN, popoverWidth, resetPopoversForTest } from './popover.tsx';
import { ProvChip } from './Provenance.tsx';

const LIVE = { source: 'live' as const, label: 'Live · Mayura v1', match_label: null, voice_label: null, voice: null, takes: null, model: 'mayura:v1', mode: 'code-mixed', captured_at: null, scenario_id: null, step_id: null, stage: 'translation' as const };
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

describe('E5: dismissal (Live pages only)', () => {
  beforeEach(() => enableLivePopovers(true));
  afterEach(() => {
    cleanup();
    resetPopoversForTest();
    enableLivePopovers(false);
  });
  const openIt = async (d: HTMLDetailsElement) => {
    await act(async () => {
      d.open = true;
      fireEvent(d, new Event('toggle'));
    });
  };
  const setup = () => {
    const r = render(
      <div>
        <p data-testid="outside">Outside text</p>
        <InfoTip label="First">First note</InfoTip>
        <ProvChip p={LIVE} note="A caveat" />
      </div>,
    );
    const [a, b] = [...r.container.querySelectorAll('details')] as HTMLDetailsElement[];
    return { r, a: a!, b: b! };
  };

  it('the open body is portalled to <body> (never inside a clipping card) and placed with fixed position', async () => {
    const { r, a } = setup();
    await openIt(a);
    const pop = document.body.querySelector<HTMLElement>('.infotip-pop')!;
    expect(pop.textContent).toBe('First note');
    expect(r.container.contains(pop)).toBe(false);
    expect(pop.style.position).toBe('fixed');
    expect(pop.style.width).toMatch(/px$/);
  });
  it('a pointerdown outside closes it; a pointerdown inside the popover does not', async () => {
    const { r, a } = setup();
    await openIt(a);
    const pop = document.body.querySelector<HTMLElement>('.infotip-pop')!;
    await act(async () => {
      fireEvent.pointerDown(pop.firstElementChild!);
    });
    expect(a.open).toBe(true);
    await act(async () => {
      fireEvent.pointerDown(r.getByTestId('outside'));
      fireEvent(a, new Event('toggle'));
    });
    expect(a.open).toBe(false);
    expect(document.body.querySelector('.infotip-pop')).toBeNull();
  });
  it('Escape closes it and returns focus to its (i)', async () => {
    const { a } = setup();
    await openIt(a);
    await act(async () => {
      fireEvent.keyDown(document, { key: 'Escape' });
      fireEvent(a, new Event('toggle'));
    });
    expect(a.open).toBe(false);
    expect(document.activeElement).toBe(a.querySelector('summary'));
  });
  it('opening another (i) closes the first: only one is open', async () => {
    const { a, b } = setup();
    await openIt(a);
    await act(async () => {
      fireEvent.pointerDown(b.querySelector('summary')!);
    });
    await openIt(b);
    expect(a.open).toBe(false);
    expect(b.open).toBe(true);
    const pops = document.body.querySelectorAll('.infotip-pop');
    expect(pops).toHaveLength(1);
    expect(pops[0]!.getAttribute('data-infotip-pop')).toBe('prov');
    expect(pops[0]!.textContent).toContain('A caveat');
  });
  it('tapping the open (i) itself is left to the browser (it toggles closed), not double-handled', async () => {
    const { a } = setup();
    await openIt(a);
    await act(async () => {
      fireEvent.pointerDown(a.querySelector('summary')!);
    });
    expect(a.open).toBe(true);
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
