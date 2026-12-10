// Lane T (T2, DEC-360..362): the Telugu translation path in SpeechService. Sarvam-Translate (formal) for ta -> te and
// the te -> ta read-back; never Mayura; the same number guard (Telugu digits and words), spend guard and fail-closed
// outcomes as the Hindi path; the meaning gate judged through the Tamil read-back. Fake translators only.
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadDomainCard } from '../src/ledger/rate-card-file.ts';
import { ProviderError } from '../src/speech/http.ts';
import type { TeluguTranslator } from '../src/speech/translate-telugu.ts';
import { guardNumbers } from '../src/understand/translation.ts';
import { numbersIn } from '../src/understand/numbers.ts';
import { loadSpeechConfig, SpeechService } from './speech.ts';
import { SpendGuard } from './spend.ts';
import { stubTranslate } from './test-kit.ts';

const CASE = 'c0123456789abcde';
const TA = 'ஹாரன் மாத்த 450 ரூபாய் ஆகும். அப்புறம் பார்த்துக்கலாம்.';
const TE = 'హారన్ మార్చడానికి 450 రూపాయలు అవుతుంది. తర్వాత చూసుకోవచ్చు.';
const BACK = 'ஹாரன் மாத்த 450 ரூபாய் ஆகும். அப்புறம் பார்க்கலாம்.';

export function fakeTelugu(table: Record<string, string | Error>): TeluguTranslator & { calls: Array<{ text: string; source: string; target: string }> } {
  const calls: Array<{ text: string; source: string; target: string }> = [];
  return {
    calls,
    label: 'stub/sarvam-translate:v1',
    async translate(text, source, target) {
      calls.push({ text, source, target });
      const out = table[text];
      if (out instanceof Error) throw out;
      return out ?? `[${target}] ${text}`;
    },
  };
}

const card = loadDomainCard('garage', 'config');
function service(te: TeluguTranslator | null, capPaise = 10_000) {
  const mayura = stubTranslate();
  const spend = new SpendGuard({ file: path.join(mkdtempSync(path.join(os.tmpdir(), 'gl-te-')), 'usage.jsonl'), now: () => new Date(), dailyCapPaise: capPaise, totalCapPaise: capPaise });
  return { mayura, spend, s: new SpeechService({ stt: null, translate: mayura, telugu: te, spend, config: loadSpeechConfig(), rateCard: card, now: () => Date.now() }) };
}

describe('DEC-361: Telugu digits and number words in the translation number guard (GL-9)', () => {
  it('Telugu digits read as numbers; an extra Telugu-digit amount is rejected; the same amount passes', () => {
    expect([...numbersIn('ధర ౪౫౦ రూపాయలు')]).toEqual([450]);
    expect(guardNumbers('450 ரூபாய்', 'ధర ౪౫౦ రూపాయలు').ok).toBe(true);
    expect(guardNumbers('450 ரூபாய்', 'ధర ౫౪౦ రూపాయలు')).toEqual({ ok: false, extra: [540] });
  });
  it('Telugu number words: "నాలుగు వందల యాభై" = 450; a wrong amount in words is rejected', () => {
    expect([...numbersIn('నాలుగు వందల యాభై రూపాయలు')]).toEqual([450]);
    expect(guardNumbers('450 ரூபாய்', 'ఐదు వందల రూపాయలు')).toEqual({ ok: false, extra: [500] });
  });
  it('existing Hindi, Tamil and Latin readings are unchanged', () => {
    expect([...numbersIn('चार सौ पचास रुपये')]).toEqual([450]);
    expect([...numbersIn('ரூ 1,200')]).toEqual([1200]);
    expect([...numbersIn('२५० रुपये')]).toEqual([250]);
  });
});

describe('DEC-360: Telugu goes through Sarvam-Translate, never Mayura', () => {
  it('ta -> te and the te -> ta read-back use the Telugu translator; Mayura gets no call; the preview passes the gate', async () => {
    const te = fakeTelugu({ [TA]: TE, [TE]: BACK });
    const { s, mayura } = service(te);
    const r = await s.previewAnswer(CASE, TA, 'te');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.preview.translated).toBe(TE);
    expect(r.preview.back).toBe(BACK);
    expect(r.preview.check).toEqual({ ok: true, issues: [] });
    expect(r.preview.provenance).toMatchObject({ source: 'live', model: 'sarvam-translate:v1', mode: 'formal' });
    expect(te.calls).toEqual([
      { text: TA, source: 'ta-IN', target: 'te-IN' },
      { text: TE, source: 'te-IN', target: 'ta-IN' },
    ]);
    expect(mayura.calls).toEqual([]);
  });

  it('Hindi is unchanged: a hi target still goes to Mayura and never to the Telugu translator', async () => {
    const te = fakeTelugu({});
    const { s, mayura } = service(te);
    await s.translate(CASE, TA, 'ta', 'hi');
    expect(mayura.calls[0]).toMatchObject({ source: 'ta-IN', target: 'hi-IN' });
    expect(te.calls).toEqual([]);
  });

  it('GL-9: a Telugu output carrying an amount the mechanic did not say is rejected (Telugu digits)', async () => {
    const { s } = service(fakeTelugu({ [TA]: 'హారన్ మార్చడానికి ౫౪౦ రూపాయలు అవుతుంది. తర్వాత చూసుకోవచ్చు.' }));
    const r = await s.translate(CASE, TA, 'ta', 'te');
    expect(r).toMatchObject({ status: 'rejected', category: 'guard_number', text: null });
  });

  it('GL-8 fail closed: no Telugu translator -> not_configured; a provider error -> failed with providerFault; nothing is shown', async () => {
    expect(await service(null).s.translate(CASE, TA, 'ta', 'te')).toMatchObject({ status: 'failed', category: 'not_configured', text: null });
    const { s } = service(fakeTelugu({ [TA]: new ProviderError('server', 'boom', 503, null, 2) }));
    expect(await s.translate(CASE, TA, 'ta', 'te')).toMatchObject({ status: 'failed', category: 'no_response', providerFault: true, text: null });
  });

  it('spend guard: over the cap there is no Telugu call (spend_cap); a failed call releases its reservation', async () => {
    const te = fakeTelugu({ [TA]: TE });
    const capped = service(te, 1);
    expect(await capped.s.translate(CASE, TA, 'ta', 'te')).toMatchObject({ status: 'failed', category: 'spend_cap' });
    expect(te.calls).toEqual([]);
    const failing = service(fakeTelugu({ [TA]: new ProviderError('server', 'boom', 503, null, 2) }));
    await failing.s.translate(CASE, TA, 'ta', 'te');
    expect(failing.spend.totals().total_paise).toBe(0);
    const ok = service(fakeTelugu({ [TA]: TE }));
    await ok.s.translate(CASE, TA, 'ta', 'te');
    expect(ok.spend.totals().total_paise).toBeGreaterThan(0);
  });
});

describe('DEC-362: the Telugu meaning gate works through the Tamil read-back and fails closed', () => {
  it('no read-back -> read_back_missing (the answer needs the explicit override)', async () => {
    const { s } = service(fakeTelugu({ [TA]: TE, [TE]: new ProviderError('timeout', 'slow', null, null, 2) }));
    const r = await s.previewAnswer(CASE, TA, 'te');
    expect(r.ok && r.preview.check.ok).toBe(false);
    expect(r.ok && r.preview.check.issues.map((i) => i.kind)).toEqual(['read_back_missing']);
  });

  it('"horn" mistranslated (read back as "animal horn" கொம்பு) -> item_lost; "later" dropped -> later_lost', async () => {
    const wrong = 'కొమ్ము మార్చడానికి 450 రూపాయలు అవుతుంది.';
    const { s } = service(fakeTelugu({ [TA]: wrong, [wrong]: 'கொம்பு மாத்த 450 ரூபாய் ஆகும்.' }));
    const r = await s.previewAnswer(CASE, TA, 'te');
    const kinds = r.ok ? r.preview.check.issues.map((i) => i.kind) : [];
    expect(kinds).toContain('item_lost');
    expect(kinds).toContain('later_lost');
  });

  it('Tamil letters in the Telugu are a script leak', async () => {
    const leak = 'ஹாரன் 450 రూపాయలు తర్వాత';
    const { s } = service(fakeTelugu({ [TA]: leak, [leak]: BACK }));
    const r = await s.previewAnswer(CASE, TA, 'te');
    expect(r.ok && r.preview.check.issues.map((i) => i.kind)).toContain('script_leak');
  });
});
