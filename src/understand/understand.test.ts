import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { phraseInTranscript } from '../engine/phrase.ts';
import { testRateCard } from '../engine/test-helpers.ts';
import { rupeesToWords } from '../render/numbers.ts';
import { extractFindings } from './findings.ts';
import { parseCustomerIntent } from './intent.ts';
import { numbersIn, parseAmountRupees } from './numbers.ts';
import { guardNumbers, normaliseItemNames, stripVocative } from './translation.ts';

const card = testRateCard();
const CODEMIX = 'அண்ணா, front brake pad ரொம்ப தேஞ்சிருக்கு. இதை urgent மாற்றணும். chain loose-ஆக இருக்கு. chain set மாற்றினா ரொம்ப நல்லது. horn work ஆகல. அதை அப்புறம் பார்த்துக்கலாம்.';
const TRANSCRIBE = 'அண்ணா, ஃபிரண்ட் பிரேக் பேட் ரொம்ப தேஞ்சிருக்கு, இதை அர்ஜெண்ட் மாற்றணும். செயின் லூசாக இருக்கு, செயின் செட் மாற்றினா ரொம்ப நல்லது. ஹாரன் ஒர்க் ஆகல, அதை அப்புறம் பார்த்துக்கலாம்.';

describe('findings matcher (FR-M4, GL-10, GL-17, DEC-58)', () => {
  it('maps the real A1 codemix transcript to brake (urgent), chain set, horn (can wait), with phrases from the transcript', () => {
    const r = extractFindings(CODEMIX, card);
    expect(r.findings.map((f) => [f.key, f.urgency])).toEqual([
      ['brake_pad_set', 'urgent'],
      ['chain_set', 'unspecified'],
      ['horn', 'can_wait'],
    ]);
    expect(r.findings.map((f) => f.source_phrase)).toEqual([
      'front brake pad ரொம்ப தேஞ்சிருக்கு. இதை urgent மாற்றணும்',
      'chain loose-ஆக இருக்கு. chain set மாற்றினா ரொம்ப நல்லது',
      'horn work ஆகல. அதை அப்புறம் பார்த்துக்கலாம்',
    ]);
    expect(r.findings.map((f) => f.urgency_phrase)).toEqual(['இதை urgent மாற்றணும்', null, 'அதை அப்புறம் பார்த்துக்கலாம்']);
    for (const f of r.findings) {
      expect(phraseInTranscript(f.source_phrase, CODEMIX)).toBe(true);
      if (f.urgency_phrase) expect(phraseInTranscript(f.urgency_phrase, CODEMIX)).toBe(true);
    }
    expect(r.unmatched).toEqual([]);
  });

  it('maps the Tamil-script (transcribe) version to the same items and urgencies', () => {
    const r = extractFindings(TRANSCRIBE, card);
    expect(r.findings.map((f) => [f.key, f.urgency])).toEqual([
      ['brake_pad_set', 'urgent'],
      ['chain_set', 'unspecified'],
      ['horn', 'can_wait'],
    ]);
    expect(r.unmatched).toEqual([]);
  });

  it.each([
    ['brake pad maathanum', 'brake_pad_set'],
    ['Break pad change pannanum', 'brake_pad_set'],
    ['பிரேக் பேட் போயிடுச்சு', 'brake_pad_set'],
    ['பிரேக்கை மாத்தணும்', 'brake_pad_set'],
    ['chain romba loose', 'chain_set'],
    ['செயின் லூஸ்', 'chain_set'],
    ['ஹார்ன் வேலை செய்யல', 'horn'],
    ['HORN not working', 'horn'],
    ['spark plug change', 'spark_plug'],
    ['clutch wire அறுந்துடுச்சு', 'clutch_cable'],
  ])('"%s" -> %s (Latin, Tamil and mixed spellings)', (text, key) => {
    expect(extractFindings(text, card).findings.map((f) => f.key)).toEqual([key]);
  });

  it('urgency is proposed only with a phrase; no phrase means unspecified', () => {
    expect(extractFindings('horn work aagala', card).findings[0]).toMatchObject({ urgency: 'unspecified', urgency_phrase: null });
    expect(extractFindings('brake pad immediately maathanum', card).findings[0]).toMatchObject({ urgency: 'urgent', urgency_phrase: 'brake pad immediately maathanum' });
    expect(extractFindings('chain set appuram paathukalam', card).findings[0]).toMatchObject({ urgency: 'can_wait' });
    // A negation in the same clause ("not right now") suppresses the urgency proposal.
    expect(extractFindings('brake pad ஓட்டலாம், இப்பவே இல்லை', card).findings[0]?.urgency).toBe('unspecified');
    expect(extractFindings('brake pad not urgent', card).findings[0]?.urgency).toBe('unspecified');
  });

  it.each([
    'horn work ஆகல. அதை அப்புறமா பாத்துக்கலாம்.',
    'horn work ஆகல, அதை அப்பறமா பார்த்துக்கலாம்',
    'horn work ஆகல. அதை அப்புறமாக பாக்கலாம்',
    'horn work ஆகல. அதை அப்றம் பாத்துக்கலாம்',
    'horn work ஆகல. அதை அப்றமா பாத்துக்கலாம்',
    'horn work aagala, adha appurama paathukalam',
  ])('finale Phase 1 (bug 5): the colloquial "later" in "%s" proposes can_wait', (text) => {
    expect(extractFindings(text, card).findings[0]).toMatchObject({ key: 'horn', urgency: 'can_wait' });
  });

  it('finale Phase 1 (bug 5): the new forms do not over-match: "and then" at a clause start, urgent words and other words', () => {
    // clause-initial "and then" without a -லாம் ("can") verb is a sequence word, not "later"
    expect(extractFindings('அப்புறமா chain set மாத்தணும்', card).findings[0]).toMatchObject({ key: 'chain_set', urgency: 'unspecified' });
    expect(extractFindings('அப்றம் brake pad உடனே மாத்தணும்', card).findings[0]).toMatchObject({ key: 'brake_pad_set', urgency: 'urgent' });
    // urgency wins in its own clause; a form inside another word is not a match
    expect(extractFindings('brake pad இப்பவே மாத்தணும்', card).findings[0]?.urgency).toBe('urgent');
    expect(extractFindings('horn சப்புறமா மாத்தலாம்', card).findings[0]?.urgency).toBe('unspecified');
  });

  it('an unknown part goes to Needs attention, never dropped', () => {
    const r = extractFindings('அண்ணா, carburettor அடைச்சிருக்கு. horn work ஆகல.', card);
    expect(r.findings.map((f) => f.key)).toEqual(['horn']);
    expect(r.unmatched.map((u) => u.text)).toEqual(['carburettor அடைச்சிருக்கு']);
    expect(phraseInTranscript(r.unmatched[0]!.text, 'அண்ணா, carburettor அடைச்சிருக்கு. horn work ஆகல.')).toBe(true);
  });

  it('finding ids are stable for the same transcript', () => {
    expect(extractFindings(CODEMIX, card)).toEqual(extractFindings(CODEMIX, card));
  });
});

describe('customer intent parser (FR-C6, FR-C8, DEC-59)', () => {
  it('A4 budget in Hindi number words, digits and mixed forms', () => {
    for (const [text, rupees] of [
      ['मेरे पास सात सौ रुपये हैं।', 700],
      ['मेरा बजट 700 रुपये है', 700],
      ['700 रुपये', 700],
      ['सात सौ रुपये', 700],
      ['बजट एक हज़ार आठ सौ', 1800],
      ['₹1,000 तक', 1000],
      ['seven hundred rupees', 700],
    ] as const) {
      expect(parseCustomerIntent(text, card), text).toMatchObject({ kind: 'budget', amount_paise: rupees * 100 });
    }
  });
  it('rejects out-of-range budgets', () => {
    expect(parseCustomerIntent('मेरे पास 200000 रुपये हैं', card)).toMatchObject({ kind: 'unclear', reason: 'amount_out_of_range' });
  });
  it('A5 selection with deferral', () => {
    expect(parseCustomerIntent('ब्रेक और चेन कर दो, हॉर्न बाद में।', card)).toEqual({ kind: 'selection', keys: ['brake_pad_set', 'chain_set'], deferred_keys: ['horn'] });
    expect(parseCustomerIntent('brake and chain please, horn later', card)).toEqual({ kind: 'selection', keys: ['brake_pad_set', 'chain_set'], deferred_keys: ['horn'] });
  });
  it('A2 is a question, not a selection', () => {
    expect(parseCustomerIntent('ब्रेक अभी बदलना ज़रूरी है क्या? और हॉर्न बाद में बदल सकते हैं?', card)).toEqual({ kind: 'question' });
  });
  it('GL-2: confirm-like words never become a confirmation intent', () => {
    for (const text of ['हाँ', 'हां', 'ठीक है', 'confirm', 'कर दो', 'हाँ हाँ पक्का', 'ok']) {
      expect(parseCustomerIntent(text, card).kind, text).toBe('confirm_like');
    }
  });
  it('empty or one stray word is unclear', () => {
    expect(parseCustomerIntent('   ', card)).toMatchObject({ kind: 'unclear' });
    expect(parseCustomerIntent('अं', card)).toMatchObject({ kind: 'unclear' });
  });
});

describe('number reading (inverse of numbers.ts)', () => {
  it('reads every Hindi amount 1..99,999 written by rupeesToWords, plus digits', () => {
    for (let n = 1; n <= 99999; n += 37) expect(parseAmountRupees(`${rupeesToWords(n, 'hi')} रुपये`), String(n)).toBe(n);
    expect(parseAmountRupees('१२०० रुपये')).toBe(1200);
  });
  it('finds numbers in Hindi, Tamil, English and digits; small bare words like "दो" (verb) need a money/count context', () => {
    expect([...numbersIn('ब्रेक पैड सेट चार सौ पचास रुपये')]).toEqual([450]);
    expect([...numbersIn('நானூற்று ஐம்பது ரூபாய்')]).toEqual([450]);
    expect([...numbersIn('costs 450 rupees')]).toEqual([450]);
    expect([...numbersIn('ब्रेक बदल दो')]).toEqual([]);
    expect([...numbersIn('एक नया chain set लगाना अच्छा रहेगा')]).toEqual([]);
    expect([...numbersIn('दो रुपये')]).toEqual([2]);
    expect([...numbersIn('twenty five')]).toEqual([25]);
  });
});

describe('translation guards (DEC-56, GL-9)', () => {
  it('strips a leading vocative before translation', () => {
    expect(stripVocative('அண்ணா, front brake pad ரொம்ப தேஞ்சிருக்கு')).toBe('front brake pad ரொம்ப தேஞ்சிருக்கு');
    expect(stripVocative('Anna brake pad poiduchu')).toBe('brake pad poiduchu');
    expect(stripVocative('annan, chain loose')).toBe('chain loose');
    expect(stripVocative('chain loose, அண்ணா')).toBe('chain loose, அண்ணா');
  });
  it('normalises plural item names to the rate-card form by alias', () => {
    expect(normaliseItemNames('Horns काम नहीं करते।', card)).toBe('Horn काम नहीं करते।');
    expect(normaliseItemNames('Worn chains बदलना अच्छा है', card)).toBe('Worn chain बदलना अच्छा है');
    expect(normaliseItemNames('ब्रेक पैड सेट ठीक है', card)).toBe('ब्रेक पैड सेट ठीक है');
    // Seen in the real evals: "आप break पहले ही change कर सकते हैं".
    expect(normaliseItemNames('आप break पहले ही change कर सकते हैं', card)).toBe('आप brake पहले ही change कर सकते हैं');
    expect(normaliseItemNames('Break pads बदलने हैं', card)).toBe('Brake pad बदलने हैं');
  });
  it('rejects a translation with a number that was not in the source', () => {
    expect(guardNumbers('horn work ஆகல', 'Horn काम नहीं कर रहा, 250 रुपये लगेंगे')).toEqual({ ok: false, extra: [250] });
    expect(guardNumbers('horn work ஆகல', 'Horn काम नहीं कर रहा, दो सौ पचास रुपये')).toEqual({ ok: false, extra: [250] });
    expect(guardNumbers('நானூற்று ஐம்பது ரூபாய் ஆகும்', 'चार सौ पचास रुपये लगेंगे')).toEqual({ ok: true });
    expect(guardNumbers('brake pad ரொம்ப தேஞ்சிருக்கு', 'यार, front brake pad बहुत worn out है, इसे urgently change करना पड़ेगा।')).toEqual({ ok: true });
  });
  it('GL-9 property: any translation carrying a number absent from the source is rejected', () => {
    fc.assert(
      fc.property(fc.integer({ min: 2, max: 99999 }), fc.constantFrom('digits', 'hi', 'en'), (n, form) => {
        const shown = form === 'digits' ? String(n) : rupeesToWords(n, form);
        const r = guardNumbers('horn work ஆகல', `Horn की कीमत ${shown} रुपये है`);
        return r.ok === false && r.extra.includes(n);
      }),
      { numRuns: 300, seed: 20261128 },
    );
  });
});
