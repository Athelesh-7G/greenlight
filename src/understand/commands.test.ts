// Voice grammar v2 (DEC-203, DEC-305), table-driven. Each row: what was said, the context, and the commands expected
// in spoken order (or none). Rows 1-11 are the ten real transcripts from the wave-1 device test. Plus the policy-v2
// property: no utterance ever produces a voice-run (clicked) action on a tap-only control.
import { readFileSync } from 'node:fs';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { COMMAND_ACTIONS, isTapOnly, voiceAction } from '../../client/src/lib/voice/registry.ts';
import { phraseInTranscript } from '../engine/phrase.ts';
import { parseCommand, parseUtterance, priceIn, spokenUrgency, type Command, type CommandContext, type CommandItem, type CustomerScreen, type MechanicScreen } from './commands.ts';

interface CardItem {
  key: string;
  labels: { en: string; hi: string; ta: string };
  aliases: string[];
  aliases_hi?: string[];
}
const card = (JSON.parse(readFileSync('config/rate-card.json', 'utf8')) as { items: CardItem[] }).items;
const mechanicItems: CommandItem[] = card.map((i) => ({ key: i.key, names: [...i.aliases, i.labels.en, i.labels.ta] }));
const customerItems: CommandItem[] = card.filter((i) => ['brake_pad_set', 'chain_set', 'horn'].includes(i.key)).map((i) => ({ key: i.key, names: [...(i.aliases_hi ?? []), i.labels.hi, i.labels.en] }));

/** Findings brake pad + horn undecided; chain set already a repair item. */
const M = (screen: MechanicScreen = 'findings'): CommandContext => ({ role: 'mechanic', screen, items: mechanicItems, findings: ['brake_pad_set', 'horn'], caseItems: ['chain_set'] });
/** The wave-1 device test: brake pad and chain both undecided findings. */
const MF: CommandContext = { role: 'mechanic', screen: 'findings', items: mechanicItems, findings: ['brake_pad_set', 'chain_set'], caseItems: [] };
const C = (screen: CustomerScreen = 'items'): CommandContext => ({ role: 'customer', screen, items: customerItems });

type Row = readonly [text: string, ctx: CommandContext, expected: readonly Command[]];
const NONE: readonly Command[] = [];
const accept = (key?: string, extra: object = {}): Command => ({ command: 'accept', args: { ...(key ? { key } : {}), ...extra } });
const tap = (target: string): Command => ({ command: 'tap', args: { target } }) as Command;
const panel = (p: string): Command => ({ command: 'go_panel', args: { panel: p } }) as Command;
const plain = (command: string): Command => ({ command, args: {} }) as Command;
const UNDO = plain('undo');
const STOP = plain('stop_listening');

const ROWS: readonly Row[] = [
  // the ten real transcripts (wave-1 device test)
  ['Brake pad accept பண்ணிக்கோ.', MF, [accept('brake_pad_set')]],
  ['அனுப்பு.', MF, [tap('send')]],
  ['Accept chain.', MF, [accept('chain_set')]],
  ['Chain cancel பண்ணிரு.', MF, [{ command: 'dismiss', args: { key: 'chain_set' } }]],
  ['Chain cancel பண்ணிரு.', M(), [{ command: 'remove_item', args: { key: 'chain_set' } }]],
  ['Accept brake pad.', MF, [accept('brake_pad_set')]],
  ['கேள்விகள்.', MF, [panel('conversation')]],
  ['அடுத்து', MF, [plain('next')]],
  ['Back.', MF, [plain('back')]],
  ['Add another chain set from repair items.', M(), [{ command: 'add_more', args: { key: 'chain_set' } }]],
  ['Chain set இன்னொன்னு add பண்ணிக்கோ.', M(), [{ command: 'add_more', args: { key: 'chain_set' } }]],
  // accept, with urgency and quantity
  ['பிரேக் பேட் சேர்', M(), [accept('brake_pad_set')]],
  ['brake pad ok', M(), [accept('brake_pad_set')]],
  ['accept brake pad urgent', M(), [accept('brake_pad_set', { urgency: 'urgent' })]],
  ['பிரேக் பேட் அவசரம் ரெண்டு எடுத்துக்கோ', M(), [accept('brake_pad_set', { urgency: 'urgent', qty: 2 })]],
  ['horn அப்புறம் பார்க்கலாம்', M(), [accept('horn', { urgency: 'can_wait' })]],
  ['accept', M(), [accept()]],
  ['எடுத்துக்கோ அவசரம்', M(), [accept(undefined, { urgency: 'urgent' })]],
  // accept all: one accept per undecided finding
  ['accept all', M(), [accept('brake_pad_set'), accept('horn')]],
  ['எல்லாம் எடுத்துக்கோ', M(), [accept('brake_pad_set'), accept('horn')]],
  // add item (no finding of that item waiting)
  ['add spark plug', M(), [{ command: 'add_item', args: { key: 'spark_plug' } }]],
  ['clutch cable போடு ரெண்டு', M(), [{ command: 'add_item', args: { key: 'clutch_cable', qty: 2 } }]],
  ['spark plug urgent add', M(), [{ command: 'add_item', args: { key: 'spark_plug', urgency: 'urgent' } }]],
  // another / one more
  ['one more chain', M(), [{ command: 'add_more', args: { key: 'chain_set' } }]],
  ['மேலும் spark plug', M(), [{ command: 'add_more', args: { key: 'spark_plug' } }]],
  ['chain एक और', M(), [{ command: 'add_more', args: { key: 'chain_set' } }]],
  // remove / dismiss with an item; undo alone
  ['horn வேண்டாம்', M(), [{ command: 'dismiss', args: { key: 'horn' } }]],
  ['பிரேக் பேட் எடுத்துடு', M(), [{ command: 'dismiss', args: { key: 'brake_pad_set' } }]],
  ['delete horn', M(), [{ command: 'dismiss', args: { key: 'horn' } }]],
  ['chain remove', M(), [{ command: 'remove_item', args: { key: 'chain_set' } }]],
  ['cancel chain', M(), [{ command: 'remove_item', args: { key: 'chain_set' } }]],
  ['chain हटाओ', M(), [{ command: 'remove_item', args: { key: 'chain_set' } }]],
  ['வேண்டாம்', M(), [UNDO]],
  ['cancel', M(), [UNDO]],
  ['cancel that', M(), [UNDO]],
  ['undo', M(), [UNDO]],
  ['வேண்டாம் அதை', M(), [UNDO]],
  ['रद्द', C(), [UNDO]],
  // panels
  ['questions', M(), [panel('conversation')]],
  ['सवाल', M(), [panel('conversation')]],
  ['go to findings', M(), [panel('findings')]],
  ['add item', M(), [panel('add')]],
  ['repair items', M(), [panel('items')]],
  ['authorised work', M(), [panel('decision')]],
  ['customer link', M(), [panel('session')]],
  ['conversation log', M(), [panel('log')]],
  ['open receipt', M(), [plain('open_receipt')]],
  // next / back
  ['அடுத்தது', M(), [plain('next')]],
  ['अगला', C(), [plain('next')]],
  ['பின்னால்', M(), [plain('back')]],
  ['वापस', C('choose'), [plain('back')]],
  // several actions in one breath, item carried
  ['brake pad accept, chain remove, horn dismiss', M(), [accept('brake_pad_set'), { command: 'remove_item', args: { key: 'chain_set' } }, { command: 'dismiss', args: { key: 'horn' } }]],
  ['accept brake pad and horn', M(), [accept('brake_pad_set'), accept('horn')]],
  ['brake pad accept பிறகு horn வேண்டாம்', M(), [accept('brake_pad_set'), { command: 'dismiss', args: { key: 'horn' } }]],
  ['brake pad accept, urgent', M(), [accept('brake_pad_set', { urgency: 'urgent' })]],
  ['accept brake pad, then add spark plug', M(), [accept('brake_pad_set'), { command: 'add_item', args: { key: 'spark_plug' } }]],
  // stop listening (never a bare stop)
  ['stop listening', M(), [STOP]],
  ['listening stop', C(), [STOP]],
  ['கேட்பதை நிறுத்து', M(), [STOP]],
  ['सुनना बंद करो', C(), [STOP]],
  ['stop', M(), NONE],
  ['நிறுத்து', M(), NONE],
  ['रुको', C(), NONE],
  // price: prepare only, the number parsed in code
  ['change price of chain set to 400', M(), [{ command: 'edit_price', args: { key: 'chain_set', rupees: 400 } }]],
  ['செயின் விலை மாத்து', M(), [{ command: 'edit_price', args: { key: 'chain_set' } }]],
  ['chain விலை நூத்தி அம்பது', M(), [{ command: 'edit_price', args: { key: 'chain_set', rupees: 150 } }]],
  ['chain price ரெண்டாயிரம்', M(), [{ command: 'edit_price', args: { key: 'chain_set', rupees: 2000 } }]],
  ['chain कीमत डेढ़ सौ', M(), [{ command: 'edit_price', args: { key: 'chain_set', rupees: 150 } }]],
  ['chain price 1,200', M(), [{ command: 'edit_price', args: { key: 'chain_set', rupees: 1200 } }]],
  ['chain price twelve hundred', M(), [{ command: 'edit_price', args: { key: 'chain_set', rupees: 1200 } }]],
  ['chain price', M(), [{ command: 'edit_price', args: { key: 'chain_set' } }]],
  ['price', M(), NONE],
  // urgency and quantity words
  ['அவசரம்', M(), [{ command: 'set_urgency', args: { urgency: 'urgent' } }]],
  ['तुरंत', M(), [{ command: 'set_urgency', args: { urgency: 'urgent' } }]],
  ['can wait', M(), [{ command: 'set_urgency', args: { urgency: 'can_wait' } }]],
  ['ரெண்டு', M(), [{ command: 'set_qty', args: { qty: 2 } }]],
  ['மூணு', M(), [{ command: 'set_qty', args: { qty: 3 } }]],
  ['five', M(), [{ command: 'set_qty', args: { qty: 5 } }]],
  ['पाँच', M(), [{ command: 'set_qty', args: { qty: 5 } }]],
  ['பதினஞ்சு', M(), [{ command: 'set_qty', args: { qty: 15 } }]],
  ['twenty', M(), [{ command: 'set_qty', args: { qty: 20 } }]],
  ['chain quantity 3', M(), [{ command: 'change_qty', args: { key: 'chain_set', qty: 3 } }]],
  // transcript and translation controls
  ['சரியா இருக்கு', M(), [plain('use_transcript')]],
  ['ok anuppu', M(), [plain('use_transcript')]],
  ['அழி', M(), [plain('discard')]],
  ['திரும்ப translate பண்ணு', M('conversation'), [plain('translate_again')]],
  ['translate again', M('conversation'), [plain('translate_again')]],
  ['retranslate', M(), [plain('translate_again')]],
  ['check translation', M('conversation'), [plain('check_translation')]],
  ['இந்த translation use பண்ணு', M('conversation'), [plain('apply_reason')]],
  // tap-only: highlighted, never pressed
  ['anuppu', M(), [tap('send')]],
  ['send to customer', M(), [tap('send')]],
  ['send answer', M('conversation'), [tap('send-answer')]],
  ['create link', M('session'), [tap('create-link')]],
  ['override', M('conversation'), [tap('override')]],
  ['delete case', M(), [tap('delete-case')]],
  ['logout', M(), [tap('logout')]],
  ['confirm', C('review'), [tap('confirm')]],
  ['हाँ', C('review'), [tap('confirm')]],
  ['पक्का', C('review'), [tap('confirm')]],
  ['हाँ कर दो', C('review'), [tap('confirm')]],
  ['भेज दो', C(), [tap('send-question')]],
  ['review', C('choose'), [tap('review')]],
  ['नहीं', C('choose'), [tap('decline')]],
  ['please send this to the customer right now okay', M(), NONE],
  // customer
  ['फिर से सुनाओ', C('review'), [{ command: 'replay', args: {} }]],
  ['ब्रेक दोबारा सुनाओ', C(), [{ command: 'replay', args: { key: 'brake_pad_set' } }]],
  ['जवाब फिर से सुनाओ', C(), [{ command: 'replay', args: { what: 'answer' } }]],
  ['play again', C(), [{ command: 'replay', args: {} }]],
  ['मेरा बजट सात सौ', C('budget'), [{ command: 'budget', args: { amount_paise: 70000 } }]],
  ['सात सौ तक', C(), [{ command: 'budget', args: { amount_paise: 70000 } }]],
  ['budget 700', C(), [{ command: 'budget', args: { amount_paise: 70000 } }]],
  ['बजट दो लाख', C(), NONE],
  ['सवाल पूछना है', C(), [{ command: 'record_question', args: { on: true } }]],
  ['stop recording', C(), [{ command: 'record_question', args: { on: false } }]],
  ['विकल्प दिखाओ', C(), [{ command: 'choose', args: { keys: [] } }]],
  ['ब्रेक और चेन', C('choose'), [{ command: 'choose', args: { keys: ['brake_pad_set', 'chain_set'] } }]],
  ['chain हटाओ', C('choose'), [{ command: 'unchoose', args: { keys: ['chain_set'] } }]],
  ['english', C(), [{ command: 'locale', args: { locale: 'en' } }]],
  ['हिंदी', C(), [{ command: 'locale', args: { locale: 'hi' } }]],
  // nothing
  ['ok', M(), NONE],
  ['சரி', M(), NONE],
  ['brake pad chain ok', M(), NONE],
  ['accept spark plug', M(), NONE],
  ['', M(), NONE],
  ['இன்னைக்கு வெயில் அதிகம்', M(), NONE],
  ['मौसम अच्छा है', C(), NONE],
];

describe('parseUtterance: the voice grammar v2 (DEC-203, DEC-305)', () => {
  it('has at least 60 rows', () => expect(ROWS.length).toBeGreaterThanOrEqual(60));

  it.each(ROWS.map((r, i) => [i, ...r] as const))('row %i: %s', (_i, text, ctx, expected) => {
    const out = parseUtterance(text, ctx);
    expect('none' in out ? [] : out.commands).toEqual(expected);
  });

  it('is pure: the same text and context give the same result', () => {
    for (const [text, ctx] of ROWS) expect(parseUtterance(text, ctx)).toEqual(parseUtterance(text, ctx));
  });

  it('parseCommand still reads a single command', () => {
    expect(parseCommand('Accept brake pad.', M())).toEqual(accept('brake_pad_set'));
  });
});

describe('priceIn: deterministic rupee amounts (GL-6: prepare only)', () => {
  it.each([
    ['450', 450], ['₹1,200', 1200], ['१२००', 1200], ['one hundred fifty', 150], ['बारह सौ', 1200], ['ஆயிரத்து இருநூறு', 1200],
    ['நூத்தி அம்பது', 150], ['ரெண்டாயிரம்', 2000], ['डेढ़ सौ', 150], ['ढाई सौ', 250], ['99999', 99999],
  ] as const)('%s -> %i', (text, rupees) => expect(priceIn(text)).toBe(rupees));
  it.each(['', 'price', '100000', '0'])('%s -> nothing', (text) => expect(priceIn(text)).toBeUndefined());
});

describe('policy v2 property: no utterance ever runs a tap-only control', () => {
  const words = ['send', 'anuppu', 'அனுப்பு', 'confirm', 'हाँ', 'पक्का', 'भेजो', 'override', 'link', 'create link', 'logout', 'delete case', 'review', 'नहीं', 'ok', 'accept', 'accept all', 'brake pad', 'chain', 'ब्रेक', 'सात सौ', 'budget', 'translate', 'again', 'அவசரம்', 'ரெண்டு', 'வேண்டாம்', 'price', '400', 'use this', ',', 'and', 'பிறகு', 'और', 'another', 'cancel', 'stop listening'];
  const text = fc.oneof(fc.string({ maxLength: 40 }), fc.array(fc.constantFrom(...words), { maxLength: 8 }).map((w) => w.join(' ')));
  const ctx = fc.constantFrom(M(), M('conversation'), M('session'), M('list'), MF, C(), C('review'), C('choose'), C('budget'));
  it('every action a parsed command can reach on a tap-only control is a highlight (prepare), never a click', () => {
    fc.assert(
      fc.property(text, ctx, (t, c) => {
        const out = parseUtterance(t, c);
        if ('none' in out) return true;
        return out.commands.every((cmd) => COMMAND_ACTIONS[cmd.command].every((id) => {
          const a = voiceAction(id);
          return !isTapOnly(a.dataAction) || (a.kind === 'prepare' && !a.ledger);
        }));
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
