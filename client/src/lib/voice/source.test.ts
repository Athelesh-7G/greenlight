import { describe, expect, it } from 'vitest';
import { getVoiceRun, getVoiceSource, runAsVoice, voiceBody } from './source.ts';

describe('voice source flag (DEC-203, D4)', () => {
  it('is set only for the synchronous duration of runAsVoice', async () => {
    expect(getVoiceSource()).toBeUndefined();
    let inside: 'stt' | undefined;
    let afterAwait: 'stt' | undefined = 'stt';
    const p = runAsVoice(async () => {
      inside = getVoiceSource();
      await Promise.resolve();
      afterAwait = getVoiceSource();
    });
    expect(getVoiceSource()).toBeUndefined();
    await p;
    expect(inside).toBe('stt');
    expect(afterAwait).toBeUndefined();
  });
  it('is cleared when fn throws', () => {
    expect(() =>
      runAsVoice(() => {
        throw new Error('x');
      }),
    ).toThrow('x');
    expect(getVoiceSource()).toBeUndefined();
  });
  it('voiceBody adds source (and the commandId) only when voice-run', () => {
    expect(voiceBody(undefined)).toEqual({});
    expect(voiceBody('stt')).toEqual({ source: 'stt' });
    expect(runAsVoice(() => voiceBody(getVoiceRun()), 'cmd-1')).toEqual({ source: 'stt', commandId: 'cmd-1' });
  });
});
