// @vitest-environment jsdom
// guide-heroes-open (DEC-402) navigation audit: for every state of garageNextStep and customerNextStep that a server
// view can reach, in BOTH wedges (garage and RO), real views are built through the app (stub providers, no network,
// Live mode), rendered by the real GarageApp / CustomerApp, and the test checks that (1) the bar names the expected
// control, (2) that control exists in the rendered page, and (3) the page scrolled it into view (the garage opens the
// tab that holds it first: jsdom has no width, so the workspace is in its narrow, tabbed layout). Then the post-send
// jump: with the Guide OFF, Send still moves the workspace to the customer-link section.
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CustomerView, MechanicView, RateCardEntry } from '../../server/view-types.ts';
import { CustomerApp } from './customer/CustomerApp.tsx';
import { GarageApp } from './garage/GarageApp.tsx';
import { resetGuideMemory, setGuideOn } from './ui/guide.tsx';
import { nextTargetEl } from './ui/NextStepBar.tsx';
import { markTourDone } from './ui/tour.tsx';

type Domain = 'garage' | 'ro';
const SENTENCE: Record<Domain, string> = {
  garage: 'front brake pad is worn, change it urgently, the chain is loose, the horn can wait',
  ro: 'the sediment filter is choked, change it urgently, the membrane is weak, the tap can wait',
};

interface Res {
  readonly status: number;
  readonly body: Record<string, unknown>;
}
interface Req extends PromiseLike<Res> {
  send(b: unknown): PromiseLike<Res>;
}
interface Agent {
  get(url: string): PromiseLike<Res>;
  post(url: string): Req;
}
interface Kit {
  readonly garage: Agent;
  close(): Promise<void>;
}
interface KitModule {
  cmd(): string;
  makeKit(env: Record<string, string>, providers: Record<string, unknown>): Promise<Kit>;
  login(k: Kit): Promise<void>;
  customerFor(k: Kit, id: string): Promise<{ customer: Agent }>;
  stubTranslate(m: Record<string, string>): unknown;
}
// Loaded by a non-literal path so the client typecheck (DOM lib) does not compile server code.
const KIT: string = '../../server/test-kit.ts';

type GarageState = 'empty' | 'pending' | 'drafts' | 'sent' | 'question' | 'receipt';
type CustomerState = 'items' | 'budgetSet' | 'review' | 'done';
interface Built {
  garage: Record<GarageState, MechanicView>;
  customer: Record<CustomerState, CustomerView>;
  card: RateCardEntry[];
}
const built = {} as Record<Domain, Built>;

async function build(kit: Kit, k: KitModule, domain: Domain): Promise<Built> {
  const g = kit.garage;
  const view = async (id: string) => (await g.get(`/api/cases/${id}`)).body['view'] as MechanicView;
  const create = async () => (await g.post('/api/cases').send({ command_id: k.cmd(), vehicle_label: `${domain} job`, customer_name: 'Deepak', customer_language: 'hi', mechanic_language: 'en', ...(domain === 'ro' ? { domain: 'ro' } : {}) })).body['case_id'] as string;
  const toSent = async (id: string) => {
    await g.post(`/api/cases/${id}/turns`).send({ command_id: k.cmd(), text: SENTENCE[domain] });
    for (const f of (await view(id)).findings) if (f.status === 'pending') await g.post(`/api/cases/${id}/findings/accept`).send({ command_id: k.cmd(), finding_id: f.finding_id });
    for (const f of (await view(id)).findings) if (f.status === 'pending') await g.post(`/api/cases/${id}/findings/dismiss`).send({ command_id: k.cmd(), finding_id: f.finding_id });
  };
  const a = await create();
  const empty = await view(a);
  await g.post(`/api/cases/${a}/turns`).send({ command_id: k.cmd(), text: SENTENCE[domain] });
  const pending = await view(a);
  for (const f of pending.findings) if (f.status === 'pending') await g.post(`/api/cases/${a}/findings/accept`).send({ command_id: k.cmd(), finding_id: f.finding_id });
  for (const f of (await view(a)).findings) if (f.status === 'pending') await g.post(`/api/cases/${a}/findings/dismiss`).send({ command_id: k.cmd(), finding_id: f.finding_id });
  const drafts = await view(a);
  expect((await g.post(`/api/cases/${a}/send`).send({ command_id: k.cmd() })).status).toBe(200);
  const sent = await view(a);
  const { customer } = await k.customerFor(kit, a);
  const me = async () => (await customer.get('/api/me')).body['view'] as CustomerView;
  const items = await me();
  await customer.post('/api/me/budget').send({ command_id: k.cmd(), amount_paise: 100000 });
  const budgetSet = await me();
  const review = (await customer.post('/api/me/selection').send({ command_id: k.cmd(), item_ids: budgetSet.items.filter((i) => i.selectable).map((i) => i.item_id), deferred_item_ids: [] })).body['view'] as CustomerView;
  expect((await customer.post('/api/me/confirm').send({ command_id: k.cmd(), selection_id: review.selection!.selection_id, expected_total_paise: review.selection!.total_paise })).status).toBe(200);
  const done = await me();
  const receipt = await view(a);
  // A second case: sent, linked, the customer asks a question.
  const b = await create();
  await toSent(b);
  await g.post(`/api/cases/${b}/send`).send({ command_id: k.cmd() });
  const c2 = await k.customerFor(kit, b);
  await c2.customer.post('/api/me/questions').send({ command_id: k.cmd(), text: 'Can the horn wait?' });
  const question = await view(b);
  const card = (await g.get(`/api/rate-card?case_id=${a}`)).body['items'] as RateCardEntry[];
  return { garage: { empty, pending, drafts, sent, question, receipt }, customer: { items, budgetSet, review, done }, card };
}

class FakeEventSource {
  constructor(public url: string) {}
  addEventListener(name: string, f: () => void) {
    if (name === 'open') setTimeout(f, 0);
  }
  close() {}
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
let current: { mech?: MechanicView; cust?: CustomerView; card: RateCardEntry[]; afterSend?: MechanicView } = { card: [] };
function serve(): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith('/api/garage/status')) return json({ configured: true, login_required: false, logged_in: true, sample_enabled: true, guided_url: '/sample' });
      if (url.startsWith('/api/config')) return json({ mode: 'live', liveAvailable: true, voice: true });
      if (url.startsWith('/api/rate-card')) return json({ items: current.card });
      if (url === '/api/me') return json({ view: current.cust });
      if (current.mech && url === `/api/cases/${current.mech.case_id}/send` && init?.method === 'POST') return json({ view: current.afterSend });
      if (current.mech && url === `/api/cases/${current.mech.case_id}`) return json({ view: current.mech });
      return json({ code: 'NOT_FOUND', message: 'not found' }, 404);
    }),
  );
}

const scrolled: HTMLElement[] = [];
beforeAll(async () => {
  const k = (await import(KIT)) as KitModule;
  const kit = await k.makeKit({ GL_MODE: 'live', GL_DOMAIN_RO: '1' }, { translate: k.stubTranslate({}) });
  try {
    await k.login(kit);
    built.garage = await build(kit, k, 'garage');
    built.ro = await build(kit, k, 'ro');
  } finally {
    await kit.close();
  }
  Object.defineProperty(window, 'EventSource', { configurable: true, writable: true, value: FakeEventSource });
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {} }));
  Element.prototype.scrollIntoView = function (this: HTMLElement) {
    scrolled.push(this);
  };
  serve();
}, 90000);
beforeEach(() => {
  scrolled.length = 0;
  window.localStorage.clear();
  resetGuideMemory();
  markTourDone('garage');
  markTourDone('customer');
});
afterEach(() => cleanup());
afterAll(() => vi.unstubAllGlobals());

const barTarget = (c: HTMLElement) => c.querySelector('[data-next-step]')?.getAttribute('data-next-step') ?? null;
const wasScrolledTo = (el: HTMLElement | null) => !!el && scrolled.some((s) => s === el || s.contains(el));

const GARAGE_EXPECT: ReadonlyArray<[GarageState, string]> = [
  ['empty', 'record-findings'],
  ['pending', 'accept-finding'],
  ['drafts', 'send'],
  ['sent', 'create-link'],
  // The question lives in the Conversation tab: the reveal opens that tab, so the bar names the question itself.
  ['question', 'question-open'],
  ['receipt', 'garage-receipt'],
];
const CUSTOMER_EXPECT: ReadonlyArray<[CustomerState, string]> = [
  ['items', 'listen-item'],
  ['budgetSet', 'choose'],
  ['review', 'confirm'],
  ['done', 'open-receipt'],
];

describe.each(['garage', 'ro'] as const)('DEC-402 audit, %s wedge', (domain) => {
  it.each(GARAGE_EXPECT)('garage workspace, state %s: the bar names %s, it exists, and the page scrolls to it', async (state, target) => {
    current = { mech: built[domain].garage[state], card: built[domain].card };
    const { container } = render(<GarageApp path={`/garage/case/${current.mech!.case_id}`} />);
    await waitFor(() => expect(barTarget(container)).toBe(target), { timeout: 4000 });
    await waitFor(() => expect(wasScrolledTo(nextTargetEl(target))).toBe(true), { timeout: 4000 });
    if (state === 'sent') expect(container.querySelector('[data-panel="session"]')?.hasAttribute('hidden')).toBe(false);
    if (state === 'question') expect(container.querySelector('[data-panel="conversation"]')?.hasAttribute('hidden')).toBe(false);
  });

  it.each(CUSTOMER_EXPECT)('customer phone, state %s: the bar names %s, it exists, and the page scrolls to it', async (state, target) => {
    current = { cust: built[domain].customer[state], card: [] };
    const { container } = render(<CustomerApp />);
    await waitFor(() => expect(barTarget(container)).toBe(target), { timeout: 4000 });
    await waitFor(() => expect(wasScrolledTo(nextTargetEl(target))).toBe(true), { timeout: 4000 });
  });

  it('customer phone, Choose: the bar names the item list, then Confirm after a tick; each is scrolled to', async () => {
    current = { cust: built[domain].customer.budgetSet, card: [] };
    const { container } = render(<CustomerApp />);
    await waitFor(() => expect(container.querySelector('[data-action="choose"]')).toBeTruthy());
    await act(async () => void fireEvent.click(container.querySelector('[data-action="choose"]')!));
    await waitFor(() => expect(barTarget(container)).toBe('choose-items'), { timeout: 4000 });
    await waitFor(() => expect(wasScrolledTo(nextTargetEl('choose-items'))).toBe(true), { timeout: 4000 });
    await act(async () => void fireEvent.click(container.querySelector('[data-guide-target="choose-items"] input[type="checkbox"]')!));
    await waitFor(() => expect(barTarget(container)).toBe('confirm'), { timeout: 4000 });
    await waitFor(() => expect(wasScrolledTo(nextTargetEl('confirm'))).toBe(true), { timeout: 4000 });
  });

  it('post-send jump with the Guide OFF: no bar, no outline, but Send moves to the customer-link section', async () => {
    setGuideOn(false);
    current = { mech: built[domain].garage.drafts, afterSend: built[domain].garage.sent, card: built[domain].card };
    const { container } = render(<GarageApp path={`/garage/case/${current.mech!.case_id}`} />);
    await waitFor(() => expect(container.querySelector('[data-action="send"]')).toBeTruthy());
    expect(container.querySelector('[data-next-step]')).toBeNull();
    expect(container.querySelector('[data-action="guide-toggle"]')?.getAttribute('aria-checked')).toBe('false');
    await act(async () => void fireEvent.click(container.querySelector('[data-action="send"]')!));
    await waitFor(() => expect(container.querySelector('[data-panel="session"]')?.hasAttribute('hidden')).toBe(false), { timeout: 4000 });
    await waitFor(() => expect(scrolled.some((s) => s.getAttribute('data-guide-target') === 'link-module')).toBe(true), { timeout: 4000 });
    expect(container.querySelector('.next-step-target, [data-next-step], .tour-card')).toBeNull();
  });
});
