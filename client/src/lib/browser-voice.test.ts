// B8 (A2): the optional "Browser voice (not Sarvam)" is offered only for a Hindi voice that the device reports as
// local (localService === true). A non-local voice is never offered and never used as a fallback.
import { describe, expect, it } from 'vitest';
import { pickLocalHindiVoice } from './sample.ts';

const v = (lang: string, localService: boolean, name = lang) => ({ lang, localService, name, voiceURI: name, default: false }) as unknown as SpeechSynthesisVoice;

describe('A2 browser voice: local Hindi only', () => {
  it('picks a local hi-IN voice', () => {
    expect(pickLocalHindiVoice([v('en-US', true), v('hi-IN', true, 'Lekha')])?.name).toBe('Lekha');
    expect(pickLocalHindiVoice([v('hi', true, 'Hindi')])?.name).toBe('Hindi');
  });
  it('never offers a non-local voice, even when it is the only Hindi voice', () => {
    expect(pickLocalHindiVoice([v('hi-IN', false, 'Google हिन्दी'), v('en-US', true)])).toBeNull();
    expect(pickLocalHindiVoice([v('hi-IN', false), v('hi-IN', true, 'Local')])?.name).toBe('Local');
  });
  it('ignores other languages that merely start with "hi" letters', () => {
    expect(pickLocalHindiVoice([v('hil-PH', true)])).toBeNull();
  });
});
