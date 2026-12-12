// @vitest-environment jsdom
// DEC-387: the garage workspace of a Hindi-speaking mechanic's case is Hindi. Real mechanic views (built through the
// app with stub providers, no network) rendered by the real GarageApp: in हिंदी + English and in हिंदी no Tamil script
// and no lang="ta" anywhere (header, findings, items, questions, confirmation, voice panel, a mic error); a Tamil case
// renders Tamil as before; moving between the two cases switches the workspace language with the same stored choice.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { CustomerView, MechanicView, RateCardEntry } from '../../../server/view-types.ts';
import { GarageApp } from './GarageApp.tsx';
import { HI_CUSTOMER_NAME, HI_G, hindiWorkspacePair } from './hindi-garage-strings.ts';
import { G, type GKey } from './strings.ts';

const TAMIL = /[஀-௿]/;
const TURN = 'ब्रेक पैड घिस गया है, तुरंत बदलना है। चेन ढीली है। हॉर्न बाद में देख सकते हैं।';
const TURN2 = 'क्लच केबल बदलना है।';
const ANSWER_HI = 'ब्रेक पैड तुरंत बदलना है, हॉर्न बाद में देख सकते हैं।';
const ANSWER_EN = 'The brake pad must be changed immediately; the horn can be checked later.';
const Q_EN = 'Can the horn wait?';
const Q_HI = 'क्या हॉर्न रुक सकता है?';

type Built = { view: MechanicView; card: RateCardEntry[] };
let hindi: Built;
let tamil: Built;

class FakeEventSource {
  constructor(public url: string) {}
  addEventListener() {}
  close() {}
}

// The server test kit is loaded by a non-literal path so the client typecheck (DOM lib) does not compile server code.
const KIT: string = '../../../server/test-kit.ts';
interface Res {
  readonly status: number;
  readonly body: Record<string, unknown> & { view?: unknown; case_id?: unknown; items?: unknown; preview_id?: unknown };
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
  stubStt(o: Record<string, unknown>): unknown;
  stubTranslate(m: Record<string, string>): unknown;
}

async function build(): Promise<void> {
  const { cmd, customerFor, login, makeKit, stubStt, stubTranslate } = (await import(KIT)) as KitModule;
  const kit = await makeKit({}, { stt: stubStt({ detected: 'hi-IN' }), translate: stubTranslate({ [ANSWER_HI]: ANSWER_EN, [ANSWER_EN]: ANSWER_HI, [Q_EN]: Q_HI }) });
  try {
    await login(kit);
    const g = kit.garage;
    const view = async (id: string) => (await g.get(`/api/cases/${id}`)).body.view as MechanicView;
    const turn = async (id: string, text: string) => expect((await g.post(`/api/cases/${id}/turns`).send({ command_id: cmd(), text })).status).toBe(200);
    // Hindi mechanic, English customer, default customer name: findings, sent items, a question answered, confirmed,
    // then a second turn whose finding stays pending.
    const hi = (await g.post('/api/cases').send({ command_id: cmd(), vehicle_label: 'Hindi bike', customer_name: 'Deepak', customer_language: 'en', mechanic_language: 'hi' })).body.case_id as string;
    await turn(hi, TURN);
    for (const f of (await view(hi)).findings) await g.post(`/api/cases/${hi}/findings/accept`).send({ command_id: cmd(), finding_id: f.finding_id });
    expect((await g.post(`/api/cases/${hi}/send`).send({ command_id: cmd() })).status).toBe(200);
    await new Promise((r) => setTimeout(r, 50));
    const { customer } = await customerFor(kit, hi);
    await customer.post('/api/me/questions').send({ command_id: cmd(), text: Q_EN });
    const q = (await view(hi)).questions[0]!;
    const pv = await g.post(`/api/cases/${hi}/answers/preview`).send({ text: ANSWER_HI, question_id: q.question_id });
    expect(pv.status).toBe(200);
    await g.post(`/api/cases/${hi}/answers`).send({ command_id: cmd(), text: ANSWER_HI, question_id: q.question_id, preview_id: pv.body.preview_id });
    let cv = (await customer.get('/api/me')).body.view as CustomerView;
    cv = (await customer.post('/api/me/selection').send({ command_id: cmd(), item_ids: cv.items.map((i) => i.item_id), deferred_item_ids: [] })).body.view as CustomerView;
    expect((await customer.post('/api/me/confirm').send({ command_id: cmd(), selection_id: cv.selection!.selection_id, expected_total_paise: cv.selection!.total_paise })).status).toBe(200);
    await turn(hi, TURN2);
    hindi = { view: await view(hi), card: (await g.get(`/api/rate-card?case_id=${hi}`)).body.items as RateCardEntry[] };
    // A Tamil case (the default), Hindi customer.
    const ta = (await g.post('/api/cases').send({ command_id: cmd(), vehicle_label: 'Tamil bike', customer_language: 'hi', customer_name: 'Deepak', customer_name_ta: 'தீபக்' })).body.case_id as string;
    await turn(ta, 'பிரேக் பேட் தேஞ்சிருக்கு, உடனே மாத்தணும்.');
    tamil = { view: await view(ta), card: (await g.get('/api/rate-card')).body.items as RateCardEntry[] };
  } finally {
    await kit.close();
  }
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
function serve(): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string) => {
      const url = String(input);
      if (url.startsWith('/api/garage/status')) return json({ configured: true, login_required: false, logged_in: true });
      if (url.startsWith('/api/config')) return json({ mode: 'live', liveAvailable: true, voice: true });
      if (url.startsWith('/api/rate-card')) return json({ items: url.includes(hindi.view.case_id) ? hindi.card : tamil.card });
      for (const b of [hindi, tamil]) if (url === `/api/cases/${b.view.case_id}`) return json({ view: b.view });
      return json({ code: 'NOT_FOUND', message: 'not found' }, 404);
    }),
  );
}

beforeAll(async () => {
  await build();
  Object.defineProperty(window, 'EventSource', { configurable: true, writable: true, value: FakeEventSource });
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {} }));
  serve();
}, 60000);
afterAll(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const casePath = (b: Built) => `/garage/case/${b.view.case_id}`;
const toggle = (c: HTMLElement) => c.querySelector('[data-display-toggle="mechanic"]')!.textContent ?? '';

describe('DEC-387: the server gives a Hindi case its Hindi labels and name; a Tamil case is unchanged', () => {
  it('Hindi case: label_hi on items and findings, customer_name_hi, confirmed.hi, Hindi rate-card labels', () => {
    expect(hindi.view.customer_name_hi).toBe('दीपक');
    expect(hindi.view.items.find((i) => i.key === 'brake_pad_set')!.label_hi).toBe('ब्रेक पैड सेट');
    expect(hindi.view.findings.every((f) => f.kind !== 'match' || typeof f.label_hi === 'string')).toBe(true);
    expect(hindi.view.confirmed?.hi).toMatch(/^दीपक ने ₹/);
    expect(hindi.card.find((c) => c.key === 'chain_set')).toMatchObject({ label_hi: 'चेन सेट' });
  });
  it('Tamil case: none of the DEC-387 fields', () => {
    expect('customer_name_hi' in tamil.view).toBe(false);
    expect(tamil.view.items.concat().every((i) => !('label_hi' in i))).toBe(true);
    expect(tamil.view.findings.every((f) => !('label_hi' in f))).toBe(true);
    expect(tamil.card.every((c) => !('label_hi' in c))).toBe(true);
  });
});

describe('DEC-387: the Hindi table', () => {
  it('every key has Hindi with the same numeric slots and no Tamil script; {c} names the customer language', () => {
    const slots = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).filter((x) => x !== 'name' && x !== 'nameTa' && x !== 'nameHi' && x !== 'c').sort();
    for (const k of Object.keys(G) as GKey[]) {
      expect(HI_G[k], k).not.toMatch(TAMIL);
      expect(slots(HI_G[k]), k).toEqual(slots(G[k].en));
      for (const c of ['en', 'te'] as const) {
        const p = hindiWorkspacePair(k, c);
        expect(p.hi, k).not.toMatch(/\{c\}|\{nameTa\}/);
        expect(p, k).not.toHaveProperty('ta');
      }
    }
    expect(hindiWorkspacePair('convCaption', 'te').hi).toContain(HI_CUSTOMER_NAME.te);
    expect(hindiWorkspacePair('fromHindi', 'en')).toEqual({ en: 'Machine-translated from English', hi: 'अंग्रेज़ी से मशीन अनुवाद' });
  });
});

describe('DEC-387: rendered workspace', () => {
  it.each(['both', 'native'] as const)('Hindi case in %s: Hindi throughout, no Tamil script, no lang="ta"', async (pref) => {
    window.localStorage.setItem('gl_display_mechanic', pref);
    const { container, unmount } = render(<GarageApp path={casePath(hindi)} />);
    await waitFor(() => expect(container.querySelector('[data-guide-target="case-header"]')).toBeTruthy());
    await waitFor(() => expect(container.querySelector('[data-voice-layer="mechanic"]')).toBeTruthy());
    expect(toggle(container)).toContain('हिंदी');
    expect(container.textContent).toContain('दीपक');
    expect(container.textContent).toContain('ब्रेक पैड सेट');
    expect(container.textContent).toContain(hindi.view.confirmed!.hi!);
    expect(container.textContent).toContain(HI_G.findTitle);
    // A mic error (jsdom has no MediaRecorder): the plain line is Hindi too.
    const speak = screen.getAllByRole('button').find((b) => b.textContent?.includes(HI_G.recordTa));
    expect(speak).toBeTruthy();
    await act(async () => void fireEvent.click(speak!));
    const micLines = (['micUnsupported', 'micInsecure', 'micPermission', 'micNone', 'micFailed'] as const).map((k) => HI_G[k]);
    await waitFor(() => expect(micLines.some((l) => container.textContent!.includes(l)), container.querySelector('[role="alert"], .error-line')?.textContent ?? container.textContent!.slice(0, 2000)).toBe(true));
    // Every tab of a narrow workspace is in the DOM when wide; the conversation and session modules render too.
    for (const label of [HI_G.tabConversation, HI_G.tabSession]) {
      const tab = screen.queryAllByRole('tab').find((t) => t.textContent?.includes(label));
      if (tab) await act(async () => void fireEvent.click(tab));
      expect(container.textContent).not.toMatch(TAMIL);
    }
    expect(document.body.textContent).not.toMatch(TAMIL);
    expect(document.querySelector('[lang="ta"]')).toBeNull();
    if (pref === 'native') expect(container.textContent).not.toContain('Repair items for');
    else expect(container.textContent).toContain('Repair items for');
    unmount();
  });

  it('Tamil case renders Tamil as before; moving between the cases switches the language, the stored choice stays', async () => {
    window.localStorage.setItem('gl_display_mechanic', 'both');
    const { container, rerender } = render(<GarageApp path={casePath(tamil)} />);
    await waitFor(() => expect(container.querySelector('[data-guide-target="case-header"]')).toBeTruthy());
    expect(toggle(container)).toContain('தமிழ்');
    expect(container.textContent).toContain(G.findTitle.ta!);
    expect(container.textContent).toContain('தீபக்');
    expect(document.querySelector('[lang="ta"]')).toBeTruthy();
    rerender(<GarageApp path={casePath(hindi)} />);
    await waitFor(() => expect(toggle(container)).toContain('हिंदी'));
    await waitFor(() => expect(container.textContent).toContain(HI_G.findTitle));
    expect(container.textContent).not.toMatch(TAMIL);
    rerender(<GarageApp path={casePath(tamil)} />);
    await waitFor(() => expect(toggle(container)).toContain('தமிழ்'));
    await waitFor(() => expect(container.textContent).toContain(G.findTitle.ta!));
    expect(window.localStorage.getItem('gl_display_mechanic')).toBe('both');
  });
});
