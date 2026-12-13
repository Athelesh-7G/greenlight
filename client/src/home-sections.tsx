// guide-heroes-open (DEC-405, DEC-406): three home-page sections.
// 1. Hands-free voice: the counts come from the voice registry through the same logic as scripts/voice-share.ts.
// 2. Recorded demo job: figures computed in the browser by caseStats (the function behind "Measured on this case")
//    from the sample record that /verify loads; "Verify this record" checks that same file. Never customers or usage.
// 3. Business model: ESTIMATES with the assumptions visible (client/src/business-model.ts, docs/BUSINESS-MODEL.md).
import { useEffect, useState } from 'react';
import { REPO_URL } from '../../config/branding.ts';
import { caseStats, mmss, type CaseStats } from '../../src/render/case-stats.ts';
import { voiceShareRows, voiceShareTotals } from './lib/voice/voice-share.ts';
import { STEPS } from './sample/walkthrough.ts';
import { costPerMonth, crore, LATER_PER_APPROVAL, marginPct, MEASURED_CALLS, MEASURED_PAISE_PER_APPROVAL, onePercentGaragesCrore, revenuePerYear, SCALE, totalCrore, twoWheelersCrore, WEDGES } from './business-model.ts';
import { Icon } from './ui/Icon.tsx';

export const SAMPLE_RECORD_URL = '/samples/receipt-seed.json';
export const BUSINESS_DOC_URL = `${REPO_URL}/blob/main/docs/BUSINESS-MODEL.md`;
const inr = (n: number) => `Rs ${n.toLocaleString('en-IN')}`;

// ---------------- 1. Hands-free voice ----------------
export function HandsFreeSection() {
  const rows = voiceShareRows();
  const t = voiceShareTotals(rows);
  const title = (id: string) => STEPS.find((s) => s.id === id)?.title ?? id;
  return (
    <section className="home-section handsfree" aria-labelledby="handsfree-title" data-section="hands-free">
      <div className="handsfree-copy">
        <h2 id="handsfree-title">Hands-free while the hands are busy</h2>
        <p>
          Tap <strong>Start listening</strong> once. Greenlight keeps listening for short commands in Tamil, Hindi or English while the mechanic works, pauses while the app is speaking, and stops after 20 minutes without a command. No audio is
          stored.
        </p>
        <p className="handsfree-count" data-voice-count={`${t['voice-run']}/${t.steps}`}>
          <strong>{t['voice-run']}</strong> of {t.steps} steps can run by voice. <strong>{t['tap-only']}</strong> are always a tap.
        </p>
        <p className="hint">Counted from the voice command registry for the guided demo's {t.steps} steps. Voice can point at a tap-only control; the person still taps it. Sending and confirming are never spoken.</p>
      </div>
      <div className="handsfree-visual">
        <div className="listen-orb" aria-hidden="true">
          <span className="listen-ring r1" />
          <span className="listen-ring r2" />
          <span className="listen-core">
            <Icon name="mic" size={26} />
          </span>
          <span className="listen-bars">
            {[0, 1, 2, 3, 4].map((i) => (
              <i key={i} style={{ animationDelay: `${i * 0.12}s` }} />
            ))}
          </span>
        </div>
        <ol className="handsfree-steps" aria-label="Guided-demo steps: voice or tap">
          {rows.map((r) => (
            <li key={r.step} data-share={r.share}>
              <span>{title(r.step)}</span>
              <span className={`share-chip share-${r.share === 'tap-only' ? 'tap' : 'voice'}`}>
                <Icon name={r.share === 'tap-only' ? 'check' : 'mic'} size={14} />
                {r.share === 'tap-only' ? 'Tap' : 'Voice'}
              </span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

// ---------------- 2. Recorded demo job ----------------
interface SampleRecord {
  readonly events: readonly { readonly event: unknown }[];
  readonly receipt?: { readonly total_paise?: number; readonly ledger_length?: number };
}
export type JobCard = { readonly stats: CaseStats; readonly entries: number; readonly totalPaise: number | null };
/** Pure: the card's figures from the sample record file (the same caseStats the garage card uses). */
export function jobCardFrom(record: SampleRecord): JobCard {
  return { stats: caseStats(record.events), entries: record.events.length, totalPaise: typeof record.receipt?.total_paise === 'number' ? record.receipt.total_paise : null };
}

export function DemoJobSection() {
  const [card, setCard] = useState<JobCard | 'error' | null>(null);
  useEffect(() => {
    let on = true;
    fetch(SAMPLE_RECORD_URL, { cache: 'no-store' })
      .then(async (r) => {
        if (!r.ok) throw new Error(String(r.status));
        const rec = (await r.json()) as SampleRecord;
        if (on) setCard(jobCardFrom(rec));
      })
      .catch(() => on && setCard('error'));
    return () => {
      on = false;
    };
  }, []);
  return (
    <section className="home-section demo-job" aria-labelledby="demo-job-title" data-section="demo-job">
      <div>
        <h2 id="demo-job-title">Job numbers, straight from the ledger</h2>
        <p>
          These figures are not typed in: your browser computes them from the record of a sample job, with the same code that shows a mechanic "This job in numbers". Open the same record on /verify and check it yourself.
        </p>
        <a className="button secondary" href="/verify?load=sample" data-action="verify-demo-job">
          <Icon name="shield" size={18} />
          <span>Verify this record</span>
        </a>
      </div>
      <figure className="job-card" aria-labelledby="job-card-title">
        <header>
          <strong id="job-card-title">Recorded demo job</strong>
          <span className="mini-sample">Sample record · not customers or usage</span>
        </header>
        {card === null && <p className="hint">Reading the sample record…</p>}
        {card === 'error' && <p className="hint">The sample record could not be loaded. It is in the repository at samples/receipt-seed.json.</p>}
        {card !== null && card !== 'error' && (
          <dl className="job-card-list">
            <div>
              <dt>First finding accepted → customer confirmed</dt>
              <dd data-stat="accept-to-confirm">{card.stats.accept_to_confirm_ms === null ? 'not in the record' : mmss(card.stats.accept_to_confirm_ms)}</dd>
            </div>
            <div>
              <dt>Actions by recorded source</dt>
              <dd data-stat="sources">
                spoken {card.stats.sources.stt} · tap {card.stats.sources.tap}
                {card.stats.sources.typed > 0 ? ` · typed ${card.stats.sources.typed}` : ''}
                {card.stats.sources.rules > 0 ? ` · tap on a speech finding ${card.stats.sources.rules}` : ''}
              </dd>
            </div>
            <div>
              <dt>Approvals voided by a price change</dt>
              <dd data-stat="voided">
                {card.stats.approvals_voided} voided · {card.stats.reconfirmed} re-confirmed
              </dd>
            </div>
            <div>
              <dt>Confirm taps · confirmed total</dt>
              <dd data-stat="confirms">
                {card.stats.confirms}
                {card.totalPaise !== null ? ` · ₹${(card.totalPaise / 100).toLocaleString('en-IN')}` : ''}
              </dd>
            </div>
            <div>
              <dt>Ledger entries</dt>
              <dd data-stat="entries">{card.entries}</dd>
            </div>
          </dl>
        )}
        <figcaption>A scripted sample case run through the real consent engine (samples/receipt-seed.json, written by npm run trace).</figcaption>
      </figure>
    </section>
  );
}

// ---------------- 3. Business model (estimates) ----------------
export function BusinessSection() {
  const rows = WEDGES.map((w) => ({ w, cost: costPerMonth(w), margin: marginPct(w), rev: crore(revenuePerYear(w)) }));
  const max = Math.max(...rows.map((r) => r.rev));
  // Label above each bar, so the chart stays readable from a 320 px phone to a wide screen.
  const barH = 26;
  const labelH = 22;
  const gap = 18;
  const chartW = 360;
  const valueW = 92;
  const row = labelH + barH + gap;
  const h = rows.length * row - gap;
  return (
    <section className="home-section business" aria-labelledby="business-title" data-section="business">
      <h2 id="business-title">Business model</h2>
      <p className="estimate-caption" data-estimate="yes">
        <Icon name="info" size={16} /> <strong>Estimates, not results.</strong> Assumed prices and customer counts; no users, pilots or revenue are claimed.
      </p>
      <div className="business-grid">
        <figure className="business-chart">
          <svg viewBox={`0 0 ${chartW} ${h}`} role="img" aria-labelledby="business-chart-title business-chart-desc" preserveAspectRatio="xMinYMin meet">
            <title id="business-chart-title">Estimated revenue per year at the assumed customer counts</title>
            <desc id="business-chart-desc">{rows.map((r) => `${r.w.name}: about Rs ${r.rev} crore`).join('; ')}</desc>
            {rows.map((r, i) => {
              const y = i * row;
              const wBar = Math.max(4, ((chartW - valueW) * r.rev) / max);
              return (
                <g key={r.w.id} data-bar={r.w.id}>
                  <text x={0} y={y + 15} className="bm-label">
                    {r.w.name}
                  </text>
                  <rect x={0} y={y + labelH} width={wBar} height={barH} rx={6} className={`bm-bar bm-${r.w.id}`} />
                  <text x={wBar + 8} y={y + labelH + barH / 2} dominantBaseline="middle" className="bm-value">
                    ~Rs {r.rev} cr
                  </text>
                </g>
              );
            })}
          </svg>
          <figcaption>
            Total about <strong>Rs {totalCrore()} crore a year</strong> at these assumptions. At 1% of the assumed garages: about Rs {onePercentGaragesCrore()} crore a year. Later: about Rs {LATER_PER_APPROVAL} per approval from OEMs, marketplaces or insurers.
          </figcaption>
        </figure>
        <div className="table-scroll">
          <table className="business-table">
            <caption className="sr-only">Assumptions per wedge</caption>
            <thead>
              <tr>
                <th scope="col">Wedge</th>
                <th scope="col">Price / month</th>
                <th scope="col">Approvals / month</th>
                <th scope="col">Speech cost / month</th>
                <th scope="col">Margin</th>
                <th scope="col">Assumed customers</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.w.id} data-wedge={r.w.id}>
                  <th scope="row">{r.w.name}</th>
                  <td data-label="Price / month">{inr(r.w.pricePerMonth)}</td>
                  <td data-label="Approvals / month">~{r.w.approvalsPerMonth}</td>
                  <td data-label="Speech cost / month">~{inr(r.cost)}</td>
                  <td data-label="Margin">~{r.margin}%</td>
                  <td data-label="Assumed customers">{r.w.baseNote}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <ul className="business-notes">
        <li>
          Speech cost: about Rs {(MEASURED_PAISE_PER_APPROVAL / 100).toFixed(2)} per approval, the server's own spend estimate for one complete case ({MEASURED_CALLS} speech calls) in a measured run.
        </li>
        <li>
          Scale: about {twoWheelersCrore()} crore two-wheelers (estimate: {Math.round(SCALE.twoWheelerShare * 100)}% of {SCALE.vehiclesCrore} crore vehicles in the 2020 Road Transport Year Book); {SCALE.registered2025Crore} crore two-wheelers registered in 2025 (Vahan, via Autocar India).
        </li>
      </ul>
      <p>
        <a href={BUSINESS_DOC_URL} target="_blank" rel="noopener noreferrer" data-action="business-doc">
          Assumptions and sources (docs/BUSINESS-MODEL.md)
        </a>
      </p>
    </section>
  );
}
