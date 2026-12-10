// Voice provenance (DEC-203 D4, DEC-304, DEC-305). runAsVoice marks a handler call as voice-run for the SYNCHRONOUS
// duration of fn, with the commandId the server registered for the spoken command. A voice-capable handler reads
// getVoiceRun() at call time, before its first await, and sends voiceBody(run) = {source:'stt', commandId}. Tap-only
// controls never read it. The api layer reports the outcome of every voice-cited request back here, so the voice
// queue can show done / failed per action (awaitVoiceResult).

export interface VoiceRun {
  readonly source: 'stt';
  readonly commandId: string;
}

let current: VoiceRun | undefined;

/** The voice run in progress (synchronously), or undefined for a tap. */
export function getVoiceRun(): VoiceRun | undefined {
  return current;
}

/** 'stt' while a runAsVoice callback is running synchronously; otherwise undefined. */
export function getVoiceSource(): 'stt' | undefined {
  return current?.source;
}

/** Runs fn with the voice flag (and command id) set; cleared when fn returns or throws (also when fn returns a promise). */
export function runAsVoice<T>(fn: () => T, commandId = ''): T {
  const prev = current;
  current = { source: 'stt', commandId };
  try {
    return fn();
  } finally {
    current = prev;
  }
}

/** The request-body fragment for a voice-capable handler: {source:'stt', commandId} when voice-run, else nothing. */
export function voiceBody(run: VoiceRun | 'stt' | undefined): { source?: 'stt'; commandId?: string } {
  if (!run) return {};
  if (run === 'stt') return { source: 'stt' };
  return run.commandId ? { source: 'stt', commandId: run.commandId } : { source: 'stt' };
}

// ---------------------------------------------------------------- outcome bus (api -> voice queue)

export type VoiceResult = { readonly ok: true } | { readonly ok: false; readonly code: string; readonly message: string };
const waiters = new Map<string, Array<(r: VoiceResult) => void>>();

/** Called by the api layer for every request that carried a commandId with source 'stt'. */
export function reportVoiceResult(commandId: string, r: VoiceResult): void {
  const list = waiters.get(commandId);
  const next = list?.shift();
  if (list && list.length === 0) waiters.delete(commandId);
  next?.(r);
}

/**
 * The next reported outcome for this commandId (register BEFORE pressing the control). 'timeout' if none arrives in
 * time: the handler sent nothing (for example a local validation stopped it) or the network is slow.
 */
export function awaitVoiceResult(commandId: string, ms: number): Promise<VoiceResult | 'timeout'> {
  return new Promise((resolve) => {
    let settled = false;
    const done = (r: VoiceResult | 'timeout') => {
      if (settled) return;
      settled = true;
      resolve(r);
    };
    const list = waiters.get(commandId) ?? [];
    list.push(done);
    waiters.set(commandId, list);
    setTimeout(() => {
      const l = waiters.get(commandId);
      if (l) {
        const i = l.indexOf(done);
        if (i >= 0) l.splice(i, 1);
        if (l.length === 0) waiters.delete(commandId);
      }
      done('timeout');
    }, ms);
  });
}
