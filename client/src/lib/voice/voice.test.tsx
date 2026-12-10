// @vitest-environment jsdom
// Voice v2 (DEC-305/306): the FIFO queue (order, failure continues, targets resolved when the job runs, 5 s timeout),
// undo compensations, persistent highlights, the feed wording, tap-only words highlighted and never pressed, and the
// commandId on every voice-run request.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { command } from '../api.ts';
import { VoiceController } from './controller.ts';
import type { Lexicon } from './dispatch.ts';
import { FeedStore, FEED_MAX, FEED_TTL_MS, NOT_UNDERSTOOD, NOTHING_TO_PRESS } from './feed.ts';
import { HIGHLIGHT_MS, clearAllHighlights, highlight, isHighlighted } from './highlight.ts';
import { VoiceQueue, type Outcome } from './queue.ts';
import { awaitVoiceResult, getVoiceRun, reportVoiceResult, type VoiceRun } from './source.ts';
import { VoiceFeed } from './VoiceFeed.tsx';

const item = (key: string, en: string, ta: string, ...more: string[]) => ({ key, label_en: en, label_ta: ta, label_hi: en, names: [en.toLowerCase(), ta, ...more] });
const ITEMS = [item('horn', 'Horn', 'ஹாரன்'), item('brake_pad_set', 'Brake pad', 'பிரேக் பேட்'), item('chain_set', 'Chain set', 'செயின்', 'chain')];

afterEach(() => {
  clearAllHighlights();
  cleanup();
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const CASE = '/garage/case/c1';
function controller(lex: () => Lexicon) {
  return new VoiceController({ side: 'mechanic', path: () => CASE, fetchLexicon: async () => lex() });
}
type Result = { ok: true } | { ok: false; code: string; message: string };
/** A ledger handler stand-in: reads the voice run synchronously (as the real handlers do) and reports an outcome. */
function ledgerButton(el: HTMLElement, runs: Array<VoiceRun | undefined>, outcome: () => Result = () => ({ ok: true }), after?: () => void) {
  el.addEventListener('click', () => {
    const run = getVoiceRun();
    runs.push(run);
    queueMicrotask(() => {
      after?.();
      if (run) reportVoiceResult(run.commandId, outcome());
    });
  });
}
const first = (c: VoiceController) => c.feed.snapshot()[0]!;

describe('voice queue (DEC-305)', () => {
  it('runs jobs FIFO across entries, one at a time', async () => {
    const q = new VoiceQueue(new FeedStore());
    const order: string[] = [];
    const job = (name: string, ms: number) => ({ label: name, run: () => new Promise<Outcome>((r) => setTimeout(() => (order.push(name), r({ status: 'done' })), ms)) });
    const e1 = q.feed.add('one', ['a', 'b']);
    const e2 = q.feed.add('two', ['c']);
    const p1 = q.enqueue(e1.id, [job('a', 20), job('b', 1)]);
    const p2 = q.enqueue(e2.id, [job('c', 1)]);
    await Promise.all([p1, p2]);
    expect(order).toEqual(['a', 'b', 'c']);
  });

  it('a failing, throwing or timed-out job never drops the rest', async () => {
    const q = new VoiceQueue(new FeedStore(), 50);
    const e = q.feed.add('x', ['fail', 'throw', 'hang', 'ok']);
    await q.enqueue(e.id, [
      { label: 'fail', run: async () => ({ status: 'failed', message: 'no' }) },
      { label: 'throw', run: async () => Promise.reject(new Error('boom')) },
      { label: 'hang', run: () => new Promise<Outcome>(() => undefined) },
      { label: 'ok', run: async () => ({ status: 'done' }) },
    ]);
    expect(q.feed.get(e.id)!.actions.map((a) => [a.status, a.message ?? ''])).toEqual([
      ['failed', 'no'],
      ['failed', 'boom'],
      ['failed', 'Timed out. Check the screen, then say it again'],
      ['done', ''],
    ]);
  });

  it('resolves the target when the job runs, not when the words were heard (stale target)', async () => {
    document.body.innerHTML = `<ul><li data-finding="f1"><button data-action="accept-finding">Accept</button></li></ul>`;
    const lex: Lexicon = { items: ITEMS, findings: [{ finding_id: 'f1', key: 'horn' }], case_items: [] };
    const c = controller(() => lex);
    const runs: Array<VoiceRun | undefined> = [];
    // The card re-renders before the job runs: the old button is gone, a new one stands in its place.
    const stale = document.querySelector<HTMLElement>('[data-action="accept-finding"]')!;
    const staleClick = vi.fn();
    stale.addEventListener('click', staleClick);
    document.querySelector('li')!.innerHTML = '<button data-action="accept-finding">Accept</button>';
    ledgerButton(document.querySelector<HTMLElement>('[data-action="accept-finding"]')!, runs);
    await c.handle('accept horn', 'cmd-1');
    expect(staleClick).not.toHaveBeenCalled();
    expect(runs).toEqual([{ source: 'stt', commandId: 'cmd-1' }]);
    expect(first(c).actions.map((a) => a.status)).toEqual(['done']);
  });
});

describe('commandId on every voice-run request (DEC-304)', () => {
  it('accept, dismiss, remove and apply-reason carry {source stt, commandId}; a tap-only control is never pressed', async () => {
    document.body.innerHTML = `
      <ul>
        <li data-finding="f1"><button data-action="accept-finding">Accept</button><button data-action="dismiss-finding">Dismiss</button></li>
        <li data-finding="f2"><button data-action="accept-finding">Accept</button><button data-action="dismiss-finding">Dismiss</button></li>
      </ul>
      <ul><li class="item-card" data-item-id="i1"><button data-action="edit-item" data-key="chain_set">Edit</button><button data-action="remove-item">Remove</button></li></ul>
      <button data-action="apply-reason">Use this translation</button>
      <button data-action="send">Send</button>`;
    const lex: Lexicon = { items: ITEMS, findings: [{ finding_id: 'f1', key: 'horn' }, { finding_id: 'f2', key: 'brake_pad_set' }], case_items: [{ item_id: 'i1', key: 'chain_set' }] };
    const runs: Array<VoiceRun | undefined> = [];
    for (const sel of ['[data-finding="f1"] [data-action="accept-finding"]', '[data-finding="f2"] [data-action="dismiss-finding"]', '[data-action="apply-reason"]']) ledgerButton(document.querySelector<HTMLElement>(sel)!, runs);
    // Remove opens the confirm step; the confirm control writes.
    const card = document.querySelector<HTMLElement>('li.item-card')!;
    card.querySelector('[data-action="remove-item"]')!.addEventListener('click', () => {
      const b = document.createElement('button');
      b.dataset['action'] = 'confirm-remove-item';
      ledgerButton(b, runs);
      card.append(b);
    });
    const send = vi.fn();
    document.querySelector('[data-action="send"]')!.addEventListener('click', send);
    const c = controller(() => lex);
    await c.handle('accept horn, brake pad dismiss, chain remove', 'cmd-7');
    await c.handle('இந்த translation use பண்ணு', 'cmd-8');
    await c.handle('anuppu', 'cmd-9');
    expect(runs).toEqual([
      { source: 'stt', commandId: 'cmd-7' },
      { source: 'stt', commandId: 'cmd-7' },
      { source: 'stt', commandId: 'cmd-7' },
      { source: 'stt', commandId: 'cmd-8' },
    ]);
    expect(send).not.toHaveBeenCalled();
  });

  it('the api layer sends the commandId and reports the outcome to the waiting job', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ code: 'VOICE_URGENCY_NOT_SAID', message: 'x' }), { status: 409 }));
    vi.stubGlobal('fetch', fetchMock);
    const wait = awaitVoiceResult('cmd-3', 1000);
    await command('POST', '/api/cases/c1/findings/accept', { finding_id: 'f1', source: 'stt', commandId: 'cmd-3' });
    const sent = JSON.parse(String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body)) as Record<string, unknown>;
    expect(sent).toMatchObject({ source: 'stt', commandId: 'cmd-3' });
    expect(await wait).toEqual({ ok: false, code: 'VOICE_URGENCY_NOT_SAID', message: 'x' });
  });
});

describe('feed wording (DEC-306)', () => {
  it('server codes become plain words; "Not understood" differs from "nothing to press"', async () => {
    document.body.innerHTML = `<ul><li data-finding="f1"><button data-action="accept-finding">Accept</button></li></ul>`;
    const lex: Lexicon = { items: ITEMS, findings: [{ finding_id: 'f1', key: 'horn' }], case_items: [] };
    const runs: Array<VoiceRun | undefined> = [];
    ledgerButton(document.querySelector<HTMLElement>('[data-action="accept-finding"]')!, runs, () => ({ ok: false, code: 'VOICE_URGENCY_NOT_SAID', message: 'server words' }));
    const c = controller(() => lex);
    await c.handle('accept horn', 'cmd-1');
    expect(first(c).actions[0]).toMatchObject({ status: 'failed', message: "Say the urgency word, e.g. 'urgent'" });
    await c.handle('இன்னைக்கு வெயில் அதிகம்', 'cmd-2');
    expect(first(c).note).toBe(NOT_UNDERSTOOD);
    await c.handle('open receipt', 'cmd-3');
    expect(first(c).note).toBe(NOTHING_TO_PRESS);
  });

  it('keeps the last 20 entries, each for 10 minutes', () => {
    let now = 0;
    const f = new FeedStore(() => now);
    for (let i = 0; i < 25; i += 1) f.add(`e${i}`, []);
    expect(f.snapshot()).toHaveLength(FEED_MAX);
    expect(f.snapshot()[0]!.heard).toBe('e24');
    now = FEED_TTL_MS + 1;
    expect(f.snapshot()).toHaveLength(0);
  });

  it('renders status in words, dismisses an entry, and offers Undo only where set', () => {
    const f = new FeedStore();
    const e = f.add('horn சேர்', ['Accept Horn']);
    f.setAction(e.id, 0, 'needs-tap', 'Tap Send items to customer');
    f.setUndoable(e.id);
    const onUndo = vi.fn();
    render(<VoiceFeed store={f} lang="ta" onUndo={onUndo} />);
    expect(screen.getByText('Needs your tap')).toBeTruthy();
    expect(screen.getByText('Tap Send items to customer')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(onUndo).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByText('Accept Horn')).toBeNull();
  });
});

describe('tap-only words (policy v2): highlighted, never pressed', () => {
  it('"அனுப்பு" highlights Send persistently and the feed says Tap; nothing runs', async () => {
    document.body.innerHTML = `<button data-action="send">Send</button>`;
    const send = document.querySelector<HTMLElement>('[data-action="send"]')!;
    const clicks = vi.fn();
    send.addEventListener('click', clicks);
    const c = controller(() => ({ items: ITEMS, case_items: [] }));
    await c.handle('அனுப்பு.', 'cmd-1');
    expect(clicks).not.toHaveBeenCalled();
    expect(first(c).actions[0]).toMatchObject({ status: 'needs-tap', message: 'Tap Send items to customer' });
    expect(isHighlighted(send)).toBe(true);
  });

  it('a spoken price fills the field and highlights Set; Set is never pressed (GL-6)', async () => {
    document.body.innerHTML = `<ul><li class="item-card" data-item-id="i1"><button data-action="edit-item" data-key="chain_set">Edit</button></li></ul>`;
    const card = document.querySelector<HTMLElement>('li.item-card')!;
    const setClick = vi.fn();
    card.querySelector('[data-action="edit-item"]')!.addEventListener('click', () => {
      card.insertAdjacentHTML('beforeend', '<input data-field="price" value="350"><button data-action="apply-change">Set</button>');
      card.querySelector('[data-action="apply-change"]')!.addEventListener('click', setClick);
    });
    const c = controller(() => ({ items: ITEMS, case_items: [{ item_id: 'i1', key: 'chain_set' }] }));
    await c.handle('chain விலை நூத்தி அம்பது', 'cmd-1');
    const set = card.querySelector<HTMLElement>('[data-action="apply-change"]')!;
    expect(card.querySelector<HTMLInputElement>('input')!.value).toBe('150');
    expect(isHighlighted(set)).toBe(true);
    expect(setClick).not.toHaveBeenCalled();
    expect(first(c).actions[0]).toMatchObject({ status: 'needs-tap', message: '₹150 filled in: tap Set or press Enter' });
  });
});

describe('highlights persist (DEC-306)', () => {
  it('stay until tapped, the control leaves the page, or 60 s', () => {
    vi.useFakeTimers();
    document.body.innerHTML = `<button id="a">A</button><button id="b">B</button><button id="c">C</button>`;
    const [a, b, c] = ['a', 'b', 'c'].map((id) => document.getElementById(id)!) as [HTMLElement, HTMLElement, HTMLElement];
    for (const el of [a, b, c]) highlight(el);
    vi.advanceTimersByTime(HIGHLIGHT_MS - 1000);
    expect([a, b, c].map((el) => isHighlighted(el))).toEqual([true, true, true]);
    a.click();
    b.remove();
    vi.advanceTimersByTime(600);
    expect([a, b, c].map((el) => isHighlighted(el))).toEqual([false, false, true]);
    vi.advanceTimersByTime(1000);
    expect(isHighlighted(c)).toBe(false);
    expect(c.classList.contains('voice-highlight')).toBe(false);
  });
});

describe('undo (DEC-306)', () => {
  it('a voice accept is undone by removing exactly the item it added; a dismiss cannot be undone', async () => {
    document.body.innerHTML = `<ul id="f"><li data-finding="f1"><button data-action="accept-finding">Accept</button></li><li data-finding="f2"><button data-action="dismiss-finding">Dismiss</button></li></ul><ul id="items"></ul>`;
    let caseItems: Array<{ item_id: string; key: string }> = [{ item_id: 'old', key: 'horn' }];
    const lex = (): Lexicon => ({ items: ITEMS, findings: [{ finding_id: 'f1', key: 'horn' }, { finding_id: 'f2', key: 'brake_pad_set' }], case_items: caseItems });
    const runs: Array<VoiceRun | undefined> = [];
    const removed: string[] = [];
    const addCard = (id: string) => {
      const li = document.createElement('li');
      li.className = 'item-card';
      li.dataset['itemId'] = id;
      li.innerHTML = '<button data-action="remove-item">Remove</button>';
      li.querySelector('button')!.addEventListener('click', () => {
        const b = document.createElement('button');
        b.dataset['action'] = 'confirm-remove-item';
        ledgerButton(b, runs, undefined, () => {
          removed.push(id);
          caseItems = caseItems.filter((i) => i.item_id !== id);
        });
        li.append(b);
      });
      document.getElementById('items')!.append(li);
    };
    addCard('old');
    ledgerButton(document.querySelector<HTMLElement>('[data-action="accept-finding"]')!, runs, undefined, () => {
      caseItems = [...caseItems, { item_id: 'new', key: 'horn' }];
      addCard('new');
    });
    const c = controller(lex);
    await c.handle('accept horn', 'cmd-1');
    expect(first(c).undoable).toBe(true);
    await c.handle('undo', 'cmd-2');
    expect(removed).toEqual(['new']);
    expect(runs.at(-1)).toEqual({ source: 'stt', commandId: 'cmd-2' });
    expect(first(c).actions[0]).toMatchObject({ status: 'done', message: 'Undone' });

    ledgerButton(document.querySelector<HTMLElement>('[data-action="dismiss-finding"]')!, runs);
    await c.handle('brake pad dismiss', 'cmd-3');
    await c.handle('cancel that', 'cmd-4');
    expect(first(c).actions[0]).toMatchObject({ status: 'ignored', message: "Can't undo that" });
    await c.handle('undo', 'cmd-5');
    expect(first(c).actions[0]).toMatchObject({ status: 'ignored', message: 'Nothing to undo' });
  });

  it('a quantity change is undone back to the previous quantity', async () => {
    document.body.innerHTML = `<ul><li class="item-card" data-item-id="i1"><button data-action="edit-item" data-key="chain_set">Edit</button></li></ul>`;
    const card = document.querySelector<HTMLElement>('li.item-card')!;
    let saved = 1;
    const runs: Array<VoiceRun | undefined> = [];
    card.querySelector('[data-action="edit-item"]')!.addEventListener('click', () => {
      card.querySelector('.editor')?.remove();
      card.insertAdjacentHTML('beforeend', `<div class="editor"><div class="qty-stepper"><button data-action="qty-less">-</button><output>${saved}</output><button data-action="qty-more">+</button></div><button data-action="apply-change">Set</button></div>`);
      const out = card.querySelector('output')!;
      card.querySelector('[data-action="qty-more"]')!.addEventListener('click', () => (out.textContent = String(Number(out.textContent) + 1)));
      card.querySelector('[data-action="qty-less"]')!.addEventListener('click', () => (out.textContent = String(Number(out.textContent) - 1)));
      ledgerButton(card.querySelector<HTMLElement>('[data-action="apply-change"]')!, runs, undefined, () => (saved = Number(out.textContent)));
    });
    const c = controller(() => ({ items: ITEMS, case_items: [{ item_id: 'i1', key: 'chain_set' }] }));
    await c.handle('chain quantity 3', 'cmd-1');
    expect(saved).toBe(3);
    await c.handle('undo', 'cmd-2');
    expect(saved).toBe(1);
    expect(runs.map((r) => r?.commandId)).toEqual(['cmd-1', 'cmd-2']);
  });
});

describe('command auto-stop and level hints (A4)', () => {
  it('stops after 700 ms below 0.04 once speech was seen; hints quiet and noisy', async () => {
    const { AUDIO, levelTracker } = await import('../recorder.ts');
    const t = levelTracker(0);
    expect(t(0.01, 100).stop).toBe(false); // silence before speech never stops
    expect(t(0.3, 800)).toEqual({ hint: null, stop: false });
    expect(t(0.01, 800 + AUDIO.silenceMs - 1).stop).toBe(false);
    expect(t(0.01, 800 + AUDIO.silenceMs).stop).toBe(true);
    const quiet = levelTracker(0);
    expect(quiet(0.01, AUDIO.quietMs).hint).toBe('quiet');
    const noisy = levelTracker(0);
    noisy(0.3, 100);
    expect(noisy(0.3, AUDIO.floorMs + 1).hint).toBe('noisy');
  });
});

describe('DEC-310: a named replay plays that item or nothing', () => {
  const lex = (): Lexicon => ({ items: [item('brake_pad_set', 'Brake pad', 'பிரேக் பேட்', 'ब्रेक'), item('horn', 'Horn', 'ஹாரன்')], case_items: [{ item_id: 'b1', key: 'brake_pad_set' }, { item_id: 'h1', key: 'horn' }] });
  const customer = () => new VoiceController({ side: 'customer', path: () => '/c', fetchLexicon: async () => lex() });
  it('"ब्रेक दोबारा सुनाओ" plays the brake row', async () => {
    document.body.innerHTML = `<div data-guide-target="customer-items"></div><ul><li data-item="h1"><button data-action="listen-item">Horn</button></li><li data-item="b1"><button data-action="listen-item">Brake</button></li></ul>`;
    const [horn, brake] = Array.from(document.querySelectorAll<HTMLElement>('[data-action="listen-item"]'));
    const clicks: string[] = [];
    horn!.addEventListener('click', () => clicks.push('horn'));
    brake!.addEventListener('click', () => clicks.push('brake'));
    const c = customer();
    await c.handle('ब्रेक दोबारा सुनाओ', 'cmd-1');
    expect(clicks).toEqual(['brake']);
  });
  it('with no brake row on this screen it plays nothing else (no fallback), and no error', async () => {
    document.body.innerHTML = `<div data-guide-target="customer-items"></div><ul><li data-item="h1"><button data-action="listen-item">Horn</button></li></ul><button data-action="listen-answer">Answer</button>`;
    const clicks = vi.fn();
    for (const b of Array.from(document.querySelectorAll('button'))) b.addEventListener('click', clicks);
    const c = customer();
    await c.handle('ब्रेक दोबारा सुनाओ', 'cmd-1');
    expect(clicks).not.toHaveBeenCalled();
    expect(first(c).actions[0]).toMatchObject({ status: 'ignored' });
  });
});
