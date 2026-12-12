// DEC-386: the one additive engine change for a Hindi-speaking mechanic. record_turn takes an optional language
// 'ta' | 'hi'; absent means 'ta', exactly the event every turn recorded before carried. Old ledgers and the golden flow
// keep their heads (replay-golden.test.ts runs unchanged).
import { describe, expect, it } from 'vitest';
import type { Command } from './commands.ts';
import { Harness } from './test-helpers.ts';

function openCase(): Harness {
  const h = new Harness();
  h.run({ command_id: h.nextCommandId(), type: 'open_case', actor: 'mechanic', source: 'tap', case_id: 'case-hi-mech', customer_language: 'en' });
  return h;
}
const turn = (h: Harness, extra: Record<string, unknown>): Command => ({ command_id: h.nextCommandId(), type: 'record_turn', actor: 'mechanic', source: 'typed', turn_id: `t${h.events.length}`, corrected_transcript: 'ब्रेक पैड घिस गया है', ...extra }) as Command;

describe('DEC-386: record_turn language (additive)', () => {
  it("DEC-386: no language -> the MECHANIC_TURN says 'ta' (unchanged)", () => {
    const h = openCase();
    const [e] = h.run(turn(h, {}));
    expect(e?.type).toBe('MECHANIC_TURN');
    expect(e?.type === 'MECHANIC_TURN' && e.payload.language).toBe('ta');
  });

  it("DEC-386: language 'hi' -> the MECHANIC_TURN says 'hi'", () => {
    const h = openCase();
    const [e] = h.run(turn(h, { language: 'hi' }));
    expect(e?.type === 'MECHANIC_TURN' && e.payload.language).toBe('hi');
  });

  it("DEC-386: language 'ta' given explicitly -> the same event as without it", () => {
    const a = openCase();
    const b = openCase();
    const [ea] = a.run(turn(a, {}));
    const [eb] = b.run(turn(b, { language: 'ta' }));
    expect(eb).toEqual(ea);
  });

  it.each(['en', 'te', 'auto', '', 'HI'])('DEC-386: language %j is rejected and nothing is recorded', (language) => {
    const h = openCase();
    const before = h.events.length;
    const r = h.try(turn(h, { language }));
    expect(r.ok).toBe(false);
    expect(h.events.length).toBe(before);
  });
});
