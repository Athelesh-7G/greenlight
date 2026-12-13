// /verify (B4): a public page that checks a Greenlight record file in the browser. No login, no upload: the file is
// read locally, hashed with WebCrypto and re-folded with the real engine. "Load the sample record" fetches a static
// synthetic file from this site; nothing is ever sent back.
import { useEffect, useRef, useState } from 'react';
import { formatRupees } from '../../../src/render/numbers.ts';
import { ReceiptView } from '../receipt/ReceiptView.tsx';
import { Icon } from '../ui/Icon.tsx';
import { AppBar } from '../ui/components.tsx';
import { ComputedChip } from '../ui/Provenance.tsx';
import { exploreChain, matchFingerprint, parseFingerprintFragment, parseRecordText, tamperOnePrice, verifyRecord, type ExplorerRow, type FingerprintRef, type Tamper, type VerifyReport } from './verify-logic.ts';
import type { ChainLine } from '../../../src/ledger/verify-core.ts';

const SAMPLE_URL = '/samples/receipt-seed.json';

type Explored = { rows: ExplorerRow[]; lines: ChainLine[]; failSeq: number | null } | null;
type Phase = { kind: 'empty' } | { kind: 'checking' } | { kind: 'done'; report: VerifyReport; tamper: Tamper | null; explored: Explored };

export function VerifyPage() {
  const [text, setText] = useState('');
  const [file, setFile] = useState<unknown>(null);
  const [phase, setPhase] = useState<Phase>({ kind: 'empty' });
  const [loadingSample, setLoadingSample] = useState(false);
  const [sampleError, setSampleError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const check = async (data: unknown, tamper: Tamper | null = null) => {
    setPhase({ kind: 'checking' });
    const target = tamper ? tamper.file : data;
    const report = await verifyRecord(target);
    setPhase({ kind: 'done', report, tamper, explored: report.kind === 'unreadable' ? null : await exploreChain(target) });
  };
  const useText = async (t: string) => {
    setText(t);
    const data = parseRecordText(t);
    setFile(data ?? null);
    await check(data);
  };
  const onFile = async (f: File | undefined) => {
    if (!f) return;
    await useText(await f.text());
  };
  const loadSample = async () => {
    setLoadingSample(true);
    setSampleError(null);
    try {
      const res = await fetch(SAMPLE_URL, { cache: 'no-store' });
      if (!res.ok) throw new Error(String(res.status));
      await useText(await res.text());
    } catch {
      setSampleError('The sample record could not be loaded. Try again.');
    } finally {
      setLoadingSample(false);
    }
  };
  // guide-heroes-open (DEC-405): the home page's "Verify this record" link (/verify?load=sample) checks the same
  // sample record its job card was computed from, fetched from this server (nothing is uploaded).
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('load') === 'sample') void loadSample();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // B6: the sample split screen hands this tab its record through localStorage (same browser only; nothing is uploaded).
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('from') !== 'sample') return;
    const t = localStorage.getItem('gl-sample-record');
    if (!t) return;
    localStorage.removeItem('gl-sample-record');
    void useText(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const tamper = async () => {
    const t = tamperOnePrice(file);
    if (t) await check(file, t);
  };

  // B9 (Phase 8): a receipt's "Check it at /verify" link carries its fingerprint (?code=, 8 hex). It is only a
  // comparison: the check itself always recomputes from the file; the code is the external reference that also
  // shows whether the most recent entries are missing.
  const [expected] = useState<string | null>(() => {
    const c = new URLSearchParams(window.location.search).get('code');
    return c && /^[0-9a-f]{8}$/i.test(c) ? c.toLowerCase() : null;
  });
  // DEC-323: the customer's QR carries the confirm entry's full hash (#h=, 64 hex); a typed short code is #fp= (8 hex).
  const [fpRef] = useState<FingerprintRef | null>(() => parseFingerprintFragment(window.location.hash));
  const report = phase.kind === 'done' ? phase.report : null;
  const explored = phase.kind === 'done' ? phase.explored : null;
  const activeTamper = phase.kind === 'done' ? phase.tamper : null;
  return (
    <>
    <AppBar role="Verify a record" />
    <main className="page doc verify-page">
      <header className="masthead">
        <h1>
          <Icon name="shield" size={28} /> Check a Greenlight record
        </h1>
        <p className="muted">
          Choose the record file (.json) or paste its text. The check runs in this browser. Nothing is sent to any server.
        </p>
      </header>

      {expected && (
        <p className="status status-neutral verify-expected" data-expected-code={expected}>
          <Icon name="info" size={18} className="status-icon" />
          <span>
            Expected fingerprint from the receipt: <code>{expected}</code>. Choose or paste that record's file to compare.
          </span>
        </p>
      )}

      {fpRef && (
        <p className="status status-neutral verify-expected" data-fp-ref={fpRef.kind}>
          <Icon name="info" size={18} className="status-icon" />
          <span>
            {fpRef.kind === 'full' ? 'Fingerprint from the confirmation QR' : 'Short code from the confirmation'}: <code>{fpRef.value.slice(0, 8)}</code>
            {fpRef.kind === 'full' ? '… (full 64-character hash)' : ''}. Choose or paste the record file to compare.
          </span>
        </p>
      )}

      <section className="card no-print">
        <input ref={inputRef} type="file" accept="application/json,.json" className="visually-hidden" aria-label="Record file" onChange={(e) => void onFile(e.target.files?.[0])} />
        <button type="button" className="primary" onClick={() => inputRef.current?.click()}>
          <Icon name="download" />
          <span>Choose a record file</span>
        </button>
        <label className="field">
          <span>Or paste the record text</span>
          <textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} placeholder='{"format":"greenlight-receipt/1", …}' />
        </label>
        <button type="button" className="secondary" disabled={text.trim() === '' || phase.kind === 'checking'} onClick={() => void useText(text)}>
          Check pasted text
        </button>
        <button type="button" className="secondary" disabled={loadingSample} onClick={() => void loadSample()} data-action="load-sample">
          {loadingSample ? 'Loading…' : 'Load the sample record'}
        </button>
        {sampleError && <p className="status status-stale">{sampleError}</p>}
      </section>

      {phase.kind === 'checking' && (
        <p className="status status-muted" aria-busy="true">
          <span className="spinner" aria-hidden="true" /> Checking every entry…
        </p>
      )}

      {report && (
        <section className="card" aria-live="polite">
          {activeTamper && (
            <p className="banner banner-pending" data-tamper="on">
              <span className="banner-icon" aria-hidden="true">
                <Icon name="edit" />
              </span>
              <span>
                Tampering demo: entry {activeTamper.seq} ({activeTamper.key}) had its price changed from {formatRupees(activeTamper.from_paise)} to {formatRupees(activeTamper.to_paise)} in this browser tab. Your file is unchanged.
              </span>
            </p>
          )}
          {report.kind === 'unreadable' && (
            <p className="verdict verdict-bad" data-verdict="UNREADABLE">
              <span className="status status-stale">
                <Icon name="x" size={20} className="status-icon" />
                <span>{report.message}</span>
              </span>
            </p>
          )}
          {report.kind === 'invalid' && (
            <div className="verdict verdict-bad" data-verdict="INVALID" data-guide-target="verdict">
              <p className="verdict-word">
                <Icon name="x" size={34} />
                INVALID
              </p>
              <p>{report.plain}</p>
              <ComputedChip />
              <p className="hint">
                Problem at entry {report.seq}: {report.reason}
              </p>
            </div>
          )}
          {report.kind === 'valid' && (
            <>
              <div className="verdict verdict-ok" data-verdict="VALID" data-guide-target="verdict">
                <p className="verdict-word">
                  <Icon name="check" size={34} />
                  VALID
                </p>
                <p>
                  All {report.length} entries are linked and unchanged. Record code <code>{report.head.slice(0, 8)}</code>.
                </p>
                <ComputedChip />
              </div>
              {report.printed.ok ? (
                <p className="status status-valid" data-printed="match">
                  <Icon name="check" size={18} className="status-icon" />
                  The printed summary in the file matches the record.
                </p>
              ) : (
                <div className="status status-stale" data-printed="mismatch" role="alert">
                  <Icon name="alert" size={18} className="status-icon" />
                  <div>
                    <strong>Printed summary does not match the record.</strong>
                    <ul className="plain-list">
                      {report.printed.mismatches.map((m) => (
                        <li key={m}>{m}</li>
                      ))}
                    </ul>
                    <p className="hint">The summary below is recomputed from the entries, not taken from the printed part.</p>
                  </div>
                </div>
              )}
              {expected &&
                (report.head.slice(0, 8) === expected ? (
                  <p className="status status-valid" data-code-match="yes">
                    <Icon name="check" size={18} className="status-icon" />
                    <span>
                      The fingerprint matches the one on the receipt (<code>{expected}</code>).
                    </span>
                  </p>
                ) : (
                  <p className="status status-stale" data-code-match="no" role="alert">
                    <Icon name="alert" size={18} className="status-icon" />
                    <span>
                      The fingerprint is <code>{report.head.slice(0, 8)}</code>, not <code>{expected}</code> from the receipt. This file is a different record, or entries were added or removed after that receipt.
                    </span>
                  </p>
                ))}
              {report.note && <p className="hint">{report.note}</p>}
            </>
          )}
          {fpRef && explored && <FingerprintResult fpRef={fpRef} explored={explored} />}
          <div className="no-print verify-actions">
            {file !== null && !activeTamper && report.kind === 'valid' && (
              <div className="tamper-zone">
                <strong>Tampering demo</strong>
                <p className="hint">Changes one price in a copy of the file inside this tab, then checks again. Your file stays unchanged.</p>
                <button type="button" className="secondary" data-action="tamper" data-guide-target="tamper" onClick={() => void tamper()}>
                  <Icon name="edit" />
                  <span>Try tampering</span>
                </button>
              </div>
            )}
            {activeTamper && (
              <button type="button" className="secondary" data-action="untamper" onClick={() => void check(file)}>
                <Icon name="refresh" />
                <span>Undo tampering</span>
              </button>
            )}
          </div>
        </section>
      )}

      {explored && <ChainExplorer explored={explored} />}

      {report?.kind === 'valid' && report.receipt && (
        <section aria-label="Recomputed from the entries">
          <h2 className="section-title">Recomputed from the entries</h2>
          <ReceiptView receipt={report.receipt} primary="en" extraName={report.receipt.customer_language === 'en' ? null : report.receipt.customer_language} />
        </section>
      )}

      <section className="card limits" aria-labelledby="verify-limits">
        <h2 id="verify-limits">What this check can and cannot show</h2>
        <div className="limits-cols">
          <div>
            <h3>
              <Icon name="check" size={18} /> Checked
            </h3>
            <ul className="plain-list">
              <li>Every entry is linked to the one before it by its hash (SHA-256), from the first to the last.</li>
              <li>No entry was changed, removed from the middle, added or moved after it was recorded.</li>
              <li>The printed summary in the file matches the totals recomputed from the entries.</li>
              <li>With a fingerprint from the receipt, that the file ends at the same entry.</li>
            </ul>
          </div>
          <div>
            <h3>
              <Icon name="x" size={18} /> Not checked
            </h3>
            <ul className="plain-list">
              <li>Removing the most recent entries, unless you compare the fingerprint you were given at the time.</li>
              <li>Whether anything was paid. This is not a bill, an invoice, a contract or proof of payment.</li>
              <li>Whether the repair was needed or done well. Greenlight records what was explained and approved.</li>
              <li>Who held the phone. The record shows a confirm tap on the customer's link, not an identity check.</li>
            </ul>
          </div>
        </div>
      </section>
    </main>
    </>
  );
}

/** DEC-323: does the record hold the entry the customer's fingerprint names, intact up to it? */
function FingerprintResult({ fpRef, explored }: { fpRef: FingerprintRef; explored: NonNullable<Explored> }) {
  const m = matchFingerprint(explored.lines, fpRef, explored.failSeq);
  if (m.kind === 'no_match')
    return (
      <p className="status status-stale" data-fp-match="none" role="alert">
        <Icon name="x" size={18} className="status-icon" />
        <span>No event with this fingerprint in this record.</span>
      </p>
    );
  if (!m.valid_up_to)
    return (
      <p className="status status-stale" data-fp-match="broken" role="alert">
        <Icon name="alert" size={18} className="status-icon" />
        <span>Entry {m.seq} carries this fingerprint, but an entry at or before it fails the check, so it cannot be trusted.</span>
      </p>
    );
  return (
    <p className="status status-valid" data-fp-match={m.strength} data-fp-seq={m.seq}>
      <Icon name="check" size={18} className="status-icon" />
      <span>
        {m.strength === 'short' ? 'Short code match (weaker): ' : 'Fingerprint match: '}entry {m.seq} ({m.type}) has {m.strength === 'short' ? 'a hash starting with this code' : 'exactly this hash'}, and every entry up to it is linked and unchanged.
        {m.later > 0 ? ` ${m.later} ${m.later === 1 ? 'entry was' : 'entries were'} added after it; that does not change it.` : ''}
      </span>
    </p>
  );
}

const ACTOR_LABEL = { mechanic: 'Mechanic', customer: 'Customer', system: 'System' } as const;

/** DEC-324: metadata only (no transcript, reason, label or price text). */
function ChainExplorer({ explored }: { explored: NonNullable<Explored> }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="card chain-explorer" data-chain-explorer onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        <h2 className="section-title">How this record is chained</h2>
      </summary>
      <p className="hint">Each entry stores the hash of the entry before it. Change any entry and its own hash, and every link after it, stop matching.</p>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">Entry</th>
              <th scope="col">Event</th>
              <th scope="col">By</th>
              <th scope="col">Time</th>
              <th scope="col">Hash</th>
              <th scope="col">Previous</th>
              <th scope="col">Link</th>
            </tr>
          </thead>
          <tbody>
            {explored.rows.map((r) => (
              <tr key={r.seq} data-link={r.link}>
                <td>{r.seq}</td>
                <td>{r.type}</td>
                <td>{ACTOR_LABEL[r.actor]}</td>
                <td>{r.at.replace('T', ' ').replace(/\.\d+Z$/, 'Z')}</td>
                <td>
                  <code>{r.hash8}</code>
                </td>
                <td>
                  <code>{r.prev8}</code>
                </td>
                <td>
                  {r.link === 'ok' ? (
                    <span className="status-valid">
                      <Icon name="check" size={16} /> linked
                    </span>
                  ) : r.link === 'bad' ? (
                    <span className="status-stale">
                      <Icon name="x" size={16} /> fails
                    </span>
                  ) : (
                    <span className="muted">not checked</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {open && <SigningNote />}
    </details>
  );
}

/** DEC-321: whether this server signs record heads (the public key only; nothing about any record is sent). */
function SigningNote() {
  const [key, setKey] = useState<{ key_id: string } | null | 'off'>(null);
  useEffect(() => {
    let on = true;
    void fetch('/api/signing-key', { cache: 'no-store' })
      .then(async (r) => (r.ok ? ((await r.json()) as { key_id: string }) : 'off' as const))
      .then((k) => on && setKey(k))
      .catch(() => undefined);
    return () => {
      on = false;
    };
  }, []);
  if (key === null) return null;
  return (
    <p className="hint" data-signing={key === 'off' ? 'disabled' : 'enabled'}>
      {key === 'off'
        ? 'This server does not sign records.'
        : `This server signs each record's latest entry with its Ed25519 key ${key.key_id}. A valid signature shows only that this server signed that entry; the time in it is this server's own clock.`}
    </p>
  );
}
