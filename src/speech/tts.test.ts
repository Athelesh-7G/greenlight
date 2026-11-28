import { describe, expect, it } from 'vitest';
import voicesJson from '../../config/voices.json' with { type: 'json' };
import type { HttpDeps } from './http.ts';
import { sarvamTts } from './tts.ts';
import { parseVoices } from './voices.ts';

const voices = parseVoices(voicesJson);
const wav = Buffer.from('RIFF0000WAVEfmt ').toString('base64');

function fakeFetch(statuses: Array<number | 'ok'>): HttpDeps & { bodies: string[] } {
  const bodies: string[] = [];
  let i = 0;
  return {
    bodies,
    fetch: async (_u, init) => {
      bodies.push(String(init?.body));
      const s = statuses[Math.min(i++, statuses.length - 1)]!;
      return s === 'ok' ? new Response(JSON.stringify({ request_id: 'r', audios: [wav] }), { status: 200 }) : new Response('{"error":{"code":"x"}}', { status: s });
    },
    sleep: async () => undefined,
    random: () => 0,
  };
}

describe('voices (DEC-37)', () => {
  it('Hindi is aparna_hi_customer on bulbul:v4-flash; Tamil is the B0 speaker', () => {
    expect(voices.hi).toMatchObject({ model: 'bulbul:v4-flash', speaker: 'aparna_hi_customer', pace: 1, language_code: 'hi-IN', alternative: 'shubh_hi_customer' });
    expect(voices.ta).toMatchObject({ model: 'bulbul:v4-flash', speaker: 'gokul_ta_narration' });
  });
});

describe('sarvamTts', () => {
  it('sends explicit model, speaker, pace and language_code, and decodes base64 WAV', async () => {
    const f = fakeFetch(['ok']);
    const audio = await sarvamTts('k', f).synthesize('नमस्ते', voices.hi!);
    expect(Buffer.from(audio).toString('ascii', 0, 4)).toBe('RIFF');
    expect(JSON.parse(f.bodies[0]!)).toEqual({ text: 'नमस्ते', language_code: 'hi-IN', speaker: 'aparna_hi_customer', model: 'bulbul:v4-flash', pace: 1 });
  });
  it('follows the taxonomy: 503 retried at most twice, 402 not retried', async () => {
    const busy = fakeFetch([503, 503, 503, 'ok']);
    await expect(sarvamTts('k', busy).synthesize('x', voices.hi!)).rejects.toMatchObject({ kind: 'rate_limited', attempts: 3 });
    const broke = fakeFetch([402, 'ok']);
    await expect(sarvamTts('k', broke).synthesize('x', voices.hi!)).rejects.toMatchObject({ kind: 'balance_exhausted', attempts: 1 });
  });
});
