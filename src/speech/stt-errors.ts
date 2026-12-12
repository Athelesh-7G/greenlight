// Finale Phase 1 (bugs 1 and 4): one safe, machine-readable category for every way a speech upload can fail, shared
// by the server (sent as `category` next to `code`) and both screens (which pick their own plain-language line).
// Categories never carry provider text, keys or stack traces.

export const SPEECH_FAILURES = [
  'key_rejected', // the provider refused the API key (401/403)
  'no_credits', // the provider account has no credits left or no access (402, 429 seat budget)
  'too_long', // the recording is longer than the limit
  'too_large', // the upload is over the byte limit
  'empty_audio', // nothing was uploaded
  'unsupported_format', // not an audio type the app accepts
  'audio_rejected', // the provider refused this recording (HTTP 400/422: too long for it, or a format it cannot read)
  'invalid_upload', // a malformed upload (missing or bad headers)
  'rate_limited', // too many requests (ours or the provider's 429 after retries)
  'unavailable', // provider outage, 5xx, timeout or network failure after retries
  'timeout', // the browser gave up waiting (client-side only)
  'offline', // the browser could not reach the server (client-side only)
  'cancelled', // the user tapped Cancel (client-side only)
  'nothing_heard',
  'wrong_language',
  'paused', // the server's spend cap is reached (never shown with amounts)
  'key_not_set',
  'needs_key',
] as const;
export type SpeechFailure = (typeof SPEECH_FAILURES)[number];

/** Failures that may clear on their own: only these offer Retry of the same recording (never a rejected key, a
 * format, a size or "nothing heard", where sending the same audio again cannot help). */
const TRANSIENT: ReadonlySet<SpeechFailure> = new Set<SpeechFailure>(['rate_limited', 'unavailable', 'timeout', 'offline']);
export const isTransient = (f: SpeechFailure): boolean => TRANSIENT.has(f);

const BY_CODE: Readonly<Record<string, SpeechFailure>> = {
  PROVIDER_AUTH: 'key_rejected',
  PROVIDER_BALANCE: 'no_credits',
  TOO_LONG: 'too_long',
  TOO_LARGE: 'too_large',
  AUDIO_TOO_LARGE: 'too_large',
  EMPTY_AUDIO: 'empty_audio',
  UNSUPPORTED_MEDIA: 'unsupported_format',
  PROVIDER_REJECTED_AUDIO: 'audio_rejected',
  BAD_DURATION: 'invalid_upload',
  MISSING_COMMAND_ID: 'invalid_upload',
  INVALID_REQUEST: 'invalid_upload',
  RATE_LIMITED: 'rate_limited',
  PROVIDER_BUSY: 'rate_limited',
  PROVIDER_ERROR: 'unavailable',
  NOTHING_HEARD: 'nothing_heard',
  UNSUPPORTED_LANGUAGE: 'wrong_language',
  PROVIDER_CAP: 'paused',
  KEY_NOT_SET: 'key_not_set',
  NEEDS_KEY: 'needs_key',
};

/** The category for a server response: its `category` when it is a known one, else derived from its `code`. */
export function speechFailureOf(body: { readonly code?: unknown; readonly category?: unknown } | null | undefined, httpStatus = 0): SpeechFailure {
  const c = body?.category;
  if (typeof c === 'string' && (SPEECH_FAILURES as readonly string[]).includes(c)) return c as SpeechFailure;
  const code = typeof body?.code === 'string' ? body.code : '';
  if (BY_CODE[code]) return BY_CODE[code];
  if (httpStatus === 413) return 'too_large';
  if (httpStatus === 415) return 'unsupported_format';
  if (httpStatus === 429) return 'rate_limited';
  return 'unavailable';
}
