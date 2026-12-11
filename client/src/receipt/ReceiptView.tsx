// The Decision Receipt screen (B4), shared by the customer phone, the garage and /verify. Every figure comes from the
// receipt, which the server (or /verify) recomputed from the ledger; this component only lays it out. Plain words in
// the main body; the hash details sit in a collapsed "Technical details" section under a plain sentence.
import { useState } from 'react';
import { Icon } from '../ui/Icon.tsx';
import { ComputedChip } from '../ui/Provenance.tsx';
import { Wordmark } from '../ui/Wordmark.tsx';
import { requestDemoVerify } from '../lib/demo-bridge.ts';
import type { CustomerLang as Lang } from '../../../src/render/telugu.ts';
import { formatRupees } from '../../../src/render/numbers.ts';
import { disclaimerIn, historyText, istTime, nameIn, privacyIn, RECEIPT_TEXT, receiptWording, shareMessage, whatsappUrl, type Receipt, type ReceiptLine } from '../../../src/render/receipt.ts';

type Key = { [K in keyof (typeof RECEIPT_TEXT)['en']]: (typeof RECEIPT_TEXT)['en'][K] extends string ? K : never }[keyof (typeof RECEIPT_TEXT)['en']];

/** Primary text, with the twin language underneath when asked for (the B2 ui_locale pattern). */
function T({ k, primary, twin }: { k: Key; primary: Lang; twin: Lang | null }) {
  return (
    <>
      <span lang={primary}>{RECEIPT_TEXT[primary][k]}</span>
      {twin && twin !== primary && (
        <span className="twin" lang={twin}>
          {RECEIPT_TEXT[twin][k]}
        </span>
      )}
    </>
  );
}

function Name({ line, primary, twin, extra }: { line: Pick<ReceiptLine, 'names'>; primary: Lang; twin: Lang | null; extra: Lang | null }) {
  return (
    <span className="item-label">
      <span lang={primary}>{nameIn(line.names, primary)}</span>
      {extra && extra !== primary && (
        <span lang={extra} className="muted">
          {' '}
          · {nameIn(line.names, extra)}
        </span>
      )}
      {twin && twin !== primary && nameIn(line.names, twin) !== nameIn(line.names, primary) && (
        <span className="twin" lang={twin}>
          {nameIn(line.names, twin)}
        </span>
      )}
    </span>
  );
}

/** B9: a chip's English (twin) beside its Hindi in the bilingual display, on the same line. */
function Tw({ twin, primary, text }: { twin: Lang | null; primary: Lang; text: string }) {
  if (!twin || twin === primary) return null;
  return (
    <span className="twin-inline" lang={twin}>
      {' · '}
      {text}
    </span>
  );
}

function Line({ l, primary, twin, extra, caseId }: { l: ReceiptLine; primary: Lang; twin: Lang | null; extra: Lang | null; caseId: string }) {
  // DEC-382: per-domain wording (the RO urgency line says "Technician").
  const w = receiptWording(primary, caseId);
  const tw = receiptWording(twin ?? primary, caseId);
  return (
    <li className="item-row receipt-line">
      <div>
        <Name line={l} primary={primary} twin={twin} extra={extra} />
        <div className="chips">
          <span className="chip">
            {l.price_source === 'rate_card' ? w.rate_card : w.mechanic_typed}
            <Tw twin={twin} primary={primary} text={l.price_source === 'rate_card' ? tw.rate_card : tw.mechanic_typed} /> · v{l.version}
            {l.qty > 1 ? ` · ${l.qty} × ${formatRupees(l.unit_price_paise)}` : ''}
          </span>
          {l.urgency && (
            <span className={`chip${l.urgency === 'urgent' ? ' chip-urgent' : ''}`}>
              {l.urgency === 'urgent' && <Icon name="flag" size={16} />}
              {l.urgency === 'urgent' ? w.urgent : w.can_wait}
              <Tw twin={twin} primary={primary} text={l.urgency === 'urgent' ? tw.urgent : tw.can_wait} />
            </span>
          )}
          {l.confirmed_at && (
            <span className="chip chip-confirmed">
              <Icon name="check" size={16} />
              {w.confirmed_at(istTime(l.confirmed_at))}
              <Tw twin={twin} primary={primary} text={tw.confirmed_at(istTime(l.confirmed_at))} />
            </span>
          )}
        </div>
      </div>
      <strong className="receipt-amount">{formatRupees(l.line_total_paise)}</strong>
    </li>
  );
}

export interface ReceiptActions {
  /** URL of the .json export (cookie-authenticated GET), or null to hide Download. */
  readonly downloadUrl: string | null;
  readonly onBack?: () => void;
}

type Busy = 'idle' | 'copying' | 'copied' | 'downloading' | 'download-confirm' | 'error';

export function ReceiptView({ receipt: r, primary, twin = null, extraName = null, actions = null }: { receipt: Receipt; primary: Lang; twin?: Lang | null; extraName?: Lang | null; actions?: ReceiptActions | null }) {
  // DEC-236: the case's domain decides the subject noun ("ro-" = water purifier).
  const w = receiptWording(primary, r.case_id);
  const [busy, setBusy] = useState<Busy>('idle');
  const name = r.customer_name ?? w.someone;
  const voided = r.history.filter((h) => h.status === 'voided');
  // B9 (Phase 8): sealed = something is confirmed and nothing waits to be confirmed again. The fingerprint is the
  // record code (first 8 hex of the head hash); /verify?code= compares it with the file it is given.
  const sealed = r.authorised.length > 0 && r.pending.length === 0;
  const code = r.verification.record_code;
  const verifyHref = `/verify?code=${encodeURIComponent(code)}`;
  const [fpCopied, setFpCopied] = useState(false);
  const copyFp = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setFpCopied(true);
    } catch {
      setBusy('error');
    }
  };

  const copy = async () => {
    setBusy('copying');
    try {
      await navigator.clipboard.writeText(shareMessage(r));
      setBusy('copied');
    } catch {
      setBusy('error');
    }
  };
  const download = async (url: string) => {
    setBusy('downloading');
    try {
      const res = await fetch(url, { credentials: 'same-origin', cache: 'no-store' });
      if (!res.ok) throw new Error(String(res.status));
      const blob = await res.blob();
      const href = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = href;
      a.download = `greenlight-record-${r.case_short_id.replace(/[^A-Za-z0-9_-]/g, '')}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(href), 10_000);
      setBusy('idle');
    } catch {
      setBusy('error');
    }
  };

  return (
    <article className="receipt" aria-label={w.title}>
      <header className="receipt-head">
        <Wordmark size={18} />
        <h2>
          <Icon name="receipt" size={26} />
          <span>
            <T k="title" primary={primary} twin={twin} />
          </span>
        </h2>
        <p className="muted">
          {w.case_label} {r.case_short_id}
          {r.vehicle_label ? ` · ${w.vehicle} ${r.vehicle_label}` : ''}
          {r.garage_name ? ` · ${r.garage_name}` : ''}
        </p>
        <p className="muted">{w.made(r.generated_at_ist)}</p>
        <span className="chips no-print">
          <ComputedChip />
        </span>
      </header>

      {sealed && (
        <section className="receipt-sealed" data-receipt="sealed" aria-label={w.sealed}>
          <p className="receipt-sealed-title">
            <Icon name="shield" size={22} />
            <span>
              <T k="sealed" primary={primary} twin={twin} />
            </span>
          </p>
          <p className="receipt-sealed-by">
            <Icon name="check" size={18} />
            <span>
              <T k="approved_by" primary={primary} twin={twin} />
            </span>
          </p>
          <div className="receipt-fp">
            <span className="receipt-fp-label">
              <T k="fingerprint" primary={primary} twin={twin} />
            </span>
            <code className="receipt-fp-code" data-fingerprint={code}>
              {code}
            </code>
            <span className="receipt-fp-actions no-print">
              <button type="button" className="secondary compact" data-action="copy-fingerprint" onClick={() => void copyFp()}>
                <Icon name="copy" size={18} />
                <span>{fpCopied ? <T k="fp_copied" primary={primary} twin={twin} /> : <T k="copy_fp" primary={primary} twin={twin} />}</span>
              </button>
              <a className="button secondary compact" href={verifyHref} data-action="verify-fingerprint" onClick={(e) => requestDemoVerify(code) && e.preventDefault()}>
                <Icon name="shield" size={18} />
                <span>
                  <T k="check_fp" primary={primary} twin={twin} />
                </span>
              </a>
            </span>
          </div>
          <p className="receipt-sealed-note">
            <T k="short_note" primary={primary} twin={twin} />
          </p>
        </section>
      )}

      {r.pending.length > 0 && (
        <section className="banner banner-stale" role="status">
          <span className="banner-icon" aria-hidden="true">
            <Icon name="alert" />
          </span>
          <div className="banner-body">
            <strong lang={primary}>{w.updated_record(name)}</strong>
            {twin && twin !== primary && (
              <p className="twin" lang={twin}>
                {RECEIPT_TEXT[twin].updated_record(r.customer_name ?? RECEIPT_TEXT[twin].someone)}
              </p>
            )}
            <ul className="plain-list">
              {voided.map((h) => (
                <li key={`${h.item_id}-${h.version}`} className="voided" lang={primary}>
                  <Icon name="x" size={16} /> {historyText(h, primary)}
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      <section className="card">
        <h3>
          <T k="confirmed_heading" primary={primary} twin={twin} />
        </h3>
        <ul className="item-list">
          {r.authorised.map((l) => (
            <Line key={l.item_id} l={l} primary={primary} twin={twin} extra={extraName} caseId={r.case_id} />
          ))}
        </ul>
        <p className="receipt-total">
          <T k="total" primary={primary} twin={twin} /> <strong>{formatRupees(r.total_paise)}</strong>
        </p>
        {r.budget && (
          <p className={`status ${r.budget.fits ? 'status-neutral' : 'status-pending'}`}>
            <Icon name={r.budget.fits ? 'info' : 'alert'} size={18} className="status-icon" />
            <span>
              <span lang={primary}>{(r.budget.fits ? w.budget_fits : w.budget_over)(formatRupees(r.budget.budget_paise))}</span>
              {twin && twin !== primary && (
                <span className="twin" lang={twin}>
                  {(r.budget.fits ? RECEIPT_TEXT[twin].budget_fits : RECEIPT_TEXT[twin].budget_over)(formatRupees(r.budget.budget_paise))}
                </span>
              )}
            </span>
          </p>
        )}
      </section>

      {r.pending.length > 0 && (
        <section className="card card-pending">
          <h3>
            <T k="pending" primary={primary} twin={twin} />
          </h3>
          <ul className="item-list">
            {r.pending.map((l) => (
              <Line key={l.item_id} l={l} primary={primary} twin={twin} extra={extraName} caseId={r.case_id} />
            ))}
          </ul>
        </section>
      )}

      {(r.later.length > 0 || r.declined.length > 0) && (
        <section className="card">
          {r.later.length > 0 && (
            <>
              <h3>
                <T k="later" primary={primary} twin={twin} />
              </h3>
              <ul className="item-list compact">
                {r.later.map((l) => (
                  <li key={l.item_id} className="item-row muted">
                    <Name line={l} primary={primary} twin={twin} extra={extraName} />
                  </li>
                ))}
              </ul>
            </>
          )}
          {r.declined.length > 0 && (
            <>
              <h3>
                <T k="declined" primary={primary} twin={twin} />
              </h3>
              <ul className="item-list compact">
                {r.declined.map((l) => (
                  <li key={l.item_id} className="item-row muted">
                    <Name line={l} primary={primary} twin={twin} extra={extraName} />
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      <section className="card">
        <h3>
          <T k="history" primary={primary} twin={twin} />
        </h3>
        <ol className="history">
          {r.history.map((h) => (
            <li key={`${h.item_id}-${h.version}-${h.confirm_event_id}`} className={h.status === 'voided' ? 'voided' : 'current'}>
              <span className="history-icon" aria-hidden="true">
                <Icon name={h.status === 'voided' ? 'x' : 'check'} size={14} />
              </span>
              <span>
                <span lang={primary}>{historyText(h, primary)}</span>
                {twin && twin !== primary && (
                  <span className="twin" lang={twin}>
                    {historyText(h, twin)}
                  </span>
                )}
              </span>
            </li>
          ))}
        </ol>
      </section>

      {actions && (
        <section className="receipt-actions no-print" aria-label="Receipt actions">
          <a className="button primary" href={whatsappUrl(r)} target="_blank" rel="noopener noreferrer">
            <Icon name="share" />
            <span>
              <T k="a_share" primary={primary} twin={twin} />
            </span>
          </a>
          <button type="button" className="secondary" onClick={() => window.print()}>
            <Icon name="print" />
            <span>
              <T k="a_print" primary={primary} twin={twin} />
            </span>
          </button>
          <button type="button" className="secondary" disabled={busy === 'copying'} onClick={() => void copy()}>
            {busy === 'copied' ? <T k="a_copied" primary={primary} twin={twin} /> : busy === 'copying' ? w.a_working : <T k="a_copy" primary={primary} twin={twin} />}
          </button>
          {actions.downloadUrl && (
            <>
              {busy === 'download-confirm' || busy === 'downloading' ? (
                <div className="notice" role="note">
                  <p lang={primary}>{privacyIn(primary)}</p>
                  {twin && twin !== primary && (
                    <p className="twin" lang={twin}>
                      {privacyIn(twin)}
                    </p>
                  )}
                  <button type="button" className="secondary" disabled={busy === 'downloading'} data-action="download-now" onClick={() => void download(actions.downloadUrl!)}>
                    {busy === 'downloading' ? w.a_working : <T k="a_download" primary={primary} twin={twin} />}
                  </button>
                </div>
              ) : (
                <button type="button" className="secondary" data-action="download" onClick={() => setBusy('download-confirm')}>
                  <T k="a_download" primary={primary} twin={twin} />
                </button>
              )}
            </>
          )}
          <a className="button secondary" href="/verify" data-action="verify-record" onClick={(e) => requestDemoVerify() && e.preventDefault()}>
            <Icon name="shield" />
            <span>
              <T k="a_verify" primary={primary} twin={twin} />
            </span>
          </a>
          {busy === 'error' && (
            <p className="status status-stale" role="alert">
              <span className="status-icon" aria-hidden="true">
                !
              </span>
              <T k="a_error" primary={primary} twin={twin} />
            </p>
          )}
          {actions.onBack && (
            <button type="button" className="secondary" onClick={actions.onBack}>
              <T k="a_back" primary={primary} twin={twin} />
            </button>
          )}
        </section>
      )}

      <section className="receipt-verify">
        <p>
          <Icon name="shield" size={18} />
          <span>
            <T k="check_sentence" primary={primary} twin={twin} />
          </span>
        </p>
        <details className="no-print">
          <summary>
            <T k="technical" primary={primary} twin={twin} />
          </summary>
          <TechDetails r={r} primary={primary} twin={twin} />
        </details>
        <div className="print-only">
          <TechDetails r={r} primary={primary} twin={twin} />
        </div>
      </section>

      <footer className="receipt-footer">
        <p lang={primary}>{disclaimerIn(primary)}</p>
        {twin && twin !== primary && (
          <p className="twin" lang={twin}>
            {disclaimerIn(twin)}
          </p>
        )}
        {w.draft_note && <p className="hint">{w.draft_note}</p>}
      </footer>
    </article>
  );
}

function TechDetails({ r, primary, twin }: { r: Receipt; primary: Lang; twin: Lang | null }) {
  const v = r.verification;
  const L = ({ k }: { k: 't_code' | 't_entries' | 't_head' | 't_genesis' | 't_method' }) => (
    <dt>
      <T k={k} primary={primary} twin={twin} />
    </dt>
  );
  return (
    <dl className="tech">
      <L k="t_code" />
      <dd>
        <code>{v.record_code}</code>
      </dd>
      <L k="t_entries" />
      <dd>{v.ledger_length}</dd>
      <L k="t_head" />
      <dd>
        <code className="hash">{v.head_hash}</code>
      </dd>
      <L k="t_genesis" />
      <dd>
        <code className="hash">{v.genesis_hash}</code>
      </dd>
      <L k="t_method" />
      <dd>
        <code>{v.algorithm}</code>
      </dd>
    </dl>
  );
}
