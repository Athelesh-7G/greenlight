// Upgrade prep (DEC-203, D4): marks a handler call as voice-run, so the request it sends records source 'stt'.
// The flag is set only for the SYNCHRONOUS duration of fn: a handler must read getVoiceSource() at call time,
// before its first await. Only the seven voice-capable handlers read it (mechanic: use-transcript, accept-finding,
// map-finding, add-item, edit-item quantity; customer: send-question, apply-budget). Tap-only controls never do.

let voiceRun = false;

/** 'stt' while a runAsVoice callback is running synchronously; otherwise undefined. */
export function getVoiceSource(): 'stt' | undefined {
  return voiceRun ? 'stt' : undefined;
}

/** Runs fn with the voice flag set; the flag is cleared when fn returns or throws (also when fn returns a promise). */
export function runAsVoice<T>(fn: () => T): T {
  const prev = voiceRun;
  voiceRun = true;
  try {
    return fn();
  } finally {
    voiceRun = prev;
  }
}

/** The request-body fragment for a voice-capable handler: { source: 'stt' } when voice-run, else nothing. */
export function voiceBody(source: 'stt' | undefined): { source?: 'stt' } {
  return source ? { source } : {};
}
