// Policy v2 (DEC-303, DEC-305): a tap-only control is only ever highlighted (prepare), never clicked; only the
// voice-capable routes write the ledger; every command maps to registered actions.
import { describe, expect, it } from 'vitest';
import { COMMAND_ACTIONS, TAP_NAMES, TAP_ONLY, VOICE_ACTIONS, isTapOnly, voiceAction } from './registry.ts';

describe('voice registry v2 (DEC-303, DEC-305)', () => {
  it('every entry on a tap-only control is prepare-only; prepare never writes', () => {
    for (const a of VOICE_ACTIONS) {
      if (isTapOnly(a.dataAction)) expect(a.kind, a.id).toBe('prepare');
      if (a.kind === 'prepare') expect(a.ledger, a.id).toBe(false);
    }
  });

  it('every tap-only control has a highlight entry and a spoken name', () => {
    for (const t of TAP_ONLY) {
      expect(VOICE_ACTIONS.some((a) => a.dataAction === t && a.kind === 'prepare'), t).toBe(true);
      expect(TAP_NAMES[t]).toBeTruthy();
    }
  });

  it('only the voice-capable routes write the ledger', () => {
    expect(VOICE_ACTIONS.filter((a) => a.ledger).map((a) => a.dataAction).sort()).toEqual(
      ['accept-finding', 'add-item', 'apply-change', 'apply-reason', 'confirm-remove-item', 'dismiss-finding', 'map-finding', 'save-budget', 'use-transcript'],
    );
  });

  it('the spoken price is prepare-only on Set; send question is tap-only (GL-6, DEC-302)', () => {
    expect(voiceAction('price_prepare')).toMatchObject({ dataAction: 'apply-change', kind: 'prepare', ledger: false });
    expect(VOICE_ACTIONS.filter((a) => a.dataAction === 'send-question').map((a) => a.kind)).toEqual(['prepare']);
  });

  it('every command maps to registered actions; tap maps only to prepare entries', () => {
    for (const ids of Object.values(COMMAND_ACTIONS)) for (const id of ids) expect(() => voiceAction(id)).not.toThrow();
    for (const id of COMMAND_ACTIONS.tap) expect(voiceAction(id).kind).toBe('prepare');
    expect(COMMAND_ACTIONS.stop_listening).toEqual([]);
  });

  it('ids are unique', () => {
    expect(new Set(VOICE_ACTIONS.map((a) => a.id)).size).toBe(VOICE_ACTIONS.length);
  });
});
