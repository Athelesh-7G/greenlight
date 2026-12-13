// taps-and-stats Task B: the next-step bar's logic (one pure function per side). Every phrase it shows is one the
// closed grammar already parses to the intended command, and no tap-only control ever gets a phrase (GL-1, GL-2).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { MechanicView } from '../../server/view-types.ts';
import { parseCommand, type CommandContext } from '../../src/understand/commands.ts';
import { reviewView } from './customer/fixtures.ts';
import { customerNextStep, spokenName, type CustomerPageFacts } from './customer/next-step.ts';
import { garageNextStep, type GaragePageFacts } from './garage/next-step.ts';
import { isTapOnly } from './lib/voice/registry.ts';

const card = JSON.parse(readFileSync(new URL('../../config/rate-card.json', import.meta.url), 'utf8')) as { items: { key: string; labels: { en: string; hi: string }; aliases?: string[]; aliases_hi?: string[] }[] };
const custItems = card.items.map((i) => ({ key: i.key, names: [...(i.aliases_hi ?? []), i.labels.hi, i.labels.en] }));
const mechItems = card.items.map((i) => ({ key: i.key, names: [i.labels.en, ...(i.aliases ?? [])] }));
const custCtx = (screen: string): CommandContext => ({ role: 'customer', screen, items: custItems }) as CommandContext;
const mechCtx = (screen: string): CommandContext => ({ role: 'mechanic', screen, items: mechItems, findings: ['brake_pad_set'], caseItems: [] }) as CommandContext;

const cf = (f: Partial<CustomerPageFacts>): CustomerPageFacts => ({ step: 'items', heard: null, picked: 0, shownTotalPaise: null, ...f });
const fresh = () => ({ ...reviewView({ budget_paise: null }), selection: null });

describe('customer next step (Task B)', () => {
  it('items without a budget: Listen, say "listen" then "go to budget"; with a budget: Choose the work', () => {
    expect(customerNextStep(fresh(), cf({}))).toEqual({ target: 'listen-item', label: { kind: 'key', key: 'listen' }, say: ['listen', 'go to budget'] });
    expect(customerNextStep({ ...fresh(), budget_paise: 70000 }, cf({}))?.target).toBe('choose');
  });
  it('final-polish: no item can be heard (an English customer, no English voice): the bar names Choose, never a missing Listen', () => {
    const v = fresh();
    expect(customerNextStep({ ...v, items: v.items.map((i) => ({ ...i, has_audio: false })) }, cf({}))?.target).toBe('choose');
  });
  it('Choose with ticks: "Tap Confirm ₹570" with the shown total and no phrase; without ticks: an item name', () => {
    const n = customerNextStep(fresh(), cf({ step: 'choose', picked: 2, shownTotalPaise: 57000 }));
    expect(n).toEqual({ target: 'confirm', label: { kind: 'confirm', amountPaise: 57000 }, say: [] });
    expect(customerNextStep(fresh(), cf({ step: 'choose' }))?.say).toEqual(['brake pad set']);
  });
  it('Review fallback: Confirm with the selection total; done: the receipt; an open "What I heard" comes first', () => {
    expect(customerNextStep(reviewView(), cf({ step: 'review' }))?.label).toEqual({ kind: 'confirm', amountPaise: 57000 });
    expect(customerNextStep({ ...reviewView({}, 'CONFIRMED'), has_receipt: true }, cf({ step: 'done' }))?.target).toBe('open-receipt');
    expect(customerNextStep(fresh(), cf({ heard: 'question' }))).toEqual({ target: 'send-question', label: { kind: 'key', key: 'sendQuestion' }, say: [] });
    expect(customerNextStep(fresh(), cf({ step: 'receipt' }))).toBeNull();
  });
  it('every phrase parses in the grammar to the intended command; tap-only targets never get one', () => {
    const cases: Array<[ReturnType<typeof customerNextStep>, string]> = [
      [customerNextStep(fresh(), cf({})), 'items'],
      [customerNextStep({ ...fresh(), budget_paise: 70000 }, cf({})), 'items'],
      [customerNextStep(fresh(), cf({ step: 'budget' })), 'budget'],
      [customerNextStep({ ...fresh(), budget_paise: 70000 }, cf({ step: 'budget' })), 'budget'],
      [customerNextStep(fresh(), cf({ step: 'choose' })), 'choose'],
      [customerNextStep({ ...reviewView({}, 'CONFIRMED'), has_receipt: true }, cf({ step: 'done' })), 'done'],
      [customerNextStep(fresh(), cf({ step: 'choose', picked: 1, shownTotalPaise: 45000 })), 'choose'],
      [customerNextStep(fresh(), cf({ heard: 'selection' })), 'items'],
    ];
    const want: Record<string, string> = { listen: 'replay', 'go to budget': 'go_section', choose: 'choose', 'budget 700': 'budget', receipt: 'go_section', 'brake pad set': 'choose' };
    for (const [n, screen] of cases) {
      if (!n) continue;
      if (isTapOnly(n.target)) expect(n.say).toEqual([]);
      for (const phrase of n.say) {
        const r = parseCommand(phrase, custCtx(screen));
        expect('command' in r ? r.command : null, phrase).toBe(want[phrase]);
      }
    }
  });
  it('the spoken name of every rate-card item ticks that item', () => {
    for (const i of card.items) {
      const r = parseCommand(spokenName(i.labels.en), custCtx('choose'));
      expect(r, i.labels.en).toMatchObject({ command: 'choose', args: { keys: [i.key] } });
    }
  });
});

const mv = (o: Partial<MechanicView> = {}): MechanicView =>
  ({ integrity: 'OK', findings: [], items: [], turns: [], questions: [], unresolved: 0, link: { status: 'none', at: null }, has_receipt: false, mode: 'live', ...o }) as unknown as MechanicView;
const gf = (f: Partial<GaragePageFacts> = {}): GaragePageFacts => ({ transcript: null, answerPreview: null, goQuestionsVisible: false, ...f });
const item = (state: string) => ({ item_id: `i-${state}`, state }) as unknown as MechanicView['items'][number];

describe('garage next step (Task B)', () => {
  it('follows the case: record, transcript, findings, send, link, questions, receipt', () => {
    expect(garageNextStep(mv(), gf())?.target).toBe('record-findings');
    expect(garageNextStep(mv(), gf({ transcript: 'findings' }))).toEqual({ target: 'use-transcript', label: 'useTranscript', say: ['use transcript'] });
    expect(garageNextStep(mv({ findings: [{ status: 'pending' } as never], turns: [{} as never] }), gf())?.say).toEqual(['accept all']);
    expect(garageNextStep(mv({ items: [item('PROPOSED'), item('PROPOSED')], turns: [{} as never] }), gf())).toEqual({ target: 'send', label: 'sendN', vars: { n: 2 }, say: [] });
    expect(garageNextStep(mv({ items: [item('SENT')] }), gf())?.target).toBe('create-link');
    expect(garageNextStep(mv({ items: [item('SENT')], mode: 'sample' }), gf())).toBeNull();
    const asked = mv({ items: [item('SENT')], link: { status: 'active', at: null }, questions: [{ answers: [] } as never] });
    expect(garageNextStep(asked, gf({ goQuestionsVisible: true }))?.say).toEqual(['go to questions']);
    expect(garageNextStep(asked, gf({ transcript: 'answer' }))?.target).toBe('check-translation');
    expect(garageNextStep(asked, gf({ answerPreview: 'pass' }))).toEqual({ target: 'send-answer', label: 'sendAnswer', say: [] });
    expect(garageNextStep(mv({ items: [item('APPROVED')], has_receipt: true, link: { status: 'active', at: null } }), gf())?.say).toEqual(['open receipt']);
  });
  it('a meaning-check warning is never nudged (the decision is the mechanic\'s); a broken ledger shows nothing', () => {
    expect(garageNextStep(mv({ questions: [{ answers: [] } as never] }), gf({ answerPreview: 'warn' }))).toBeNull();
    expect(garageNextStep(mv({ integrity: 'BROKEN' }), gf({ transcript: 'findings' }))).toBeNull();
  });
  it('every phrase parses to the intended command; tap-only targets never get one', () => {
    const want: Record<string, string> = { 'use transcript': 'use_transcript', 'accept all': 'accept_all', 'check translation': 'check_translation', 'go to questions': 'go_panel', 'open receipt': 'open_receipt' };
    const states = [gf({ transcript: 'findings' }), gf({ transcript: 'answer' }), gf({ answerPreview: 'pass' }), gf({ goQuestionsVisible: true }), gf()];
    const views = [mv(), mv({ findings: [{ status: 'pending' } as never] }), mv({ items: [item('PROPOSED')] }), mv({ items: [item('SENT')], questions: [{ answers: [] } as never], link: { status: 'active', at: null } }), mv({ items: [item('APPROVED')], has_receipt: true })];
    for (const v of views)
      for (const f of states) {
        const n = garageNextStep(v, f);
        if (!n) continue;
        if (isTapOnly(n.target)) expect(n.say).toEqual([]);
        for (const phrase of n.say) {
          const r = parseCommand(phrase, mechCtx('findings'));
          expect('command' in r ? r.command : null, phrase).toBe(want[phrase]);
        }
      }
  });
});
