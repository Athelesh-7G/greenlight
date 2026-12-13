// taps-and-stats Task D: "This job in numbers", a small read-only card. Case figures come from the case ledger through
// GET /api/cases/:id/stats (no write, no schema change); round trips are the last ones measured on THIS device by
// startTiming. Nothing is estimated: a figure that is not there says so. No speech-cost line: the spend log holds no
// case data by design, so a per-case cost cannot be derived from what is recorded. English only (garage readers).
import { useEffect, useState } from 'react';
import { mmss, type CaseStats } from '../../../src/render/case-stats.ts';
import { api } from '../lib/api.ts';
import { lastTiming, useTimingsTick } from '../lib/debug.tsx';

const NOT_YET = 'not measured yet';
const ms = (v: number | null) => (v === null ? NOT_YET : `${v.toLocaleString('en-IN')} ms`);

export function JobNumbers({ caseId, revision, sample = false }: { caseId: string; revision: number; sample?: boolean }) {
  const [stats, setStats] = useState<CaseStats | null>(null);
  useTimingsTick();
  useEffect(() => {
    let on = true;
    void api<{ stats: CaseStats }>('GET', `/api/cases/${encodeURIComponent(caseId)}/stats`).then((r) => on && r.ok && setStats(r.data.stats));
    return () => {
      on = false;
    };
  }, [caseId, revision]);
  if (!stats) return null;
  const s = stats.sources;
  return (
    <section className="job-numbers ws-sub" lang="en" aria-labelledby="job-numbers-title" data-job-numbers>
      <h3 id="job-numbers-title">This job in numbers</h3>
      <p className="hint">Measured on this case{sample ? ' (Guided demo: recorded speech results, no provider calls)' : ''}</p>
      <dl className="job-numbers-list">
        <div>
          <dt>First finding accepted → customer confirmed</dt>
          <dd data-stat="accept-to-confirm">{stats.accept_to_confirm_ms === null ? NOT_YET : mmss(stats.accept_to_confirm_ms)}</dd>
        </div>
        <div>
          <dt>Actions by recorded source</dt>
          <dd data-stat="sources">
            spoken {s.stt} · tap {s.tap}
            {s.typed > 0 ? ` · typed ${s.typed}` : ''}
            {s.rules > 0 ? ` · tap on a speech finding ${s.rules}` : ''}
          </dd>
        </div>
        <div>
          <dt>Customer questions</dt>
          <dd data-stat="questions">
            {stats.questions_asked} asked · {stats.questions_answered} answered
          </dd>
        </div>
        <div>
          <dt>Approvals voided by a change</dt>
          <dd data-stat="voided">
            {stats.approvals_voided} voided · {stats.reconfirmed} re-confirmed
          </dd>
        </div>
        <div>
          <dt>Round trips on this device (last)</dt>
          <dd data-stat="timings">
            speech-to-text {ms(lastTiming('stt'))} · Send with translation {ms(lastTiming('send'))} · Confirm {ms(lastTiming('confirm'))}
          </dd>
        </div>
      </dl>
    </section>
  );
}
