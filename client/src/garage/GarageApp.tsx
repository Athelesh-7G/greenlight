// Selvam's workspace (FR-M1, M5, M7, M8, M11, M15). English UI with Tamil item names beside English.
// No optimistic updates for anything approval-related: the screen shows only what the server view says.
import QRCode from 'qrcode';
import { useEffect, useMemo, useState } from 'react';
import type { CaseListEntry, MechanicItemView, MechanicView, RateCardEntry } from '../../../server/view-types.ts';
import { api, command, navigate } from '../lib/api.ts';
import { useLiveView } from '../lib/live.ts';

type Status = { login_required: boolean; logged_in: boolean; configured: boolean };

const STATE_LABEL: Record<MechanicItemView['state'], { text: string; icon: string; tone: string }> = {
  PROPOSED: { text: 'Draft', icon: '✎', tone: 'muted' },
  SENT: { text: 'Sent', icon: '→', tone: 'pending' },
  APPROVED: { text: 'Approved', icon: '✓', tone: 'ok' },
  DEFERRED: { text: 'Deferred (later)', icon: '…', tone: 'muted' },
  DECLINED: { text: 'Declined', icon: '✗', tone: 'muted' },
  REAUTH_REQUIRED: { text: 'Needs re-confirmation', icon: '!', tone: 'stale' },
  REMOVED: { text: 'Removed', icon: '✗', tone: 'muted' },
};

function ErrorLine({ text }: { text: string | null }) {
  return text ? (
    <p className="status status-stale" role="alert">
      <span className="status-icon" aria-hidden="true">
        !
      </span>
      <span>{text}</span>
    </p>
  ) : null;
}

function Login({ onDone }: { onDone: () => void }) {
  const [passcode, setPasscode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <main className="page">
      <h1>Greenlight garage</h1>
      <form
        className="card"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          const r = await api('POST', '/api/garage/login', { passcode });
          setBusy(false);
          if (r.ok) onDone();
          else setError(r.code === 'RATE_LIMITED' ? 'Too many attempts. Wait a minute.' : r.code === 'BAD_PASSCODE' ? 'That passcode is not right.' : r.message);
        }}
      >
        <label className="field">
          <span>Garage passcode</span>
          <input type="password" autoComplete="current-password" value={passcode} onChange={(e) => setPasscode(e.target.value)} />
        </label>
        <button type="submit" className="primary" disabled={busy || passcode.length === 0}>
          {busy ? 'Checking…' : 'Open the garage'}
        </button>
        <ErrorLine text={error} />
      </form>
    </main>
  );
}

function CaseList() {
  const [cases, setCases] = useState<CaseListEntry[] | null>(null);
  const [vehicle, setVehicle] = useState('Demo bike');
  const [lang, setLang] = useState<'hi' | 'en'>('hi');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void api<{ cases: CaseListEntry[] }>('GET', '/api/cases').then((r) => (r.ok ? setCases(r.data.cases) : setError(r.message)));
  }, []);
  return (
    <main className="page">
      <header className="masthead">
        <p className="crumb">
          <a href="/">Greenlight</a> › Garage
        </p>
        <h1>Cases</h1>
      </header>
      <form
        className="card"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          const r = await command<{ case_id: string }>('POST', '/api/cases', { vehicle_label: vehicle.trim(), customer_language: lang });
          setBusy(false);
          if (r.ok) navigate(`/garage/case/${r.data.case_id}`);
          else setError(r.message);
        }}
      >
        <h2>New case</h2>
        <label className="field">
          <span>Vehicle</span>
          <input value={vehicle} onChange={(e) => setVehicle(e.target.value)} maxLength={80} />
        </label>
        <div className="field">
          <span>Customer language</span>
          <div className="segmented" role="group">
            <button type="button" aria-pressed={lang === 'hi'} onClick={() => setLang('hi')} lang="hi">
              हिन्दी
            </button>
            <button type="button" aria-pressed={lang === 'en'} onClick={() => setLang('en')}>
              English
            </button>
          </div>
        </div>
        <button type="submit" className="primary" disabled={busy || vehicle.trim() === ''}>
          {busy ? 'Creating…' : 'New case'}
        </button>
        <ErrorLine text={error} />
      </form>
      <section className="card">
        <h2>Recent cases</h2>
        {cases === null ? (
          <p className="hint">Loading…</p>
        ) : cases.length === 0 ? (
          <p className="hint">No cases yet.</p>
        ) : (
          <ul className="plain-list">
            {cases.map((c) => (
              <li key={c.case_id}>
                <button type="button" className="row-button" onClick={() => navigate(`/garage/case/${c.case_id}`)}>
                  <span>{c.vehicle_label ?? c.case_id}</span>
                  <span className="muted">
                    {c.items} item{c.items === 1 ? '' : 's'} · {c.opened_at ? new Date(c.opened_at).toLocaleString() : ''}
                    {c.integrity === 'BROKEN' ? ' · read-only' : ''}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}

function AddFinding({ caseId, card, onError }: { caseId: string; card: RateCardEntry[]; onError: (s: string | null) => void }) {
  const [query, setQuery] = useState('');
  const [key, setKey] = useState<string | null>(null);
  const [qty, setQty] = useState(1);
  const [urgency, setUrgency] = useState<'urgent' | 'can_wait' | 'unspecified'>('unspecified');
  const [busy, setBusy] = useState(false);
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    return card.filter((c) => !q || c.label_en.toLowerCase().includes(q) || c.label_ta.includes(query.trim()) || c.aliases.some((a) => a.toLowerCase().includes(q)));
  }, [query, card]);
  const chosen = card.find((c) => c.key === key);
  return (
    <section className="card">
      <h2>Add finding</h2>
      <input className="search" placeholder="Search: brake, chain, பிரேக்…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search the rate card" />
      <ul className="picker">
        {matches.map((c) => (
          <li key={c.key}>
            <button type="button" className={`pick${key === c.key ? ' on' : ''}`} aria-pressed={key === c.key} onClick={() => setKey(c.key)}>
              <span>
                {c.label_en} <span lang="ta" className="muted">{c.label_ta}</span>
              </span>
              <span>{c.price_display}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="field">
        <span>Quantity</span>
        <div className="stepper">
          <button type="button" aria-label="Less" onClick={() => setQty((q) => Math.max(1, q - 1))}>
            −
          </button>
          <output>{qty}</output>
          <button type="button" aria-label="More" onClick={() => setQty((q) => Math.min(99, q + 1))}>
            +
          </button>
        </div>
      </div>
      <div className="field">
        <span>Urgency (you decide)</span>
        <div className="segmented" role="group">
          {(
            [
              ['urgent', 'Urgent'],
              ['can_wait', 'Can wait'],
              ['unspecified', 'Not stated'],
            ] as const
          ).map(([v, label]) => (
            <button key={v} type="button" aria-pressed={urgency === v} onClick={() => setUrgency(v)}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <button
        type="button"
        className="primary"
        disabled={!chosen || busy}
        onClick={async () => {
          if (!chosen) return;
          setBusy(true);
          const r = await command('POST', `/api/cases/${caseId}/items`, { key: chosen.key, qty, urgency });
          setBusy(false);
          onError(r.ok ? null : r.message);
          if (r.ok) {
            setKey(null);
            setQty(1);
            setUrgency('unspecified');
            setQuery('');
          }
        }}
      >
        {busy ? 'Adding…' : chosen ? `Add ${chosen.label_en}` : 'Choose an item'}
      </button>
    </section>
  );
}

function ItemCard({ caseId, item, inSelection, onError }: { caseId: string; item: MechanicItemView; inSelection: boolean; onError: (s: string | null) => void }) {
  const [editing, setEditing] = useState(false);
  const [price, setPrice] = useState(String(item.unit_price_paise / 100));
  const [qty, setQty] = useState(item.qty);
  const [busy, setBusy] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const s = STATE_LABEL[item.state];
  const sensitive = item.state === 'APPROVED' || inSelection;
  const save = async () => {
    const rupees = Number(price);
    if (!Number.isFinite(rupees) || rupees < 0) return onError('Enter a price in rupees.');
    const paise = Math.round(rupees * 100);
    const body: Record<string, unknown> = { expected_version: item.version };
    if (paise !== item.unit_price_paise) body['unit_price_paise'] = paise;
    if (qty !== item.qty) body['qty'] = qty;
    if (Object.keys(body).length === 1) return setEditing(false);
    setBusy(true);
    const r = await command('PATCH', `/api/cases/${caseId}/items/${item.item_id}`, body);
    setBusy(false);
    onError(r.ok ? null : r.message);
    if (r.ok) setEditing(false);
  };
  return (
    <li className="item-card">
      <div className="item-head">
        <div>
          <strong>{item.label_en}</strong> <span lang="ta" className="muted">{item.label_ta}</span>
          <div className="chips">
            <span className="chip">{item.price_source === 'rate_card' ? 'From rate card' : 'Your price'}</span>
            {item.urgency === 'urgent' && <span className="chip chip-urgent">⚑ You marked urgent</span>}
            {item.urgency === 'can_wait' && <span className="chip">You said: can wait</span>}
            <span className={`badge badge-${s.tone}`}>
              <span aria-hidden="true">{s.icon} </span>
              {s.text}
            </span>
            {item.version > 1 && <span className="chip">v{item.version}</span>}
          </div>
        </div>
        <div className="item-price">
          <strong>{item.price_display}</strong>
          {item.qty > 1 && <span className="muted">×{item.qty}</span>}
        </div>
      </div>
      {editing ? (
        <div className="edit">
          {sensitive && (
            <p className="status status-pending" role="alert">
              <span className="status-icon" aria-hidden="true">
                !
              </span>
              <span>Changing a confirmed item asks Deepak to confirm again.{inSelection ? ' His current review becomes out of date.' : ''}</span>
            </p>
          )}
          <label className="field">
            <span>Unit price (₹)</span>
            <input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value.replace(/[^0-9.]/g, ''))} />
          </label>
          <div className="field">
            <span>Quantity</span>
            <div className="stepper">
              <button type="button" aria-label="Less" onClick={() => setQty((q) => Math.max(1, q - 1))}>
                −
              </button>
              <output>{qty}</output>
              <button type="button" aria-label="More" onClick={() => setQty((q) => Math.min(99, q + 1))}>
                +
              </button>
            </div>
          </div>
          <div className="actions">
            <button type="button" className="primary" disabled={busy} onClick={() => void save()}>
              {busy ? 'Saving…' : 'Apply change'}
            </button>
            <button type="button" className="secondary" onClick={() => setEditing(false)}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="actions">
          <button type="button" className="secondary" onClick={() => setEditing(true)}>
            Edit
          </button>
          {confirmRemove ? (
            <button
              type="button"
              className="danger"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                const r = await command('DELETE', `/api/cases/${caseId}/items/${item.item_id}`);
                setBusy(false);
                onError(r.ok ? null : r.message);
              }}
            >
              {sensitive ? 'Remove (voids his confirmation)' : 'Yes, remove'}
            </button>
          ) : (
            <button type="button" className="secondary" onClick={() => setConfirmRemove(true)}>
              Remove
            </button>
          )}
        </div>
      )}
    </li>
  );
}

function LinkCard({ view, onError }: { view: MechanicView; onError: (s: string | null) => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!url) return setQr(null);
    void QRCode.toDataURL(url, { margin: 1, width: 240 }).then(setQr);
  }, [url]);
  const create = async () => {
    setBusy(true);
    const r = await command<{ link_url: string | null }>('POST', `/api/cases/${view.case_id}/link`);
    setBusy(false);
    onError(r.ok ? null : r.message);
    if (r.ok) setUrl(r.data.link_url);
  };
  const revoke = async () => {
    setBusy(true);
    const r = await command('DELETE', `/api/cases/${view.case_id}/link`);
    setBusy(false);
    onError(r.ok ? null : r.message);
    if (r.ok) setUrl(null);
  };
  const active = view.link.status === 'active';
  return (
    <section className="card">
      <h2>Customer link</h2>
      <p className={`status status-${active ? 'ok' : 'muted'}`}>
        <span className="status-icon" aria-hidden="true">
          {active ? '✓' : '–'}
        </span>
        <span>{active ? 'Active' : view.link.status === 'revoked' ? 'Revoked' : 'Not created yet'}</span>
      </p>
      {url && (
        <div className="link-once">
          <p className="hint">Shown once. Let Deepak scan the code or send him the link.</p>
          {qr && <img src={qr} alt="QR code for the customer link" width={240} height={240} />}
          <input readOnly value={url} aria-label="Customer link" onFocus={(e) => e.currentTarget.select()} />
          <div className="actions">
            <button
              type="button"
              className="secondary"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(url);
                  setCopied(true);
                } catch {
                  setCopied(false);
                }
              }}
            >
              {copied ? 'Copied ✓' : 'Copy link'}
            </button>
            <a className="button secondary" href={`https://wa.me/?text=${encodeURIComponent(`Your repair details from the garage: ${url}`)}`} target="_blank" rel="noreferrer noopener">
              Share on WhatsApp
            </a>
          </div>
        </div>
      )}
      {active && !url && <p className="hint">The link was shown when it was created. Create a new one if Deepak needs it again.</p>}
      <div className="actions">
        <button type="button" className="primary" disabled={busy} onClick={() => void create()}>
          {active ? 'New link (old one stops working)' : 'Create customer link'}
        </button>
        {active && (
          <button type="button" className="secondary" disabled={busy} onClick={() => void revoke()}>
            Revoke link
          </button>
        )}
      </div>
    </section>
  );
}

function CaseScreen({ caseId }: { caseId: string }) {
  const { view, connection } = useLiveView<MechanicView>(`/api/cases/${caseId}`, `/api/cases/${caseId}/stream`);
  const [card, setCard] = useState<RateCardEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [deleting, setDeleting] = useState(false);
  useEffect(() => {
    void api<{ items: RateCardEntry[] }>('GET', '/api/rate-card').then((r) => r.ok && setCard(r.data.items));
  }, []);
  if (connection === 'gone') {
    return (
      <main className="page">
        <p className="hint">This case no longer exists.</p>
        <button type="button" className="secondary" onClick={() => navigate('/garage')}>
          Back to cases
        </button>
      </main>
    );
  }
  if (!view) return <main className="page" aria-busy="true" />;
  const drafts = view.items.filter((i) => i.state === 'PROPOSED');
  const activeSel = view.selection?.status === 'ACTIVE' ? view.selection : null;
  const inSel = (id: string) => !!activeSel && (activeSel.items.some((i) => i.item_id === id) || activeSel.deferred.some((d) => d.item_id === id));
  const readOnly = view.integrity === 'BROKEN';
  return (
    <main className="page wide">
      <header className="masthead">
        <p className="crumb">
          <a
            href="/garage"
            onClick={(e) => {
              e.preventDefault();
              navigate('/garage');
            }}
          >
            Cases
          </a>{' '}
          › {view.case_id.slice(0, 7)}
        </p>
        <h1>{view.vehicle_label ?? 'Case'}</h1>
        <p className="muted">
          Customer language: {view.customer_language === 'hi' ? 'हिन्दी (Hindi)' : 'English'} · link {view.link.status}
          {connection !== 'live' && ' · reconnecting…'}
        </p>
      </header>

      {readOnly && <ErrorLine text={`This case cannot be changed; its record failed verification (${view.integrity_reason ?? ''}).`} />}
      {view.confirmed && (
        <section className="banner banner-ok" role="status">
          <span className="banner-icon" aria-hidden="true">
            ✓
          </span>
          <div>
            <strong>Deepak confirmed {view.summary.total_display}</strong>
            <p>{view.confirmed.en}</p>
            <p lang="ta">{view.confirmed.ta}</p>
          </div>
        </section>
      )}
      <section className="card">
        <h2>What Deepak sees</h2>
        {view.customer_sees.text && (
          <p lang={view.customer_language} className="template">
            {view.customer_sees.text}
          </p>
        )}
        <p className="twin">{view.customer_sees.en}</p>
      </section>
      <ErrorLine text={error} />

      {!readOnly && <AddFinding caseId={caseId} card={card} onError={setError} />}

      <section className="card">
        <h2>Items</h2>
        {view.items.length === 0 ? (
          <p className="hint">No findings yet.</p>
        ) : (
          <ul className="plain-list">
            {view.items.map((i) => (
              <ItemCard key={`${i.item_id}-${i.version}`} caseId={caseId} item={i} inSelection={inSel(i.item_id)} onError={setError} />
            ))}
          </ul>
        )}
        <button
          type="button"
          className="primary"
          disabled={drafts.length === 0 || sending || readOnly}
          onClick={async () => {
            setSending(true);
            const r = await command('POST', `/api/cases/${caseId}/send`, { item_ids: drafts.map((d) => d.item_id) });
            setSending(false);
            setError(r.ok ? null : r.message);
          }}
        >
          {sending ? 'Sending…' : drafts.length > 0 ? `Send ${drafts.length} to customer` : 'Send to customer'}
        </button>
      </section>

      {!readOnly && <LinkCard view={view} onError={setError} />}

      <section className="card">
        <h2>Authorised work</h2>
        {view.summary.lines.length === 0 ? (
          <p className="hint">Nothing confirmed yet.</p>
        ) : (
          <ul className="plain-list">
            {view.summary.lines.map((l) => (
              <li key={l.item_id} className="line">
                <span>
                  <span aria-hidden="true">✓ </span>
                  {l.label_en}
                  {l.qty > 1 ? ` ×${l.qty}` : ''}
                </span>
                <strong>{l.price_display}</strong>
              </li>
            ))}
          </ul>
        )}
        <p className="line total">
          <span>Total authorised</span>
          <strong>{view.summary.total_display}</strong>
        </p>
        {view.summary.pending_reauth.length > 0 && (
          <>
            <h3>Waiting for re-confirmation</h3>
            <ul className="plain-list">
              {view.summary.pending_reauth.map((l) => (
                <li key={l.item_id} className="line stale">
                  <span>! {l.label_en}</span>
                  <span>{l.price_display}</span>
                </li>
              ))}
            </ul>
          </>
        )}
        {view.summary.later.length > 0 && (
          <>
            <h3>Later</h3>
            <ul className="plain-list">
              {view.summary.later.map((l) => (
                <li key={l.item_id} className="line muted">
                  <span>{l.label_en}</span>
                  <span>{l.price_display}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <section className="card">
        <h2>Activity</h2>
        <ol className="feed" reversed>
          {[...view.feed].reverse().map((f) => (
            <li key={f.seq}>
              <span className={`chip chip-${f.actor}`}>{f.chip}</span> {f.text} <time className="muted">{new Date(f.at).toLocaleTimeString()}</time>
            </li>
          ))}
        </ol>
      </section>

      <p className="spend muted">
        Speech spend (estimates): today ₹{(view.spend.today_paise / 100).toFixed(2)} of ₹{(view.spend.daily_cap_paise / 100).toFixed(0)} · total ₹{(view.spend.total_paise / 100).toFixed(2)} of ₹{(view.spend.total_cap_paise / 100).toFixed(0)}
        {view.spend.paused ? ' · Live speech paused' : ''}
      </p>

      <section className="card">
        <h2>Delete case</h2>
        <p className="hint">This removes the case, its record and its customer link.</p>
        <button
          type="button"
          className="danger"
          onClick={async () => {
            if (!deleting) return setDeleting(true);
            const r = await command('DELETE', `/api/cases/${caseId}`);
            if (r.ok) navigate('/garage');
            else setError(r.message);
          }}
        >
          {deleting ? 'Tap again to delete for good' : 'Delete case'}
        </button>
      </section>
    </main>
  );
}

export function GarageApp({ path }: { path: string }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = () => void api<Status>('GET', '/api/garage/status').then((r) => (r.ok ? setStatus(r.data) : setError(r.message)));
  useEffect(load, []);
  if (error) return <main className="page"><ErrorLine text={error} /></main>;
  if (!status) return <main className="page" aria-busy="true" />;
  if (!status.configured) {
    return (
      <main className="page">
        <ErrorLine text="The garage is locked: a speech key is set but GARAGE_PASSCODE is not. Set a passcode in .env and restart." />
      </main>
    );
  }
  if (status.login_required && !status.logged_in) return <Login onDone={load} />;
  const m = /^\/garage\/case\/([A-Za-z0-9_-]+)$/.exec(path);
  return m ? <CaseScreen caseId={m[1]!} /> : <CaseList />;
}
