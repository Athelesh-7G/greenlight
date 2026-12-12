// DEC-390: English commands on the customer page, whatever the customer's language. One table: English in Latin,
// Devanagari and Telugu script (as Saaras transcribe mode writes it), existing Hindi commands, phrases that must do
// nothing, and approval words that may only highlight (GL-1, GL-2, DEC-303).
import { describe, expect, it } from 'vitest';
import card from '../../config/rate-card.json' with { type: 'json' };
import { parseUtterance, type Command, type CommandContext } from './commands.ts';

const items = (card as { items: Array<{ key: string; labels: { en: string; hi: string }; aliases_hi?: string[] }> }).items
  .filter((i) => ['brake_pad_set', 'chain_set', 'horn'].includes(i.key))
  .map((i) => ({ key: i.key, names: [...(i.aliases_hi ?? []), i.labels.hi, i.labels.en] }));
const ctx: CommandContext = { role: 'customer', screen: 'items', items };

const NOTHING = null;
const ROWS: ReadonlyArray<readonly [string, Command | null]> = [
  // English, Latin script
  ['listen', { command: 'replay', args: {} }],
  ['play the audio', { command: 'replay', args: {} }],
  ['click the listen button', { command: 'replay', args: {} }],
  ['listen to brake pad', { command: 'replay', args: { key: 'brake_pad_set' } }],
  ['play the answer', { command: 'replay', args: { what: 'answer' } }],
  ['listen to my selection', { command: 'replay', args: { what: 'selection' } }],
  ['go to questions', { command: 'go_section', args: { section: 'questions' } }],
  ['open the receipt', { command: 'go_section', args: { section: 'receipt' } }],
  ['see all work', { command: 'go_section', args: { section: 'work' } }],
  ['go to work', { command: 'go_section', args: { section: 'work' } }],
  ['set budget', { command: 'go_section', args: { section: 'budget' } }],
  ['budget 2000 rupees', { command: 'budget', args: { amount_paise: 200_000 } }],
  ['change selection', { command: 'go_section', args: { section: 'choose' } }],
  ['choose chain', { command: 'choose', args: { keys: ['chain_set'] } }],
  ['remove horn', { command: 'unchoose', args: { keys: ['horn'] } }],
  ['next', { command: 'next', args: {} }],
  ['go back', { command: 'back', args: {} }],
  ['switch to english', { command: 'locale', args: { locale: 'en' } }],
  ['change language', { command: 'locale', args: { locale: 'next' } }],
  ['ask a question', { command: 'record_question', args: { on: true } }],
  ['stop recording', { command: 'record_question', args: { on: false } }],
  ['undo', { command: 'undo', args: {} }],
  ['stop listening', { command: 'stop_listening', args: {} }],
  // English in Devanagari and Telugu script
  ['लिसन', { command: 'replay', args: {} }],
  ['प्ले द ऑडियो', { command: 'replay', args: {} }],
  ['गो टू क्वेश्चन्स', { command: 'go_section', args: { section: 'questions' } }],
  ['नेक्स्ट', { command: 'next', args: {} }],
  ['ప్లే ది ఆడియో', { command: 'replay', args: {} }],
  ['గో టు క్వశ్చన్స్', { command: 'go_section', args: { section: 'questions' } }],
  ['బ్యాక్', { command: 'back', args: {} }],
  // an item name is never transliterated: "बैक टायर"-style names keep matching
  ['ब्रेक पैड सुनाओ', { command: 'replay', args: { key: 'brake_pad_set' } }],
  // existing Hindi commands
  ['फिर से सुनाओ', { command: 'replay', args: {} }],
  ['सवाल पूछना है', { command: 'record_question', args: { on: true } }],
  ['मेरा बजट सात सौ', { command: 'budget', args: { amount_paise: 70_000 } }],
  ['आगे', { command: 'next', args: {} }],
  ['अंग्रेज़ी में दिखाओ', { command: 'locale', args: { locale: 'en' } }],
  // approval, send and submit words: highlight only (tap), never an action
  ['confirm', { command: 'tap', args: { target: 'confirm' } }],
  ['click the confirm button', { command: 'tap', args: { target: 'confirm' } }],
  ['कन्फर्म', { command: 'tap', args: { target: 'confirm' } }],
  ['కన్ఫర్మ్', { command: 'tap', args: { target: 'confirm' } }],
  ['सेंड क्वेश्चन', { command: 'tap', args: { target: 'send-question' } }],
  ['submit', { command: 'tap', args: { target: 'review' } }],
  ['decline', { command: 'tap', args: { target: 'decline' } }],
  // nothing
  ['the weather is nice today and the bike is fine', NOTHING],
  ['hello', NOTHING],
  ['go to', NOTHING],
];

describe('DEC-390 customer voice: English on screen words, any script (GL-1, GL-2)', () => {
  it.each(ROWS)('%s', (said, want) => {
    const got = parseUtterance(said, ctx);
    if (want === NOTHING) expect(got).toEqual({ none: true });
    else expect(got).toEqual({ commands: [want] });
  });

  it('no row reaches an approval, send or submit except as a highlight', () => {
    for (const [said] of ROWS) {
      const got = parseUtterance(said, ctx);
      if ('none' in got) continue;
      for (const c of got.commands) expect(['confirm', 'decline', 'send-question', 'review'].includes(c.command)).toBe(false);
    }
  });
});
