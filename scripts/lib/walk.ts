// B8: drive the guided walkthrough like a judge, for scripts (sample-check, fresh-clone runs). Real trusted mouse
// events inside the panes for the judge's own decisions; "Do this step for me" only where the coach offers it.
import { sleep, type Page } from './cdp.ts';

// DEC-378: the RO scene's panes are Murugan's workspace and Priya's phone (one scene runs at a time).
export const FRAME: Record<string, string> = { garage: 'iframe[title^="Selvam"], iframe[title^="Murugan"]', customer: 'iframe[title^="Deepak"], iframe[title^="Priya"]', verify: 'iframe[title^="Verify"]' };
export type Pane = 'garage' | 'customer' | 'verify';
export const inPane = (pane: Pane, body: string) => `(() => { const f = document.querySelector(${JSON.stringify(FRAME[pane])}); const d = f && f.contentDocument; if (!d || !d.body) return null; /* B10: a pane's CSS px -> the page's visual px (CSS zoom on the demo page) */ const z = (fr) => fr.contentWindow.devicePixelRatio / window.devicePixelRatio; return (${body}); })()`;
export const paneHas = (p: Page, pane: Pane, sel: string) => p.eval<boolean>(inPane(pane, `!![...d.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.getClientRects().length && !e.disabled)`)).then((x) => !!x);
export const paneText = (p: Page, pane: Pane) => p.eval<string>(inPane(pane, 'd.body.innerText')).then((t) => t ?? '');

/** Waits up to `ms` for a visible, enabled match in a pane (the coach can be a moment ahead of the pane's render). */
export async function waitHas(p: Page, pane: Pane, sel: string, ms = 6000): Promise<boolean> {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (await paneHas(p, pane, sel)) return true;
    await sleep(250);
  }
  return false;
}

/** A REAL click (trusted mouse events) on the first visible, enabled match; fails if something covers its centre. */
export async function tap(p: Page, pane: Pane | null, sel: string, label = sel): Promise<void> {
  const find = (scroll: boolean) =>
    pane
      ? inPane(pane, `(() => { const el = [...d.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.getClientRects().length && !e.disabled); if (!el) return null; ${scroll ? "el.scrollIntoView({ block: 'center', behavior: 'instant' });" : ''} const r = el.getBoundingClientRect(); if (${scroll} && (r.top < 0 || r.bottom > f.clientHeight)) { d.scrollingElement.scrollTo({ top: Math.max(0, d.scrollingElement.scrollTop + r.top - f.clientHeight / 2), behavior: 'instant' }); } const q = el.getBoundingClientRect(); const fr = f.getBoundingClientRect(); const top = d.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2); return { x: fr.left + f.clientLeft * (z(f)) + (q.left + q.width / 2) * z(f), y: fr.top + f.clientTop * (z(f)) + (q.top + q.height / 2) * z(f), covered: !(top && (el === top || el.contains(top))) }; })()`)
      : `(() => { const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.getClientRects().length && !e.disabled); if (!el) return null; ${scroll ? "el.scrollIntoView({ block: 'center' });" : ''} const r = el.getBoundingClientRect(); const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { x: r.left + r.width / 2, y: r.top + r.height / 2, covered: !(top && (el === top || el.contains(top))) }; })()`;
  let pos: { x: number; y: number; covered: boolean } | null = null;
  for (let i = 0; i < 4; i += 1) {
    await p.eval(find(true));
    await sleep(300);
    pos = await p.eval(find(false));
    if (pos && !pos.covered) break;
  }
  if (!pos) throw new Error(`tap: nothing to press for ${label} in ${pane ?? 'page'}`);
  if (pos.covered) throw new Error(`tap: ${label} is covered at its centre`);
  for (const type of ['mousePressed', 'mouseReleased'] as const) await p.cmd('Input.dispatchMouseEvent', { type, x: pos.x, y: pos.y, button: 'left', clickCount: 1 });
  await sleep(450);
}
export async function typeInto(p: Page, pane: Pane, sel: string, text: string): Promise<void> {
  await p.eval(inPane(pane, `(() => { const el = d.querySelector(${JSON.stringify(sel)}); el.focus(); el.select && el.select(); return true; })()`));
  await p.cmd('Input.insertText', { text });
  await sleep(300);
}

export interface Coach {
  readonly step: string;
  readonly doForMe: string | null;
  readonly doForMeEnabled: boolean;
  readonly realTap: boolean;
  readonly done: Record<string, string>;
}
export const coach = (p: Page) =>
  p.eval<Coach>(`(() => {
    const c = document.querySelector('.coach');
    const dfm = document.querySelector('[data-action="do-for-me"]');
    return { step: c?.getAttribute('data-coach-step') ?? '', doForMe: dfm?.getAttribute('data-do-for-me') ?? null, doForMeEnabled: !!dfm && !dfm.disabled, realTap: !!document.querySelector('[data-coach="real-tap-only"]'), done: Object.fromEntries([...document.querySelectorAll('.coach-map li')].map((l) => [l.dataset.step, l.dataset.done])) };
  })()`);
export async function doForMe(p: Page, id: string): Promise<void> {
  await p.waitFor(`(() => { const b = document.querySelector('[data-action="do-for-me"][data-do-for-me="${id}"]'); return b && !b.disabled; })()`, 15000);
  await tap(p, null, `[data-action="do-for-me"][data-do-for-me="${id}"]`, `do-for-me ${id}`);
}

export interface WalkPolicy {
  /** At a meaning-check warning: the judge's own decision. 'override' ticks "send anyway"; 'stop' returns. */
  readonly onWarn: 'override' | 'stop';
  /** Item rows to tick on the choose screen (1-based). */
  readonly pick: readonly number[];
  readonly priceEdit?: { readonly key: string; readonly rupees: number } | null;
  /** DEC-378: choose with the scene's recorded selection line (R1: membrane + visit, filter later) instead of `pick`. */
  readonly selectionLine?: boolean;
}

/** Performs the judge's next action for the coach's current step. Returns the step it acted on, or null if done/paused. */
export async function act(p: Page, policy: WalkPolicy): Promise<string | null> {
  const c = await coach(p);
  const screen = await p.eval<string | null>(inPane('customer', `d.querySelector('main[data-customer-step]')?.getAttribute('data-customer-step') ?? null`));
  const heard = await p.eval<string | null>(inPane('customer', `d.querySelector('.heard[data-intent]')?.getAttribute('data-intent') ?? null`));
  switch (c.step) {
    case 'clip':
      if (await paneHas(p, 'garage', '[data-composer="findings"] [data-action="use-transcript"]')) await tap(p, 'garage', '[data-composer="findings"] [data-action="use-transcript"]');
      else await doForMe(p, 'use-mechanic-clip');
      return c.step;
    case 'findings':
      if (!(await paneHas(p, 'garage', '[data-action="accept-finding"], [data-guide-target="dismiss-finding"]')) && (await paneHas(p, 'garage', '[data-guide-target="tab-findings"]'))) await tap(p, 'garage', '[data-guide-target="tab-findings"]');
      for (let i = 0; i < 10 && !(await paneHas(p, 'garage', '[data-action="accept-finding"], [data-guide-target="dismiss-finding"]')); i += 1) await sleep(300);
      if (await paneHas(p, 'garage', '[data-action="accept-finding"]')) await tap(p, 'garage', '[data-action="accept-finding"]');
      else if (await paneHas(p, 'garage', '[data-guide-target="dismiss-finding"]')) await tap(p, 'garage', '[data-guide-target="dismiss-finding"]');
      return c.step;
    case 'send':
      if (!(await waitHas(p, 'garage', '[data-action="send"]')) && (await paneHas(p, 'garage', '[data-guide-target="tab-findings"]'))) await tap(p, 'garage', '[data-guide-target="tab-findings"]');
      if (!(await waitHas(p, 'garage', '[data-action="send"]', 4000))) {
        const why = await p.eval<string>(inPane('garage', `JSON.stringify({ tab: d.querySelector('[role=tab][aria-selected=true]')?.dataset.tab, send: [...d.querySelectorAll('[data-action="send"]')].map((b) => ({ dis: b.disabled, vis: b.getClientRects().length })), pending: d.querySelectorAll('[data-finding]').length, status: [...d.querySelectorAll('.status')].map((e) => e.textContent).join(' | ').slice(0, 300) })`));
        const v = await p.eval<string>(`(async () => { const id = location.pathname.split('/').pop(); const m = (await (await fetch('/api/cases/' + id)).json()).view; return JSON.stringify({ findings: m.findings.map((f) => f.key + ':' + f.status), items: m.items.map((i) => i.key + ':' + i.state) }); })()`);
        throw new Error(`walk: no Send in Selvam's pane at the send step: ${why} ${v}`);
      }
      await tap(p, 'garage', '[data-action="send"]');
      return c.step;
    case 'ask':
      if (heard && (await waitHas(p, 'customer', '[data-action="send-question"]'))) await tap(p, 'customer', '[data-action="send-question"]');
      else await doForMe(p, 'submit-question-line');
      return c.step;
    case 'answer': {
      if (!(await paneHas(p, 'garage', '[data-composer="answer"], [data-gate]')) && (await paneHas(p, 'garage', '[data-guide-target="tab-conversation"]'))) await tap(p, 'garage', '[data-guide-target="tab-conversation"]');
      const gate = await p.eval<string | null>(inPane('garage', `d.querySelector('[data-gate]')?.getAttribute('data-gate') ?? null`));
      if (gate === 'warn') {
        if (policy.onWarn === 'stop') return null;
        if (!(await p.eval<boolean>(inPane('garage', `d.querySelector('[data-action="override"]').checked`)))) await tap(p, 'garage', '[data-action="override"]');
        await tap(p, 'garage', '[data-action="send-answer"]');
      } else if (gate === 'pass') await tap(p, 'garage', '[data-action="send-answer"]');
      else if (await paneHas(p, 'garage', '[data-composer="answer"] [data-action="use-transcript"]')) await tap(p, 'garage', '[data-composer="answer"] [data-action="use-transcript"]');
      else if (c.doForMe === 'use-answer-clip') await doForMe(p, 'use-answer-clip');
      else await tap(p, 'garage', '[data-composer="answer"] [data-sample="use-text"]');
      await sleep(800);
      return c.step;
    }
    case 'choose':
      if (heard === 'budget') await tap(p, 'customer', '[data-action="set-budget"]');
      else if (heard === 'selection') await tap(p, 'customer', '[data-action="review-these"]');
      else if (screen === 'items') await tap(p, 'customer', '[data-action="budget"]');
      else if (screen === 'budget') {
        if (await paneHas(p, 'customer', '[data-guide-target="budget-options"]')) await tap(p, 'customer', '[data-action="choose"]');
        else await tap(p, 'customer', '[data-sample-line="budget"]');
      } else if (screen === 'choose') {
        const checked = await p.eval<number>(inPane('customer', `d.querySelectorAll('[data-guide-target="choose-items"] input:checked').length`));
        if (checked === 0 && policy.selectionLine && (await paneHas(p, 'customer', '[data-sample-line="selection"]'))) {
          await tap(p, 'customer', '[data-sample-line="selection"]');
          await sleep(600);
          return c.step;
        }
        // taps-and-stats Task A: ticking is the whole choose step; the Confirm tap on this screen is the next step.
        if (checked === 0) for (const n of policy.pick) if (await paneHas(p, 'customer', `[data-guide-target="choose-items"] li:nth-child(${n}) input[type=checkbox]`)) await tap(p, 'customer', `[data-guide-target="choose-items"] li:nth-child(${n}) input[type=checkbox]`);
      }
      await sleep(600);
      return c.step;
    case 'confirm': {
      // B11: step 7 is Deepak's first confirm (the real tap); the price change moved into step 8
      if (screen === 'review') {
        await p.waitFor(inPane('customer', `!!d.querySelector('button.confirm[data-selection]:not([disabled])')`) + ' === true', 15000);
        await tap(p, 'customer', 'button.confirm[data-selection]', 'the real Confirm tap');
      } else if (screen === 'choose') {
        const checked = await p.eval<number>(inPane('customer', `d.querySelectorAll('[data-guide-target="choose-items"] input:checked').length`));
        if (checked === 0) await tap(p, 'customer', '[data-guide-target="choose-items"] li:nth-child(1) input[type=checkbox]');
        await p.waitFor(inPane('customer', `!!d.querySelector('button.confirm[data-confirm-total]:not([disabled])')`) + ' === true', 15000);
        await tap(p, 'customer', 'button.confirm[data-confirm-total]', 'the real one-tap Confirm on Choose');
      } else await tap(p, 'customer', '[data-action="choose"]');
      await sleep(1200);
      return c.step;
    }
    case 'receipt': {
      // B11: open the record; then the optional price change (real clicks) and Deepak's new confirm, or skip it
      if (c.doForMe === 'open-receipt') {
        await doForMe(p, 'open-receipt');
        return c.step;
      }
      const pe = policy.priceEdit;
      const reauth = await p.eval<boolean>(`(async () => { const id = location.pathname.split('/').pop(); const m = (await (await fetch('/api/cases/' + id)).json()).view; return m.items.some((i) => i.state === 'REAUTH_REQUIRED') || m.selection?.status === 'ACTIVE'; })()`);
      if (reauth) {
        if (screen === 'review') {
          await p.waitFor(inPane('customer', `!!d.querySelector('button.confirm[data-selection]:not([disabled])')`) + ' === true', 15000);
          await tap(p, 'customer', 'button.confirm[data-selection]', 'the real re-Confirm tap');
        } else if (screen === 'choose') {
          const checked = await p.eval<number>(inPane('customer', `d.querySelectorAll('[data-guide-target="choose-items"] input:checked').length`));
          if (checked === 0) await tap(p, 'customer', '[data-guide-target="choose-items"] li:nth-child(1) input[type=checkbox]');
          await p.waitFor(inPane('customer', `!!d.querySelector('button.confirm[data-confirm-total]:not([disabled])')`) + ' === true', 15000);
          await tap(p, 'customer', 'button.confirm[data-confirm-total]', 'the real one-tap re-Confirm on Choose');
        } else await tap(p, 'customer', '[data-action="choose"]');
        await sleep(1200);
        return c.step;
      }
      if (!pe) {
        await tap(p, null, '[data-action="skip-price-change"]', 'Skip to the receipt');
        await sleep(800);
        return c.step;
      }
      if (await paneHas(p, 'garage', '[data-field="price"]')) {
        await typeInto(p, 'garage', '[data-field="price"]', String(pe.rupees));
        await tap(p, 'garage', '[data-action="apply-change"]');
      } else {
        if (!(await paneHas(p, 'garage', `[data-action="edit-item"][data-key="${pe.key}"]`)) && (await paneHas(p, 'garage', '[data-guide-target="tab-findings"]'))) await tap(p, 'garage', '[data-guide-target="tab-findings"]');
        await tap(p, 'garage', `[data-action="edit-item"][data-key="${pe.key}"]`);
      }
      await sleep(1200);
      return c.step;
    }
    case 'verify':
      if (c.doForMe === 'open-verify') await doForMe(p, 'open-verify');
      else if (c.doForMe === 'tamper-copy') await doForMe(p, 'tamper-copy');
      await sleep(1200);
      return c.step;
    default:
      return null;
  }
}

/** Acts until the coach reaches `until` (a step id, or 'done'), or the policy stops; returns the final step. */
export async function walk(p: Page, policy: WalkPolicy, until = 'done', max = 120): Promise<string> {
  // The coach reads the case every 1.5 s, so right after an action it can still show the previous step: a missing
  // control is retried (the coach catches up) and only repeated misses fail.
  let misses = 0;
  for (let i = 0; i < max; i += 1) {
    await sleep(700);
    const c = await coach(p);
    if (c.step === until || c.step === 'done') return c.step;
    try {
      const r = await act(p, policy);
      misses = 0;
      if (r === null) return (await coach(p)).step;
    } catch (e) {
      misses += 1;
      if (misses > 6) {
        const where = await p.eval<string | null>(inPane('customer', `(d.querySelector('main[data-customer-step]')?.getAttribute('data-customer-step') ?? '?') + ' | ' + [...d.querySelectorAll('main button')].filter((b) => b.getClientRects().length).map((b) => b.getAttribute('data-action') || (b.innerText || '').slice(0, 20)).slice(0, 8).join(', ')`));
        throw new Error(`${(e as Error).message} (coach step ${c.step}; phone screen ${where})`);
      }
      await sleep(1200);
    }
  }
  return (await coach(p)).step;
}
