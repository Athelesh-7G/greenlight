// B2 (DEC-234): the 35-item garage card and the 15-item RO card. No alias (or label) is shared by two items of one
// card; the near misses that longest-first matching would resolve silently are pinned; no bare generic alias;
// Hindi "वायर" is not matched inside "वायरिंग" (DEC-232); three RO phrases extract as expected.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { normalizeForMatch } from '../engine/phrase.ts';
import type { RateCard } from '../engine/rate-card.ts';
import { loadDomainCard } from '../ledger/rate-card-file.ts';
import { extractFindings, keysIn, mechanicAliases } from './findings.ts';
import { parseCustomerIntent } from './intent.ts';
import { KEYTERM_MAX, keytermsFor } from './keyterms.ts';

const garage = loadDomainCard('garage');
const ro = loadDomainCard('ro');
const mech = (t: string, card: RateCard = garage) => {
  const ex = extractFindings(t, card);
  return ex.findings.length > 0 ? ex.findings.map((f) => f.key) : ex.unmatched.length > 0 ? 'Needs attention' : [];
};
const cust = (t: string, card: RateCard = garage) => {
  const i = parseCustomerIntent(t, card);
  return i.kind === 'selection' ? [...i.keys, ...i.deferred_keys] : i.kind;
};

describe('B2 cards: sizes, illustrative prices, metadata sidecar', () => {
  it('garage has 35 items (the first 15 unchanged), RO has 15 "ro_" items; every item has draft review metadata', () => {
    expect(garage.items).toHaveLength(35);
    expect(ro.items).toHaveLength(15);
    expect(ro.items.every((i) => i.key.startsWith('ro_'))).toBe(true);
    for (const [d, card] of [['garage', garage], ['ro', ro]] as const) {
      expect(card.label).toBe('illustrative prices');
      const meta = JSON.parse(readFileSync(`config/domains/${d}/rate-card.meta.json`, 'utf8')) as { items: Record<string, { source: string; price_type: string; review_status: string; range_inr: [number, number] | null }> };
      expect(Object.keys(meta.items).sort()).toEqual(card.items.map((i) => i.key).sort());
      for (const m of Object.values(meta.items)) {
        expect(['part', 'labour', 'service_estimate']).toContain(m.price_type);
        expect(m.review_status).toBe('draft');
        expect(m.source.length).toBeGreaterThan(0);
      }
    }
  });
  it('the Guided demo prices are unchanged (S1-S4 totals depend on them)', () => {
    const p = (k: string) => garage.items.find((i) => i.key === k)!.unit_price_paise;
    expect([p('brake_pad_set'), p('chain_set'), p('horn'), p('headlight_bulb'), p('battery'), p('front_tyre'), p('clutch_cable'), p('spark_plug')]).toEqual([45000, 12000, 25000, 20000, 160000, 180000, 18000, 15000]);
  });
  it('keyterms stay at most 50 on both sides for both cards', () => {
    for (const card of [garage, ro]) for (const role of ['mechanic', 'customer'] as const) expect(keytermsFor(card, role).length).toBeLessThanOrEqual(KEYTERM_MAX);
  });
});

describe('B2 alias collisions', () => {
  it.each([['garage', garage], ['ro', ro]] as const)('%s: no alias or label is shared across items (mechanic side and Hindi side separately)', (_d, card) => {
    for (const side of ['mechanic', 'customer'] as const) {
      const owner = new Map<string, string>();
      for (const i of card.items) {
        const forms = side === 'mechanic' ? [...i.aliases, i.labels.ta, i.labels.en] : [...(i.aliases_hi ?? []), i.labels.hi];
        for (const f of new Set(forms.map((x) => normalizeForMatch(x.replace(/\s*\(.*\)$/, ''))))) {
          expect(owner.get(f) ?? i.key, `${side} "${f}"`).toBe(i.key);
          owner.set(f, i.key);
        }
      }
    }
  });
  it('no bare generic alias on the new items (filter, wire, bulb, tube, tyre, carbon, valve, oil) in any script', () => {
    const BARE = ['filter', 'wire', 'bulb', 'tube', 'tyre', 'tire', 'carbon', 'valve', 'oil', 'ஃபில்டர்', 'வயர்', 'பல்ப்', 'பல்பு', 'டியூப்', 'டயர்', 'கார்பன்', 'வால்வு', 'ஆயில்', 'फ़िल्टर', 'फिल्टर', 'वायर', 'बल्ब', 'ट्यूब', 'टायर', 'कार्बन', 'वाल्व', 'ऑयल'].map((x) => normalizeForMatch(x));
    // The original 15 garage items keep their aliases exactly (bare "tyre", "bulb", "filter", "oil" among them; DEC-234).
    const newItems = [...garage.items.slice(15), ...ro.items];
    for (const i of newItems) for (const a of [...i.aliases, ...(i.aliases_hi ?? [])]) expect(BARE, `${i.key}: ${a}`).not.toContain(normalizeForMatch(a));
  });

  it.each([
    // Tamil / Tanglish, mechanic side
    ['பிரேக் வயர் லூசா இருக்கு', ['brake_cable']],
    ['பிரேக் ஷூ தேஞ்சிருக்கு', ['rear_brake_shoe']],
    ['பிரேக் பேட் தேஞ்சிருக்கு', ['brake_pad_set']],
    ['ஆயில் ஃபில்டர் மாத்தணும்', ['oil_filter']],
    ['பின் டயர் தேஞ்சிருக்கு', ['rear_tyre']],
    ['பின் டயர்ல பஞ்சர்', ['puncture_repair']],
    ['கிளட்ச் பிளேட் தேஞ்சிருக்கு', ['clutch_plates']],
    ['ஃபோர்க் சீல் லீக் ஆகுது', ['fork_oil_seal']],
    ['ஆயில் லீக் இருக்கு', 'Needs attention'],
    ['வயர் லூஸ் ஆயிருக்கு', 'Needs attention'],
    ['டியூப் மாத்தணும்', 'Needs attention'],
    ['காலையில் self start ஆகலை', 'Needs attention'],
  ] as const)('mechanic: "%s" -> %j', (t, want) => {
    expect(mech(t)).toEqual(want);
  });

  it.each([
    // Hindi, customer side (DEC-232: word boundaries for Devanagari aliases)
    ['मीटर वायरिंग ठीक कर दो', ['wiring_repair']],
    ['वायरिंग ठीक कर दो', ['wiring_repair']],
    ['ब्रेक वायर बदल दो', ['brake_cable']],
    ['पीछे का टायर बदल दो', ['rear_tyre']],
    ['टायरों को बदल दो', ['front_tyre']],
  ] as const)('customer: "%s" -> %j', (t, want) => {
    expect(cust(t)).toEqual(want);
  });
  it('"ब्रेक वायरिंग": the brake cable alias does not match inside "वायरिंग"', () => {
    expect(cust('ब्रेक वायरिंग देख लो')).not.toContain('brake_cable');
    expect(cust('ब्रेक वायरिंग देख लो')).toContain('wiring_repair');
  });
});

describe('B2 RO extraction (RO card and RO pack)', () => {
  it.each([
    ['மெம்பரேன் அடைச்சிருக்கு, உடனே மாத்தணும்', [['ro_membrane', 'urgent']]],
    ['ஸ்பன் ஃபில்டர் ரொம்ப அழுக்கா இருக்கு. அப்புறம் பூஸ்டர் பம்ப் சத்தம் வருது', [['ro_sediment_filter', 'unspecified'], ['ro_booster_pump', 'unspecified']]],
    ['ஃபில்டர் மாத்தணும்', 'Needs attention'],
  ] as const)('"%s"', (t, want) => {
    const ex = extractFindings(t, ro);
    if (want === 'Needs attention') {
      expect(ex.findings).toEqual([]);
      expect(ex.unmatched.map((u) => u.text)).toEqual([t]);
    } else expect(ex.findings.map((f) => [f.key, f.urgency])).toEqual(want);
  });
  // DEC-377: the Saaras code-mix transcript of the R1 findings clip (paid run 2026-12-11), verbatim.
  const R1_HEARD = 'அக்கா RO membrane ரொம்ப அடைச்சிருக்கு, தண்ணி ரொம்ப மெதுவாக வருது, இதை உடனே மாற்றணும், sponge filter அழுக்காக இருக்கு, அதை அப்புறம் மாற்றிக்கலாம், இன்னைக்கு service visit charge மட்டும் இருக்கு.';
  it('DEC-377 (a): the R1 transcript as Saaras heard it -> membrane urgent, spun filter can_wait, visit unspecified, nothing in Needs attention', () => {
    const ex = extractFindings(R1_HEARD, ro);
    expect(ex.findings.map((f) => [f.key, f.urgency, f.source_phrase])).toEqual([
      ['ro_membrane', 'urgent', 'அக்கா RO membrane ரொம்ப அடைச்சிருக்கு, தண்ணி ரொம்ப மெதுவாக வருது, இதை உடனே மாற்றணும்'],
      ['ro_sediment_filter', 'can_wait', 'sponge filter அழுக்காக இருக்கு, அதை அப்புறம் மாற்றிக்கலாம்'],
      ['ro_visit', 'unspecified', 'இன்னைக்கு service visit charge மட்டும் இருக்கு'],
    ]);
    expect(ex.unmatched).toEqual([]);
  });
  it('DEC-377 (b): an unknown part in that clause is never folded into the membrane; it is ONE Needs-attention entry', () => {
    const t = R1_HEARD.replace('sponge filter', 'xyz filter');
    const ex = extractFindings(t, ro);
    expect(ex.findings.map((f) => [f.key, f.urgency, f.source_phrase])).toEqual([
      ['ro_membrane', 'urgent', 'அக்கா RO membrane ரொம்ப அடைச்சிருக்கு, தண்ணி ரொம்ப மெதுவாக வருது, இதை உடனே மாற்றணும்'],
      ['ro_visit', 'unspecified', 'இன்னைக்கு service visit charge மட்டும் இருக்கு'],
    ]);
    expect(ex.unmatched.map((u) => u.text)).toEqual(['xyz filter அழுக்காக இருக்கு, அதை அப்புறம் மாற்றிக்கலாம்']);
    expect(t.slice(ex.unmatched[0]!.start, ex.unmatched[0]!.end)).toBe(ex.unmatched[0]!.text);
  });
  it('DEC-377: a part-less filler clause is still bridged as before (B6 "tyre worn. slips in the rain. change it now.")', () => {
    const ex = extractFindings('மெம்பரேன் அடைச்சிருக்கு, தண்ணி ரொம்ப மெதுவா வருது, இதை உடனே மாத்தணும்', ro);
    expect(ex.findings.map((f) => [f.key, f.urgency])).toEqual([['ro_membrane', 'urgent']]);
    expect(ex.unmatched).toEqual([]);
  });
  it('the R1 guided scene (samples/scenarios/ro/R1.json): findings, budget and selection read as scripted', () => {
    const r1 = JSON.parse(readFileSync('samples/scenarios/ro/R1.json', 'utf8')) as { findings_clip: { text_ta: string }; customer_lines: Array<{ line_id: string; text_hi: string }>; price_edit: { key: string } };
    expect(extractFindings(r1.findings_clip.text_ta, ro).findings.map((f) => [f.key, f.urgency])).toEqual([
      ['ro_membrane', 'urgent'],
      ['ro_sediment_filter', 'can_wait'],
      ['ro_visit', 'unspecified'],
    ]);
    const line = (id: string) => parseCustomerIntent(r1.customer_lines.find((l) => l.line_id === id)!.text_hi, ro);
    expect(line('question').kind).toBe('question');
    expect(line('budget')).toEqual({ kind: 'budget', amount_paise: 220000 });
    expect(line('selection')).toEqual({ kind: 'selection', keys: ['ro_membrane', 'ro_visit'], deferred_keys: ['ro_sediment_filter'] });
    expect(cust('मेम्ब्रेन और सर्विस विजिट कर दो, स्पन फिल्टर बाद में।', ro)).toEqual(['ro_membrane', 'ro_visit', 'ro_sediment_filter']);
    expect(ro.items.some((i) => i.key === r1.price_edit.key)).toBe(true);
  });
  // DEC-376: Saaras wrote "sponge filter" for the maintainer's "spun filter" (R1 paid run, 2026-12-11).
  it.each(['sponge filter', 'ஸ்பாஞ்ச் ஃபில்டர்', 'ஸ்பாஞ்ச் பில்டர்'])('misheard alias "%s": the RO spun filter item; no garage alias table entry; never a speech hint', (a) => {
    const n = normalizeForMatch(a);
    expect(keysIn(n, mechanicAliases(ro))).toEqual(['ro_sediment_filter']);
    expect(mechanicAliases(ro).filter((x) => x.alias === n).map((x) => x.key)).toEqual(['ro_sediment_filter']);
    // Garage card: no item carries this alias (the garage card is unchanged; its own bare "filter" alias still exists).
    expect(mechanicAliases(garage).filter((x) => x.alias === n)).toEqual([]);
    expect(garage.items.some((i) => i.aliases.some((x) => normalizeForMatch(x) === n))).toBe(false);
    expect(keytermsFor(ro, 'mechanic')).not.toContain(a);
    expect(ro.pack?.misheard_aliases).toContain(a);
  });
  it('every pack-listed misheard alias is an alias on that card (no stray entries)', () => {
    for (const a of ro.pack?.misheard_aliases ?? []) expect(ro.items.some((i) => i.aliases.includes(a)), a).toBe(true);
    expect(garage.pack?.misheard_aliases).toBeUndefined();
  });
  it('RO cases never see garage items, and the RO Hindi side selects RO items', () => {
    expect(mech('பிரேக் பேட் தேஞ்சிருக்கு', ro)).toEqual('Needs attention');
    expect(cust('मेम्ब्रेन और स्पन फ़िल्टर बदल दो', ro)).toEqual(['ro_membrane', 'ro_sediment_filter']);
  });
});
