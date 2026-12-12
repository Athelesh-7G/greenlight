// DEC-230 follow-up: the English gloss check uses the case's own domain card ("ro-" = RO card), not the global one.
import { describe, expect, it } from 'vitest';
import type { RateCard } from '../src/engine/rate-card.ts';
import { GlossService, glossHash } from './gloss.ts';
import { makeKit } from './test-kit.ts';
import type { SpeechService } from './speech.ts';

describe('gloss check per case card (DEC-230)', () => {
  it('a Tamil reason naming an RO part is checked against the RO card for an ro- case only', async () => {
    const kit = await makeKit({ GL_DOMAIN_RO: '1' });
    try {
      const TA = 'ஆர்ஓ மெம்பரேன் மாத்தணும்';
      const fake = { translate: async () => ({ status: 'ok', text: 'It needs to be replaced.', sent_text: TA, provenance: null, category: null }) } as unknown as SpeechService;
      const asked: string[] = [];
      const cardFor = (id: string): RateCard => {
        asked.push(id);
        return kit.services.cardFor(id);
      };
      const g = new GlossService({ speechFor: () => fake, publish: () => {}, cardFor });
      await g.ensure('ro-0123456789abcde', TA, 'ta');
      // the RO card knows the membrane, so the English that drops it fails the check
      expect(g.peek('ro-0123456789abcde', TA, 'ta')?.check_ok).toBe(false);
      expect(asked).toEqual(['ro-0123456789abcde']);
      // the same text in a garage case is checked against the garage card, which has no membrane
      const g2 = new GlossService({ speechFor: () => fake, publish: () => {}, cardFor });
      await g2.ensure('c0123456789abcde', TA, 'ta');
      expect(g2.peek('c0123456789abcde', TA, 'ta')?.check_ok).toBe(true);
    } finally {
      await kit.close();
    }
  });
  it('the cache key includes the domain: the same text in a garage case and an RO case is two entries, two calls', async () => {
    const kit = await makeKit({ GL_DOMAIN_RO: '1' });
    try {
      const TA = 'ஆர்ஓ மெம்பரேன் மாத்தணும்';
      let calls = 0;
      const fake = { translate: async () => { calls += 1; return { status: 'ok', text: 'It needs to be replaced.', sent_text: TA, provenance: null, category: null }; } } as unknown as SpeechService;
      const g = new GlossService({ speechFor: () => fake, publish: () => {}, cardFor: (id) => kit.services.cardFor(id) });
      await g.ensure('ro-0123456789abcde', TA, 'ta');
      await g.ensure('c0123456789abcde', TA, 'ta');
      expect(calls).toBe(2);
      expect(g.calls).toBe(2);
      const ro = g.peek('ro-0123456789abcde', TA, 'ta');
      const garage = g.peek('c0123456789abcde', TA, 'ta');
      expect(ro?.hash).not.toBe(garage?.hash);
      expect(ro?.check_ok).toBe(false);
      expect(garage?.check_ok).toBe(true);
      expect(glossHash(TA, 'ta', 'ro')).not.toBe(glossHash(TA, 'ta', 'garage'));
      // a second garage case with the same text reuses the garage entry (no third call)
      await g.ensure('c0123456789abcdf', TA, 'ta');
      expect(calls).toBe(2);
    } finally {
      await kit.close();
    }
  });
});
