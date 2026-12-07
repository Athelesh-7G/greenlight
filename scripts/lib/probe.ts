// Finale Phase 1.1 (item 4): the preflight --sarvam-probe through the server's own spend accounting. One PAID
// speech-to-text call at most: the caps (GL_SPEND_DAILY_PAISE / GL_SPEND_TOTAL_PAISE) are checked against
// DATA_DIR/usage.jsonl BEFORE the call (SpendGuard.reserve), and the estimate is appended to the same file afterwards
// (SpendGuard.commit). The client's own retry is refused locally, so at most one request reaches the provider.
//
// Accounting rule: when a request was actually sent, its estimate is recorded even if the call failed (the provider may
// bill it; over-counting is the safe side for a cap). When nothing was sent, the reservation is released.
// A server already running keeps its own in-memory totals and sees this line after its next restart.
import path from 'node:path';
import { SpendGuard, istDay, sttEstimatePaise } from '../../server/spend.ts';
import { defaultHttpDeps, ProviderError, type HttpDeps } from '../../src/speech/http.ts';
import { sarvamStt, type SttOptions } from '../../src/speech/stt.ts';

export interface ProbeInput {
  readonly apiKey: string;
  readonly dataDir: string;
  readonly dailyCapPaise: number;
  readonly totalCapPaise: number;
  readonly audio: Uint8Array;
  readonly mime: string;
  readonly durationMs: number;
  readonly opts: SttOptions;
  readonly http?: HttpDeps;
  readonly now?: () => Date;
}

export interface ProbeResult {
  readonly level: 'PASS' | 'WARN' | 'FAIL';
  readonly detail: string;
  /** requests that reached the (fake or real) provider: 0 or 1 */
  readonly calls: number;
  readonly est_paise: number;
  readonly recorded: boolean;
  readonly usageFile: string;
}

const PLAIN: Record<string, string> = { auth: 'key rejected', balance_exhausted: 'account cannot be used right now', request: 'no usable answer on the first try (not retried)', rate_limited: 'rate limited', timeout: 'timed out', network: 'network', server: 'provider error', bad_response: 'unreadable answer' };

export async function sarvamProbe(input: ProbeInput): Promise<ProbeResult> {
  const now = input.now ?? (() => new Date());
  const usageFile = path.join(path.resolve(input.dataDir), 'usage.jsonl');
  const guard = new SpendGuard({ file: usageFile, now, dailyCapPaise: input.dailyCapPaise, totalCapPaise: input.totalCapPaise });
  await guard.load();
  const r = await guard.reserve({ ms: input.durationMs });
  if (!r) {
    const t = guard.totals();
    return { level: 'WARN', detail: `refused before any call: about ${sttEstimatePaise(input.durationMs)} paise would exceed a cap (today ${t.today_paise}/${t.daily_cap_paise}, total ${t.total_paise}/${t.total_cap_paise} paise; day ${istDay(now())} IST)`, calls: 0, est_paise: 0, recorded: false, usageFile };
  }
  const http = input.http ?? defaultHttpDeps;
  let calls = 0;
  const once: HttpDeps = {
    ...http,
    // A second attempt (the client's own retry) is refused locally as a 400, which the client never retries.
    fetch: async (url, init) => (calls++ === 0 ? http.fetch(url, init) : new Response('{"error":{"code":"preflight_single_call"}}', { status: 400 })),
  };
  const sent = () => Math.min(calls, 1);
  const t0 = performance.now();
  const stt = sarvamStt(input.apiKey, once);
  try {
    const out = await stt.transcribe(input.audio, input.mime, input.opts);
    await guard.commit(r, stt.label(input.opts));
    const ms = Math.round(performance.now() - t0);
    return { level: out.transcript.trim() ? 'PASS' : 'FAIL', detail: `transcript ${out.transcript.trim().length} characters in ${ms} ms (1 call, ${r.est_paise} paise recorded)`, calls: 1, est_paise: r.est_paise, recorded: true, usageFile };
  } catch (e) {
    const made = sent();
    if (made > 0) await guard.commit(r, stt.label(input.opts));
    else guard.release(r);
    const kind = e instanceof ProviderError ? e.kind : 'error';
    return { level: 'FAIL', detail: `${PLAIN[kind] ?? 'failed'} after ${Math.round(performance.now() - t0)} ms (${made} call made${made ? `, ${r.est_paise} paise recorded` : ', nothing recorded'})`, calls: made, est_paise: made ? r.est_paise : 0, recorded: made > 0, usageFile };
  }
}
