// Lane A (DEC-203, audit A.4 rules 1 and 3): the registry never names a VOICE_NEVER control, and every tap-only
// control it names is prepare-only (focused and pulsed, never clicked).
import { describe, expect, it } from 'vitest';
import { COMMAND_ACTIONS, PREPARE_ONLY, VOICE_ACTIONS, VOICE_NEVER, voiceAction } from './registry.ts';

describe('voice registry (DEC-203)', () => {
  it('no registry entry reaches a VOICE_NEVER control', () => {
    const never = new Set<string>(VOICE_NEVER);
    expect(VOICE_ACTIONS.filter((a) => never.has(a.dataAction))).toEqual([]);
  });

  it('tap-only controls are prepare-only; prepare never writes', () => {
    const tapOnly = new Set<string>(PREPARE_ONLY);
    for (const a of VOICE_ACTIONS) {
      if (tapOnly.has(a.dataAction)) expect(a.kind, a.id).toBe('prepare');
      if (a.kind === 'prepare') expect(a.ledger, a.id).toBe(false);
    }
  });

  it('only the seven voice-capable handlers write the ledger', () => {
    expect(VOICE_ACTIONS.filter((a) => a.ledger).map((a) => a.dataAction).sort()).toEqual(['accept-finding', 'add-item', 'apply-change', 'map-finding', 'save-budget', 'send-question', 'use-transcript']);
  });

  it('every command maps to registered actions; refusals and cancel map to none', () => {
    for (const ids of Object.values(COMMAND_ACTIONS)) for (const id of ids) expect(() => voiceAction(id)).not.toThrow();
    expect(COMMAND_ACTIONS.refuse_send).toEqual([]);
    expect(COMMAND_ACTIONS.refuse_confirm).toEqual([]);
    expect(COMMAND_ACTIONS.refuse_tap).toEqual([]);
  });

  it('ids are unique', () => {
    expect(new Set(VOICE_ACTIONS.map((a) => a.id)).size).toBe(VOICE_ACTIONS.length);
  });
});
