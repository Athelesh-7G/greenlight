// Finale Phase 3 (C2, DEC-177/178): five new rate-card items. Each is recognised from its Tamil, Tanglish (or
// English) and Hindi names; no new name maps to an existing item and no existing name maps to a new one; the
// rejected candidates' collisions are pinned; unknown parts still go to Needs attention; speech hints stay within
// the provider limit with every item and the rehearsed S1 forms included.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadRateCardFile } from '../ledger/rate-card-file.ts';
import { extractFindings } from './findings.ts';
import { parseCustomerIntent } from './intent.ts';
import { KEYTERM_ITEMS, KEYTERM_MAX, KEYTERM_MAX_CHARS, keytermsFor } from './keyterms.ts';

const card = loadRateCardFile(path.resolve('config/rate-card.json'));
const NEW = ['water_wash', 'general_service', 'puncture_repair', 'accelerator_cable', 'carburettor_cleaning'];
/** B2 (DEC-234): twenty more items appended after the first fifteen (tested in alias-collision.test.ts). */
const B2 = ['rear_tyre', 'front_tube', 'rear_tube', 'rear_brake_shoe', 'brake_cable', 'speedometer_cable', 'oil_filter', 'clutch_plates', 'indicator_bulb', 'tail_lamp_bulb', 'mirror', 'side_stand_spring', 'self_motor_repair', 'fork_oil_seal', 'rear_shock_absorber', 'wheel_bearing', 'chain_adjust', 'drive_belt', 'roller_weights', 'wiring_repair'];
const OLD = ['brake_pad_set', 'chain_set', 'horn', 'clutch_cable', 'spark_plug', 'headlight_bulb', 'front_tyre', 'battery', 'engine_oil', 'air_filter'];
const mech = (t: string) => extractFindings(t, card).findings.map((f) => f.key);
const cust = (t: string) => {
  const i = parseCustomerIntent(t, card);
  return i.kind === 'selection' ? [...i.keys, ...i.deferred_keys] : [];
};

describe('C2: the card has the ten original items unchanged plus five new ones, prices labelled illustrative', () => {
  it('keys, order and the illustrative label', () => {
    expect(card.items.map((i) => i.key)).toEqual([...OLD, ...NEW, ...B2]);
    expect(card.label).toBe('illustrative prices');
    expect(card.note).toMatch(/Illustrative synthetic prices/);
    for (const k of NEW) expect(card.items.find((i) => i.key === k)!.unit_price_paise % 100).toBe(0);
  });
});

describe('C2: each new item is recognised from its Tamil, Tanglish and Hindi names', () => {
  it.each([
    ['water_wash', 'வண்டிக்கு வாட்டர் வாஷ் பண்ணணும்', 'vandi wash pannidalam', 'गाड़ी की धुलाई भी करवा दो'],
    ['water_wash', 'வாட்டர் சர்வீஸ் போடலாம்', 'water wash pannanum', 'वॉटर वॉश करवा दो'],
    ['general_service', 'ஜெனரல் சர்வீஸ் பண்ணிடலாம்', 'full service pannidalam', 'जनरल सर्विस भी कर दो'],
    ['general_service', 'ஃபுல் சர்வீஸ் பண்ணணும்', 'general service pannanum', 'फुल सर्विस करवा दो'],
    ['puncture_repair', 'பஞ்சர் ஒட்டணும்', 'panchar ottanum', 'पंचर ठीक कर दो'],
    ['puncture_repair', 'பின் டயர்ல பஞ்சர் இருக்கு', 'tyre puncture aayiduchu', 'टायर में पंचर है, वो कर दो'],
    ['accelerator_cable', 'ஆக்சிலரேட்டர் கேபிள் லூஸா இருக்கு', 'accelerator wire loose-aa irukku', 'एक्सीलेटर केबल बदल दो'],
    ['accelerator_cable', 'ஆக்ஸிலேட்டர் வயர் மாத்தணும்', 'accelarator cable maathanum', 'एक्सीलरेटर का तार कर दो'],
    ['carburettor_cleaning', 'கார்பரேட்டர் கிளீனிங் பண்ணணும்', 'carburator clean pannanum', 'कार्बोरेटर सफ़ाई करवा दो'],
    ['carburettor_cleaning', 'கார்புரேட்டர்ல அழுக்கு இருக்கு', 'carburettor-la dirt irukku', 'कार्बुरेटर साफ़ कर दो'],
  ])('%s: "%s" / "%s" / "%s"', (key, ta, tanglish, hi) => {
    expect(mech(ta)).toEqual([key]);
    expect(mech(tanglish)).toEqual([key]);
    expect(cust(hi)).toEqual([key]);
  });
});

describe('C2: no collisions between new and existing names', () => {
  const forms = (keys: string[]) => card.items.filter((i) => keys.includes(i.key)).flatMap((i) => [i.labels.ta, i.labels.en, ...i.aliases].map((a) => [i.key, a] as const));
  const formsHi = (keys: string[]) => card.items.filter((i) => keys.includes(i.key)).flatMap((i) => [i.labels.hi, ...(i.aliases_hi ?? [])].map((a) => [i.key, a] as const));

  it('every mechanic-side form of a new item extracts exactly that item', () => {
    for (const [k, a] of forms(NEW)) expect(mech(`${a} பார்க்கணும்`), a).toEqual([k]);
  });
  it('every customer-side form of a new item selects exactly that item', () => {
    for (const [k, a] of formsHi(NEW)) expect(cust(`${a} कर दो`), a).toEqual([k]);
  });
  it('no form of an existing item extracts or selects a new item', () => {
    for (const [, a] of forms(OLD)) expect(mech(`${a} பார்க்கணும்`).filter((k) => NEW.includes(k)), a).toEqual([]);
    for (const [, a] of formsHi(OLD)) expect(cust(`${a} कर दो`).filter((k) => NEW.includes(k)), a).toEqual([]);
  });
  it('sentences naming an existing part next to a new word stay with the existing part', () => {
    expect(mech('air filter வாஷ் பண்ணணும்')).toEqual(['air_filter']); // washing the filter is not a water wash
    expect(mech('brake service பண்ணணும்')).toEqual(['brake_pad_set']); // "service" alone is not a general service
    expect(mech('clutch cable லூஸா இருக்கு')).toEqual(['clutch_cable']); // "cable" alone is not the accelerator cable
    expect(mech('front tyre தேஞ்சிருக்கு, பஞ்சர் இல்லை')).toEqual(['front_tyre', 'puncture_repair']); // two clauses, two items (the mechanic reviews)
    expect(mech('tubeless tyre போடலாம்')).toEqual(['front_tyre']);
  });
  it('a puncture named with the tyre is a puncture repair, never a second front-tyre item (same clause only)', () => {
    expect(mech('பின் டயர்ல பஞ்சர்')).toEqual(['puncture_repair']);
    expect(mech('tyre-ல puncture ஆயிடுச்சு')).toEqual(['puncture_repair']);
    expect(mech('டயர் தேஞ்சிருக்கு. பஞ்சர் இருக்கு')).toEqual(['front_tyre', 'puncture_repair']);
  });
  it('known limit (KNOWN-LIMITS): a suffixed form of a virama-final Tamil alias ("பஞ்சரும்") is not matched, as for existing items', () => {
    expect(mech('டயர் தேஞ்சிருக்கு. பஞ்சரும் இருக்கு')).toEqual(['front_tyre']);
  });
});

describe('C2: rejected candidates (the collisions that ruled them out stay documented)', () => {
  it('rear tyre (added in B2, DEC-234): "பின்னாடி டயர்" and "back tyre" are rear-tyre aliases, longer than the bare "tyre", so they no longer read as the front tyre', () => {
    expect(mech('பின்னாடி டயர் தேஞ்சிருக்கு')).toEqual(['rear_tyre']);
    expect(mech('back tyre மாத்தணும்')).toEqual(['rear_tyre']);
  });
  it('indicator bulb (added in B2): the mixed-script "இண்டிகேட்டர் bulb" is itself an alias, so the bare "bulb" (headlight) is not left over', () => {
    expect(mech('இண்டிகேட்டர் bulb போயிடுச்சு')).toEqual(['indicator_bulb']);
  });
  it('brake cable: "பிரேக் கம்பி" and "brake-ஓட wire" read as the brake pad set (the core S1 item)', () => {
    expect(mech('பிரேக் கம்பி லூஸ்')).toEqual(['brake_pad_set']);
    expect(mech('brake-ஓட wire லூஸ்')).toEqual(['brake_pad_set']);
  });
});

describe('C2: change vs repair verbs and unknown parts are unaffected', () => {
  it('"repair" or "சரி பண்ண" names no item: the same part with a change or repair verb gives the same key', () => {
    for (const p of ['clutch cable', 'horn', 'ஹெட்லைட்', 'accelerator cable']) {
      const a = mech(`${p} மாத்தணும்`);
      expect(mech(`${p} repair பண்ணணும்`)).toEqual(a);
      expect(mech(`${p} ரிப்பேர் ஆயிடுச்சு, சரி பண்ணணும்`)).toEqual(a);
      expect(a).not.toContain('puncture_repair');
    }
    expect(cust('क्लच केबल रिपेयर कर दो')).toEqual(['clutch_cable']);
  });
  it('urgency is still read from the clause for a new item', () => {
    const f = extractFindings('ஆக்சிலரேட்டர் கேபிள் உடனே மாத்தணும். வாட்டர் வாஷ் அப்புறம் பார்த்துக்கலாம்.', card).findings;
    expect(f.map((x) => [x.key, x.urgency])).toEqual([
      ['accelerator_cable', 'urgent'],
      ['water_wash', 'can_wait'],
    ]);
  });
  it('an unknown part still goes to Needs attention', () => {
    // (indicator, side stand and mirror became card items in B2; these parts are still not on the card)
    for (const t of ['சைலன்சர் வேலை செய்யல', 'seat உடைஞ்சிருக்கு', 'mudguard போயிடுச்சு', 'வண்டி சர்வீஸ்க்கு வந்துச்சு']) {
      const ex = extractFindings(t, card);
      expect(ex.findings, t).toEqual([]);
      expect(ex.unmatched.map((u) => u.text), t).toEqual([t]);
    }
  });
});

describe('C2: speech hints within the provider limit (DEC-178)', () => {
  const S1_TRANSCRIBE = (() => {
    const m = JSON.parse(readFileSync(path.resolve('samples/recorded/manifest.json'), 'utf8')) as { stt: Array<{ scenario_id?: string; mode: string; keyterms: boolean; transcript: string }> };
    return m.stt.filter((s) => s.scenario_id === 'S1' && s.mode === 'transcribe' && s.keyterms).map((s) => s.transcript);
  })();

  it('at most 50 terms of at most 64 characters, no duplicates, deterministic', () => {
    for (const role of ['mechanic', 'customer'] as const) {
      const k = keytermsFor(card, role);
      expect(k.length).toBe(KEYTERM_MAX);
      expect(new Set(k).size).toBe(k.length);
      expect(k.every((t) => t.length <= KEYTERM_MAX_CHARS)).toBe(true);
      expect(keytermsFor(card, role)).toEqual(k);
    }
  });
  it('every one of the first 15 items (DEC-235) gets at least three hint slots on both sides (or all its forms, if it has fewer); later items get none', () => {
    for (const role of ['mechanic', 'customer'] as const) {
      const k = new Set(keytermsFor(card, role));
      for (const it of card.items.slice(KEYTERM_ITEMS)) expect([it.labels.ta, it.labels.hi, ...it.aliases, ...(it.aliases_hi ?? [])].filter((f) => k.has(f)), it.key).toEqual([]);
      for (const it of card.items.slice(0, KEYTERM_ITEMS)) {
        const forms = role === 'mechanic' ? [it.labels.ta, ...it.aliases] : [it.labels.hi, ...(it.aliases_hi ?? [])];
        const unique = new Set(forms.filter((f) => f.length <= KEYTERM_MAX_CHARS));
        expect(new Set(forms.filter((f) => k.has(f))).size, `${role} ${it.key}`).toBeGreaterThanOrEqual(Math.min(3, unique.size));
      }
    }
  });
  it('native script first: every mechanic hint of a new item is in Tamil script; the S1 Tamil labels lead', () => {
    const k = keytermsFor(card, 'mechanic');
    expect(k.slice(0, 3)).toEqual(['பிரேக் பேட் செட்', 'செயின் செட்', 'ஹாரன்']);
    for (const key of NEW) {
      const it = card.items.find((i) => i.key === key)!;
      for (const f of [it.labels.ta, ...it.aliases].filter((x) => k.includes(x))) expect(/[஀-௿]/u.test(f), f).toBe(true);
    }
  });
  it('every rate-card form found in the rehearsed S1 transcribe-mode transcripts keeps its hint slot', () => {
    expect(S1_TRANSCRIBE.length).toBeGreaterThan(0);
    const k = new Set(keytermsFor(card, 'mechanic'));
    const s1Items = card.items.filter((i) => ['brake_pad_set', 'chain_set', 'horn'].includes(i.key));
    const used = s1Items.flatMap((i) => [i.labels.ta, ...i.aliases]).filter((f) => /[஀-௿]/u.test(f) && S1_TRANSCRIBE.some((t) => t.includes(f)));
    expect(used).toEqual(expect.arrayContaining(['ஃபிரண்ட் பிரேக் பேட்', 'செயின் செட்', 'ஹார்ன்']));
    for (const f of used) expect(k.has(f), f).toBe(true);
  });
});

// Finale Phase 4 D3 (DEC-181): the mechanic's real sentences from the 7 Dec re-test (case c750d06ba25b1643 and others).
// Fillers and discourse words create no Needs-attention entry; one entry per unknown part; card items unchanged.
describe('Phase 4 D3: Needs attention only for an unknown part or a repair word', () => {
  const run = (t: string) => {
    const ex = extractFindings(t, card);
    return { items: ex.findings.map((f) => f.key), na: ex.unmatched.map((u) => u.text) };
  };
  it('silencer said twice with "So" between: ONE entry, covering both clauses', () => {
    const t = 'Sir, actually silencer-லயும் problem இருக்கு. So, silencer-உம் மாத்துனா better-ன்னு நினைக்கிறேன்.';
    expect(run(t)).toEqual({ items: [], na: ['actually silencer-லயும் problem இருக்கு. So, silencer-உம் மாத்துனா better-ன்னு நினைக்கிறேன்'] });
  });
  it('water wash, general service and the puncture still map; "Also", "So", "பண்ணிடலாம் அண்ணா" and "பிரச்சனை இல்ல" create nothing', () => {
    const t = 'அண்ணா, also water wash-உம் இன்னைக்கே பண்ணிடலாம். அது general service கீழதான் வரும். So, உங்களுக்கு பிரச்சனை இல்ல. Also, வண்டி puncture-ஆ இருக்குன்னு நினைக்கிறேன். So, puncture-உம் சரி பண்ணனும். பண்ணிடலாம் அண்ணா, பிரச்சனை இல்ல.';
    expect(run(t)).toEqual({ items: ['water_wash', 'general_service', 'puncture_repair'], na: [] });
  });
  it('acknowledgements and discourse create nothing; the items around them are unchanged', () => {
    expect(run("Yes, yes, that's, that's.")).toEqual({ items: [], na: [] });
    expect(run('Okay, அப்போ chain set-ஐ மாத்திடலாம்.')).toEqual({ items: ['chain_set'], na: [] });
    expect(run('Actually இப்ப பாத்தீங்கன்னா, brake-ஐயும் மாத்தணும், chain set-ஐயும் மாத்தணும், எல்லாத்தையும் நாளைக்குள்ள முடிக்கணும்.')).toEqual({ items: ['brake_pad_set', 'chain_set'], na: [] });
  });
  it('the rear-tyre puncture fix holds: one puncture repair, no front tyre, nothing left over', () => {
    expect(run('அண்ணா, வண்டிக்கு general service பண்ணணும். பின் tyre-ல puncture இருக்கு. அதை இன்னைக்கே ஒட்டிடலாம்.')).toEqual({ items: ['general_service', 'puncture_repair'], na: [] });
  });
  it('a repair word with no part and no neighbour still goes to Needs attention (never dropped)', () => {
    expect(run('horn work ஆகல. இன்னொன்னும் மாத்தணும்.').na).toEqual(['இன்னொன்னும் மாத்தணும்']);
  });
  it('a later, separate mention of the same unknown part adds no second entry', () => {
    expect(run('silencer அடைச்சிருக்கு. horn work ஆகல. silencer மாத்தணும்.')).toEqual({ items: ['horn'], na: ['silencer அடைச்சிருக்கு'] });
  });
  it('"stand" inside an English word is not a part', () => {
    expect(run('I understand, okay.')).toEqual({ items: [], na: [] });
  });
});
