// B9 (Phase 8): /diag. One page of plain status from GET /api/diag: version, mode, whether a speech key and a
// garage passcode are set (yes/no only), the recorded library and storage health. No secrets, no spend figures.
import { useEffect, useState } from 'react';
import { AppBar } from './ui/components.tsx';

export interface DiagData {
  readonly version: string;
  readonly node: string;
  readonly mode: 'live' | 'sample';
  readonly live_available: boolean;
  readonly speech_key_set: boolean;
  readonly garage_passcode_set: boolean;
  readonly guided_demo: boolean;
  readonly library: null | { transcripts: number; translations: number; speech: number; speech_audio_present: number; clips: number; clips_audio_present: number; scenarios: number };
  readonly storage: { writable: boolean; cases: number; cases_ok: number; cases_read_only: number };
  readonly outbound_requests_blocked: number | null;
  readonly uptime_s: number;
}

function Row({ label, value, good }: { label: string; value: string; good?: boolean | null }) {
  const icon = good === true ? '✓' : good === false ? '✗' : '–';
  return (
    <tr>
      <th scope="row">{label}</th>
      <td className={good === true ? 'yes' : good === false ? 'no' : ''}>
        <span aria-hidden="true">{icon} </span>
        {value}
      </td>
    </tr>
  );
}

const yn = (b: boolean) => (b ? 'yes' : 'no');

export function Diag() {
  const [d, setD] = useState<DiagData | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    let live = true;
    fetch('/api/diag', { cache: 'no-store' })
      .then((r) => (r.ok ? (r.json() as Promise<DiagData>) : Promise.reject(new Error(String(r.status)))))
      .then((j) => live && setD(j))
      .catch(() => live && setErr(true));
    return () => {
      live = false;
    };
  }, []);
  return (
    <>
      <AppBar role="Status" />
      <main className="page diag">
        <header className="masthead">
          <p className="crumb">
            <a href="/">Greenlight</a> › Diagnostics
          </p>
          <h1>Status</h1>
          <p className="lede">What this server is running. Keys and passcodes are shown only as set or not set.</p>
        </header>
        {err && (
          <p className="status status-stale" role="alert">
            The status could not be loaded. Reload the page to try again.
          </p>
        )}
        {!d && !err && (
          <p className="status status-muted" aria-busy="true">
            Loading…
          </p>
        )}
        {d && (
          <>
            <section className="card" data-diag="app">
              <h2>App</h2>
              <table className="diag">
                <tbody>
                  <Row label="Version" value={d.version} />
                  <Row label="Node.js" value={d.node} />
                  <Row label="Mode" value={d.mode === 'live' ? 'Live speech' : 'Guided demo (recorded results, no provider calls)'} />
                  <Row label="Speech provider key set" value={yn(d.speech_key_set)} good={d.mode === 'live' ? d.speech_key_set : null} />
                  <Row label="Garage passcode set" value={yn(d.garage_passcode_set)} good={d.mode === 'live' ? d.garage_passcode_set : null} />
                  <Row label="Live speech available" value={yn(d.live_available)} />
                  <Row label="Guided demo available" value={yn(d.guided_demo)} />
                  {d.outbound_requests_blocked !== null && <Row label="Outbound requests blocked" value={String(d.outbound_requests_blocked)} good={d.outbound_requests_blocked === 0} />}
                </tbody>
              </table>
            </section>
            <section className="card" data-diag="library">
              <h2>Recorded library</h2>
              {d.library ? (
                <table className="diag">
                  <tbody>
                    <Row label="Scenarios" value={String(d.library.scenarios)} good={d.library.scenarios > 0} />
                    <Row label="Transcripts" value={String(d.library.transcripts)} good={d.library.transcripts > 0} />
                    <Row label="Translations" value={String(d.library.translations)} good={d.library.translations > 0} />
                    <Row label="Speech results" value={String(d.library.speech)} />
                    <Row label="Speech audio on this server" value={`${d.library.speech_audio_present} of ${d.library.speech}`} />
                    <Row label="Voice clips with audio" value={`${d.library.clips_audio_present} of ${d.library.clips}`} />
                  </tbody>
                </table>
              ) : (
                <p className="hint">Not loaded: the guided demo is off on this server.</p>
              )}
              <p className="hint">Recorded speech audio is not in the repository; without it the demo shows the text and offers this device's own voice where one is installed locally.</p>
            </section>
            <section className="card" data-diag="storage">
              <h2>Storage</h2>
              <table className="diag">
                <tbody>
                  <Row label="Data folder writable" value={yn(d.storage.writable)} good={d.storage.writable} />
                  <Row label="Cases on this server" value={String(d.storage.cases)} />
                  <Row label="Cases with an intact record" value={String(d.storage.cases_ok)} good={d.storage.cases_ok === d.storage.cases} />
                  <Row label="Cases in read-only recovery" value={String(d.storage.cases_read_only)} good={d.storage.cases_read_only === 0} />
                </tbody>
              </table>
            </section>
            <p className="hint">
              <a href="/diag/mic">Microphone check</a> · <a href="/verify">Verify a record</a>
            </p>
          </>
        )}
      </main>
    </>
  );
}
