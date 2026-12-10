// Lane A (DEC-203): the voice-command grammar, table-driven. Each row: what was said, who said it, on which
// screen, and the one command expected (or none). Plus the A.4 property: random text never reaches a VOICE_NEVER control.
import { readFileSync } from 'node:fs';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { COMMAND_ACTIONS, VOICE_NEVER, voiceAction } from '../../client/src/lib/voice/registry.ts';
import { phraseInTranscript } from '../engine/phrase.ts';
import { parseCommand, type CommandContext, type CommandItem, type CustomerScreen, type MechanicScreen, type ParseResult, spokenUrgency } from './commands.ts';

interface CardItem {
  key: string;
  labels: { en: string; hi: string; ta: string };
  aliases: string[];
  aliases_hi?: string[];
}
const card = (JSON.parse(readFileSync('config/rate-card.json', 'utf8')) as { items: CardItem[] }).items;
const mechanicItems: CommandItem[] = card.map((i) => ({ key: i.key, names: [...i.aliases, i.labels.en, i.labels.ta] }));
const customerItems: CommandItem[] = card.filter((i) => ['brake_pad_set', 'chain_set', 'horn'].includes(i.key)).map((i) => ({ key: i.key, names: [...(i.aliases_hi ?? []), i.labels.hi, i.labels.en] }));

const M = (screen: MechanicScreen = 'findings'): CommandContext => ({ role: 'mechanic', screen, items: mechanicItems, findings: ['brake_pad_set', 'horn'], caseItems: ['chain_set'] });
const C = (screen: CustomerScreen = 'items'): CommandContext => ({ role: 'customer', screen, items: customerItems });

type Row = readonly [text: string, ctx: CommandContext, expected: ParseResult];
const none = { none: true } as const;

const ROWS: readonly Row[] = [
  // the six first: accept (with urgency and quantity)
  ['பிரேக் பேட் சேர்', M(), { command: 'accept', args: { key: 'brake_pad_set' } }],
  ['brake pad ok', M(), { command: 'accept', args: { key: 'brake_pad_set' } }],
  ['accept brake pad urgent', M(), { command: 'accept', args: { key: 'brake_pad_set', urgency: 'urgent' } }],
  ['பிரேக் பேட் அவசரம் ரெண்டு எடுத்துக்கோ', M(), { command: 'accept', args: { key: 'brake_pad_set', urgency: 'urgent', qty: 2 } }],
  ['horn அப்புறம் பார்க்கலாம்', M(), { command: 'accept', args: { key: 'horn', urgency: 'can_wait' } }],
  ['accept', M(), { command: 'accept', args: {} }],
  ['எடுத்துக்கோ அவசரம்', M(), { command: 'accept', args: { urgency: 'urgent' } }],
  // add item (no finding of that item waiting)
  ['add spark plug', M(), { command: 'add_item', args: { key: 'spark_plug' } }],
  ['clutch cable போடு ரெண்டு', M(), { command: 'add_item', args: { key: 'clutch_cable', qty: 2 } }],
  ['spark plug urgent add', M(), { command: 'add_item', args: { key: 'spark_plug', urgency: 'urgent' } }],
  // translate again
  ['திரும்ப translate பண்ணு', M('conversation'), { command: 'translate_again', args: {} }],
  ['translate again', M('conversation'), { command: 'translate_again', args: {} }],
  ['retranslate', M(), { command: 'translate_again', args: {} }],
  // next / back
  ['அடுத்து', M(), { command: 'next', args: {} }],
  ['back', M(), { command: 'back', args: {} }],
  ['आगे', C(), { command: 'next', args: {} }],
  ['वापस', C('choose'), { command: 'back', args: {} }],
  // replay Hindi audio
  ['फिर से सुनाओ', C('review'), { command: 'replay', args: {} }],
  ['ब्रेक दोबारा सुनाओ', C(), { command: 'replay', args: { key: 'brake_pad_set' } }],
  ['play again', C(), { command: 'replay', args: {} }],
  // budget N
  ['मेरा बजट सात सौ', C('budget'), { command: 'budget', args: { amount_paise: 70000 } }],
  ['सात सौ तक', C(), { command: 'budget', args: { amount_paise: 70000 } }],
  ['budget 700', C(), { command: 'budget', args: { amount_paise: 70000 } }],
  ['बजट दो लाख', C(), none],
  // the rest of the A.3 table
  ['சரியா இருக்கு', M(), { command: 'use_transcript', args: {} }],
  ['ok anuppu', M(), { command: 'use_transcript', args: {} }],
  ['அழி', M(), { command: 'discard', args: {} }],
  ['அவசரம்', M(), { command: 'set_urgency', args: { urgency: 'urgent' } }],
  ['ரெண்டு', M(), { command: 'set_qty', args: { qty: 2 } }],
  ['horn வேண்டாம்', M(), { command: 'dismiss', args: { key: 'horn' } }],
  ['பிரேக் பேட் எடுத்துடு', M(), { command: 'dismiss', args: { key: 'brake_pad_set' } }],
  ['chain remove', M(), { command: 'remove_item', args: { key: 'chain_set' } }],
  ['change price of chain set to 400', M(), { command: 'edit_price', args: { key: 'chain_set' } }],
  ['செயின் விலை மாத்து', M(), { command: 'edit_price', args: { key: 'chain_set' } }],
  ['chain quantity 3', M(), { command: 'change_qty', args: { key: 'chain_set', qty: 3 } }],
  ['check translation', M('conversation'), { command: 'check_translation', args: {} }],
  ['கேள்விகள்', M(), { command: 'go_tab', args: { tab: 'conversation' } }],
  ['open receipt', M(), { command: 'open_receipt', args: {} }],
  ['सवाल पूछना है', C(), { command: 'ask', args: {} }],
  ['भेज दो', C(), { command: 'send_question', args: {} }],
  ['विकल्प दिखाओ', C(), { command: 'choose', args: { keys: [] } }],
  ['ब्रेक और चेन', C('choose'), { command: 'choose', args: { keys: ['brake_pad_set', 'chain_set'] } }],
  ['english', C(), { command: 'locale', args: { locale: 'en' } }],
  ['रुको', C(), { command: 'cancel', args: {} }],
  ['வேண்டாம்', M(), { command: 'cancel', args: {} }],
  // negatives: never send, never confirm, never a price, ambiguity does nothing
  ['anuppu', M(), { command: 'refuse_send', args: {} }],
  ['அனுப்பு', M(), { command: 'refuse_send', args: {} }],
  ['send to customer', M(), { command: 'refuse_send', args: {} }],
  ['இந்த translation use பண்ணு', M(), { command: 'refuse_tap', args: {} }],
  ['create link', M('session'), { command: 'refuse_tap', args: {} }],
  ['override', M('conversation'), { command: 'refuse_tap', args: {} }],
  ['confirm', C('review'), { command: 'refuse_confirm', args: {} }],
  ['हाँ', C('review'), { command: 'refuse_confirm', args: {} }],
  ['पक्का', C('review'), { command: 'refuse_confirm', args: {} }],
  ['हाँ कर दो', C('review'), { command: 'refuse_confirm', args: {} }],
  ['ok', M(), none],
  ['சரி', M(), none],
  ['brake pad chain ok', M(), none],
  ['accept spark plug', M(), none],
  ['', M(), none],
  ['இன்னைக்கு வெயில் அதிகம்', M(), none],
  ['मौसम अच्छा है', C(), none],
];

describe('parseCommand: the voice grammar (DEC-203, audit A.3)', () => {
  it.each(ROWS.map((r, i) => [i, ...r] as const))('row %i: %s', (_i, text, ctx, expected) => {
    expect(parseCommand(text, ctx)).toEqual(expected);
  });

  it('never carries a price: a spoken amount in a price command is dropped (GL-6)', () => {
    const out = parseCommand('brake pad price 400 rupees change', M());
    expect(out).toEqual({ command: 'edit_price', args: { key: 'brake_pad_set' } });
  });

  it('is pure: the same text and context give the same result', () => {
    for (const [text, ctx] of ROWS) expect(parseCommand(text, ctx)).toEqual(parseCommand(text, ctx));
  });
});

describe('A.4 property: no text ever resolves to a VOICE_NEVER control', () => {
  const never = new Set<string>(VOICE_NEVER);
  const words = ['send', 'anuppu', 'confirm', 'हाँ', 'पक्का', 'override', 'link', 'logout', 'delete', 'ok', 'accept', 'brake pad', 'ब्रेक', 'सात सौ', 'budget', 'translate', 'again', 'அவசரம்', 'ரெண்டு', 'வேண்டாம்', 'भेजो', 'price', '400', 'use this'];
  const text = fc.oneof(fc.string({ maxLength: 40 }), fc.array(fc.constantFrom(...words), { maxLength: 6 }).map((w) => w.join(' ')));
  const ctx = fc.constantFrom(M(), M('conversation'), M('session'), M('list'), C(), C('review'), C('choose'), C('budget'));
  it('random strings and word salads', () => {
    fc.assert(
      fc.property(text, ctx, (t, c) => {
        const out = parseCommand(t, c);
        if ('none' in out) return true;
        return COMMAND_ACTIONS[out.command].every((id) => !never.has(voiceAction(id).dataAction));
      }),
      { seed: Number(process.env['FC_SEED'] ?? 20261128), numRuns: Number(process.env['FC_RUNS'] ?? 400) },
    );
  });
});

describe('DEC-300: spokenUrgency (the urgency words of a spoken command, GL-10)', () => {
  it('returns the stated urgency and a phrase the engine finds in the same words', () => {
    for (const [text, urgency] of [['பிரேக் பேட் அவசரம் ரெண்டு எடுத்துக்கோ', 'urgent'], ['Chain urgent.', 'urgent'], ['horn அப்புறம் பார்த்துக்கலாம், accept பண்ணு', 'can_wait'], ['Brake pad, can wait!', 'can_wait']] as const) {
      const r = spokenUrgency(text);
      expect(r?.urgency).toBe(urgency);
      expect(phraseInTranscript(r!.phrase, text)).toBe(true);
    }
  });
  it('is conservative: nothing for no urgency word, a negation, or both signals', () => {
    for (const text of ['Accept brake pad.', 'அவசரம் இல்லை', 'chain urgent இல்ல', 'urgent or later', '']) expect(spokenUrgency(text)).toBeNull();
  });
});
