// GL-17 source-phrase matching: Unicode NFC, whitespace runs collapsed to one space, trimmed,
// and Latin letters case-folded. Tamil and Devanagari are not otherwise altered.

const LATIN_LETTER = /\p{Script=Latin}/u;

export function normalizeForMatch(text: string): string {
  const nfc = text.normalize('NFC').replace(/\s+/gu, ' ').trim();
  let out = '';
  for (const ch of nfc) out += LATIN_LETTER.test(ch) ? ch.toLowerCase() : ch;
  return out;
}

/** True when the (non-empty) phrase occurs in the transcript after normalisation. */
export function phraseInTranscript(phrase: string, transcript: string): boolean {
  const p = normalizeForMatch(phrase);
  if (p.length === 0) return false;
  return normalizeForMatch(transcript).includes(p);
}
