// Selvam's workspace (FR-M1..M11, M15). English UI with Tamil beside it. He records or types in Tamil, corrects the
// Tamil transcript (never Hindi), decides each finding, sends, and answers questions. No optimistic updates for
// anything approval-related: the screen shows only what the server view says.
import QRCode from 'qrcode';
import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { CaseListEntry, FindingView, MechanicItemView, MechanicQuestionView, MechanicView, RateCardEntry } from '../../../server/view-types.ts';
import { api, command, navigate, newCommandId, type ApiResult } from '../lib/api.ts';
import { DebugOverlay, startTiming } from '../lib/debug.tsx';
import { ReceiptLoader } from '../receipt/ReceiptLoader.tsx';
import { useLiveView } from '../lib/live.ts';
import { fmtSeconds, MAX_RECORD_MS, useRecorder, type Recording, type RecorderError } from '../lib/recorder.ts';

type Status = { login_required: boolean; logged_in: boolean; configured: boolean };

/** Writes return the new view; apply it at once instead of waiting for SSE or refetching (B3 fix 7). */
const AcceptCtx = createContext<(v: MechanicView) => void>(() => undefined);
function useCmd(override?: (v: MechanicView) => void) {
  const ctx = useContext(AcceptCtx);
  const accept = override ?? ctx;
  return async <T,>(method: 'POST' | 'PATCH' | 'DELETE', url: string, body: Record<string, unknown> = {}): Promise<ApiResult<T>> => {
    const r = await command<T & { view?: MechanicView }>(method, url, body);
    if (r.ok && r.data.view) accept(r.data.view);
    return r;
  };
}
type Urgency = 'urgent' | 'can_wait' | 'unspecified';

const STATE_LABEL: Record<MechanicItemView['state'], { text: string; icon: string; tone: string }> = {
  PROPOSED: { text: 'Draft', icon: '✎', tone: 'muted' },
  SENT: { text: 'Sent', icon: '→', tone: 'pending' },
  APPROVED: { text: 'Approved', icon: '✓', tone: 'ok' },
  DEFERRED: { text: 'Deferred (later)', icon: '…', tone: 'muted' },
  DECLINED: { text: 'Declined', icon: '✗', tone: 'muted' },
  REAUTH_REQUIRED: { text: 'Needs re-confirmation', icon: '!', tone: 'stale' },
  REMOVED: { text: 'Removed', icon: '✗', tone: 'muted' },
};
const URGENCY: ReadonlyArray<readonly [Urgency, string]> = [
  ['urgent', 'Urgent'],
  ['can_wait', 'Can wait'],
  ['unspecified', 'Not stated'],
];
const MIC_ERRORS: Record<RecorderError, string> = {
  insecure: 'The microphone needs a secure (https) address. Use the tunnel link, or type instead.',
  unsupported: 'This browser cannot record audio. Please type instead.',
  permission: 'Microphone permission was denied. Allow it in the browser settings, or type instead.',
  no_mic: 'No microphone was found. Please type instead.',
  busy: 'The microphone is busy in another app. Close it and try again.',
  too_large: 'The recording is too large. Please keep it shorter.',
  failed: 'Recording failed. Try again, or type instead.',
};
const SERVER_ERRORS: Record<string, string> = {
  UNSUPPORTED_LANGUAGE: 'I could not understand this language. Please speak Tamil.',
  NOTHING_HEARD: 'I could not hear anything. Please try again.',
  PROVIDER_CAP: 'Live speech paused (spend cap reached). Please type instead.',
  KEY_NOT_SET: 'Speech provider key not set. Please type instead.',
  RATE_LIMITED: 'Too many requests. Wait a moment and try again.',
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
  const cmd = useCmd();
  const [cases, setCases] = useState<CaseListEntry[] | null>(null);
  const [vehicle, setVehicle] = useState('Demo bike');
  const [name, setName] = useState('Deepak');
  const [nameTa, setNameTa] = useState('தீபக்');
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
          const r = await cmd<{ case_id: string }>('POST', '/api/cases', {
            vehicle_label: vehicle.trim(),
            customer_language: lang,
            ...(name.trim() ? { customer_name: name.trim() } : {}),
            ...(nameTa.trim() ? { customer_name_ta: nameTa.trim() } : {}),
          });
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
        <label className="field">
          <span>Customer name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
        </label>
        <label className="field">
          <span>Customer name in Tamil script (for your Tamil lines)</span>
          <input lang="ta" value={nameTa} onChange={(e) => setNameTa(e.target.value)} maxLength={60} />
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

/** Record (or type) Tamil, review the transcript, then hand the corrected text on. */
function TamilComposer({ caseId, purpose, onUse, useLabel }: { caseId: string; purpose: 'findings' | 'answer'; onUse: (text: string, draftId: string | null) => Promise<boolean>; useLabel: string }) {
  const [draft, setDraft] = useState<{ text: string; original: string | null; id: string | null } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [last, setLast] = useState<Recording | null>(null);
  const upload = async (r: Recording) => {
    setLast(r);
    setBusy('Listening to the recording…');
    setError(r.capped ? 'Stopped at 25 seconds (the limit). Check the end of the transcript.' : null);
    const id = newCommandId();
    try {
      const res = await fetch(`/api/cases/${caseId}/turns/audio?purpose=${purpose}`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': r.mime, 'X-Command-Id': id, 'X-Duration-Ms': String(r.durationMs) }, body: r.blob });
      const json = (await res.json().catch(() => ({}))) as { transcript?: string; code?: string; message?: string };
      if (!res.ok) setError(SERVER_ERRORS[json.code ?? ''] ?? `${json.message ?? 'Speech service problem'}. Retry, or type instead.`);
      else setDraft({ text: json.transcript ?? '', original: json.transcript ?? '', id });
    } catch {
      setError('No connection. Retry, or type instead.');
    }
    setBusy(null);
  };
  const rec = useRecorder((r) => void upload(r));
  const recording = rec.state.kind === 'recording';
  return (
    <div className="composer">
      {!draft && (
        <>
          <button type="button" className={`mic${recording ? ' on' : ''}`} onClick={() => (recording ? rec.stop() : void rec.start())} disabled={rec.state.kind === 'requesting' || busy !== null} aria-pressed={recording}>
            <span aria-hidden="true">{recording ? '■' : '🎤'} </span>
            {recording ? `Stop · ${fmtSeconds(rec.state.kind === 'recording' ? rec.state.elapsedMs : 0)} / ${fmtSeconds(MAX_RECORD_MS)}` : busy ?? 'Record in Tamil'}
          </button>
          <button type="button" className="link-inline" onClick={() => setDraft({ text: '', original: null, id: null })}>
            Type instead
          </button>
        </>
      )}
      {rec.state.kind === 'error' && <ErrorLine text={MIC_ERRORS[rec.state.error]} />}
      <ErrorLine text={error} />
      {error && last && !draft && (
        <button type="button" className="secondary" onClick={() => void upload(last)}>
          Retry
        </button>
      )}
      {draft && (
        <div className="review-transcript">
          <label className="field">
            <span>{draft.original === null ? 'Type in Tamil (or Tanglish)' : 'Check and correct the Tamil transcript'}</span>
            <textarea lang="ta" rows={4} value={draft.text} onChange={(e) => setDraft({ ...draft, text: e.target.value })} />
          </label>
          {draft.original !== null && draft.original !== draft.text && <p className="hint">Heard: {draft.original}</p>}
          <div className="actions">
            <button
              type="button"
              className="primary"
              disabled={!draft.text.trim() || busy !== null}
              onClick={async () => {
                setBusy('Saving…');
                const ok = await onUse(draft.text.trim(), draft.id);
                setBusy(null);
                if (ok) setDraft(null);
              }}
            >
              {busy ?? useLabel}
            </button>
            <button type="button" className="secondary" onClick={() => setDraft(null)}>
              Discard
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function Highlight({ text, start, end }: { text: string; start: number; end: number }) {
  return (
    <p lang="ta" className="transcript">
      {text.slice(0, start)}
      <mark>{text.slice(start, end)}</mark>
      {text.slice(end)}
    </p>
  );
}

function FindingCard({ caseId, f, transcript, card, onError }: { caseId: string; f: FindingView; transcript: string; card: RateCard; onError: (s: string | null) => void }) {
  const cmd = useCmd();
  const [qty, setQty] = useState(1);
  const [urgency, setUrgency] = useState<Urgency>(f.urgency);
  const [mapKey, setMapKey] = useState('');
  const [busy, setBusy] = useState(false);
  const act = async (path: string, body: Record<string, unknown>) => {
    setBusy(true);
    const r = await cmd('POST', `/api/cases/${caseId}/findings/${path}`, { finding_id: f.finding_id, ...body });
    setBusy(false);
    onError(r.ok ? null : r.message);
  };
  return (
    <li className={`finding finding-${f.kind}`}>
      {f.kind === 'match' ? (
        <strong>
          {f.label_en} <span lang="ta" className="muted">{f.label_ta}</span>
        </strong>
      ) : (
        <strong className="status-stale">⚠ Needs attention: not on the rate card</strong>
      )}
      <Highlight text={transcript} start={f.start} end={f.end} />
      {f.kind === 'match' && (
        <>
          <div className="field">
            <span>Urgency{f.urgency !== 'unspecified' && f.urgency_phrase ? ` (you said: "${f.urgency_phrase}")` : ''}</span>
            <div className="segmented" role="group">
              {URGENCY.map(([v, label]) => (
                <button key={v} type="button" aria-pressed={urgency === v} onClick={() => setUrgency(v)}>
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="actions">
            <div className="stepper">
              <button type="button" aria-label="Less" onClick={() => setQty((q) => Math.max(1, q - 1))}>
                −
              </button>
              <output>{qty}</output>
              <button type="button" aria-label="More" onClick={() => setQty((q) => Math.min(99, q + 1))}>
                +
              </button>
            </div>
            <button type="button" className="primary" disabled={busy} onClick={() => void act('accept', { qty, urgency })}>
              {busy ? 'Saving…' : 'Accept'}
            </button>
            <button type="button" className="secondary" disabled={busy} onClick={() => void act('dismiss', {})}>
              Dismiss
            </button>
          </div>
        </>
      )}
      {f.kind === 'unmatched' && (
        <div className="actions">
          <select value={mapKey} onChange={(e) => setMapKey(e.target.value)} aria-label="Map to a rate-card item">
            <option value="">Map to a rate-card item…</option>
            {card.map((c) => (
              <option key={c.key} value={c.key}>
                {c.label_en} · {c.label_ta} · {c.price_display}
              </option>
            ))}
          </select>
          <button type="button" className="primary" disabled={!mapKey || busy} onClick={() => void act('map', { key: mapKey })}>
            Map
          </button>
          <button type="button" className="secondary" disabled={busy} onClick={() => void act('dismiss', {})}>
            Dismiss
          </button>
        </div>
      )}
    </li>
  );
}
type RateCard = RateCardEntry[];

function AddFinding({ caseId, card, onError }: { caseId: string; card: RateCard; onError: (s: string | null) => void }) {
  const cmd = useCmd();
  const [query, setQuery] = useState('');
  const [key, setKey] = useState<string | null>(null);
  const [qty, setQty] = useState(1);
  const [urgency, setUrgency] = useState<Urgency>('unspecified');
  const [busy, setBusy] = useState(false);
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    return card.filter((c) => !q || c.label_en.toLowerCase().includes(q) || c.label_ta.includes(query.trim()) || c.aliases.some((a) => a.toLowerCase().includes(q)));
  }, [query, card]);
  const chosen = card.find((c) => c.key === key);
  return (
    <details className="card">
      <summary>
        <h2>Add a finding by tap</h2>
      </summary>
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
          {URGENCY.map(([v, label]) => (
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
          const r = await cmd('POST', `/api/cases/${caseId}/items`, { key: chosen.key, qty, urgency });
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
    </details>
  );
}

function ItemCard({ caseId, item, inSelection, customer, onError }: { caseId: string; item: MechanicItemView; inSelection: boolean; customer: string; onError: (s: string | null) => void }) {
  const cmd = useCmd();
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
    const r = await cmd('PATCH', `/api/cases/${caseId}/items/${item.item_id}`, body);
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
            {item.source_phrase && <span className="chip">Selvam said</span>}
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
      {item.source_phrase && (
        <div className="reason-pair">
          <p lang="ta">
            <span className="chip">Selvam said</span> {item.source_phrase}
          </p>
          {item.reason.status === 'ok' ? (
            <p lang="hi">
              <span className="chip chip-machine">⇄ Machine-translated · {customer} sees</span> {item.reason.translated}
            </p>
          ) : item.reason.status === 'not_sent' ? (
            <p className="hint">Translated for {customer} when you send.</p>
          ) : (
            <p className="hint status-pending">Reason not translated ({item.reason.detail ?? item.reason.status}); {customer} sees only the item and price.</p>
          )}
        </div>
      )}
      {editing ? (
        <div className="edit">
          {sensitive && (
            <p className="status status-pending" role="alert">
              <span className="status-icon" aria-hidden="true">
                !
              </span>
              <span>
                Changing a confirmed item asks {customer} to confirm again.{inSelection ? ` ${customer}'s current review becomes out of date.` : ''}
              </span>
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
                const r = await cmd('DELETE', `/api/cases/${caseId}/items/${item.item_id}`);
                setBusy(false);
                onError(r.ok ? null : r.message);
              }}
            >
              {sensitive ? `Remove (voids ${customer}'s confirmation)` : 'Yes, remove'}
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

function QuestionCard({ caseId, q, customer, onError }: { caseId: string; q: MechanicQuestionView; customer: string; onError: (s: string | null) => void }) {
  const cmd = useCmd();
  const [preview, setPreview] = useState<{ text: string; draftId: string | null; preview_id: string; translated: string; back: string | null } | null>(null);
  const [sending, setSending] = useState(false);
  return (
    <li className="qa">
      <p lang="ta" className="q-text">
        {q.translated ?? `(translation ${q.translation_status ?? 'not available'})`}
      </p>
      <span className="chip chip-machine">⇄ Machine-translated from Hindi</span>
      <p lang="hi" className="hint">
        {customer} said: {q.original}
      </p>
      {q.answers.map((a) => (
        <div key={a.answer_id} className="answer">
          <p lang="ta">
            <span className="chip">You answered</span> {a.text}
          </p>
          <p lang="hi" className="hint">
            <span className="chip chip-machine">⇄ {customer} hears (machine-translated)</span> {a.translated}
          </p>
        </div>
      ))}
      {!preview && (
        <TamilComposer
          caseId={caseId}
          purpose="answer"
          useLabel="Check translation"
          onUse={async (text, draftId) => {
            // FR-M10: translate, then show it back in Tamil before anything is sent.
            const r = await api<{ preview_id: string; translated: string; back_translation: string | null }>('POST', `/api/cases/${caseId}/answers/preview`, { text, question_id: q.question_id });
            onError(r.ok ? null : r.message);
            if (r.ok) setPreview({ text, draftId, preview_id: r.data.preview_id, translated: r.data.translated, back: r.data.back_translation });
            return r.ok;
          }}
        />
      )}
      {preview && (
        <div className="preview">
          <p lang="ta">
            <span className="chip">Your answer</span> {preview.text}
          </p>
          <p lang="ta">
            <span className="chip chip-machine">⇄ Back into Tamil, so you can check the meaning</span> {preview.back ?? '(back-translation not available)'}
          </p>
          <p lang="hi" className="hint">
            <span className="chip chip-machine">⇄ {customer} will see (machine-translated)</span> {preview.translated}
          </p>
          <p className="hint">If the Tamil above does not mean what you said, change your words and check again.</p>
          <div className="actions">
            <button
              type="button"
              className="primary"
              disabled={sending}
              onClick={async () => {
                setSending(true);
                const done = startTiming('answer');
                const r = await cmd('POST', `/api/cases/${caseId}/answers`, { text: preview.text, question_id: q.question_id, preview_id: preview.preview_id, ...(preview.draftId ? { draft_id: preview.draftId } : {}) });
                done();
                setSending(false);
                onError(r.ok ? null : r.message);
                if (r.ok) setPreview(null);
              }}
            >
              {sending ? 'Sending…' : `Send answer to ${customer}`}
            </button>
            <button type="button" className="secondary" disabled={sending} onClick={() => setPreview(null)}>
              Change my words
            </button>
          </div>
        </div>
      )}
    </li>
  );
}

function LinkCard({ view, onError }: { view: MechanicView; onError: (s: string | null) => void }) {
  const cmd = useCmd();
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
    const r = await cmd<{ link_url: string | null }>('POST', `/api/cases/${view.case_id}/link`);
    setBusy(false);
    onError(r.ok ? null : r.message);
    if (r.ok) setUrl(r.data.link_url);
  };
  const revoke = async () => {
    setBusy(true);
    const r = await cmd('DELETE', `/api/cases/${view.case_id}/link`);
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
          <p className="hint">Shown once. Let {view.customer_name} scan the code or send the link.</p>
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
      {active && !url && <p className="hint">The link was shown when it was created. Create a new one if {view.customer_name} needs it again.</p>}
      <div className="actions">
        <button type="button" className="primary" disabled={busy} onClick={() => void create()}>
          {busy ? 'Working…' : active ? 'New link (old one stops working)' : 'Create customer link'}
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
  const { view, connection, accept } = useLiveView<MechanicView>(`/api/cases/${caseId}`, `/api/cases/${caseId}/stream`);
  const cmd = useCmd(accept);
  const [card, setCard] = useState<RateCard>([]);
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
  const customer = view.customer_name;
  const drafts = view.items.filter((i) => i.state === 'PROPOSED');
  const activeSel = view.selection?.status === 'ACTIVE' ? view.selection : null;
  const inSel = (id: string) => !!activeSel && (activeSel.items.some((i) => i.item_id === id) || activeSel.deferred.some((d) => d.item_id === id));
  const readOnly = view.integrity === 'BROKEN';
  const pending = view.findings.filter((f) => f.status === 'pending');
  const transcriptOf = (turnId: string) => view.turns.find((t) => t.turn_id === turnId)?.corrected_transcript ?? '';
  return (
    <AcceptCtx.Provider value={accept}>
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
          Customer: {customer} · {view.customer_language === 'hi' ? 'हिन्दी (Hindi)' : 'English'} · link {view.link.status}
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
            <strong>{view.confirmed.en}</strong>
            <p lang="ta">{view.confirmed.ta}</p>
            <ReceiptLink caseId={caseId} label="Open the receipt" />
          </div>
        </section>
      )}
      {!view.confirmed && view.has_receipt && (
        <section className="banner banner-pending" role="status">
          <span className="banner-icon" aria-hidden="true">
            !
          </span>
          <div>
            <strong>The receipt shows the earlier confirmation; {customer} has items to confirm again.</strong>
            <ReceiptLink caseId={caseId} label="Open the receipt" />
          </div>
        </section>
      )}
      <section className="card">
        <h2>What {customer} sees on the phone</h2>
        <p className="hint">The customer's own screen, in their words.</p>
        {view.customer_sees.text && (
          <p lang={view.customer_language} className="template">
            {view.customer_sees.text}
          </p>
        )}
        <p className="twin">{view.customer_sees.en}</p>
      </section>
      <ErrorLine text={error} />

      {!readOnly && (
        <section className="card">
          <h2>Tell me what you found</h2>
          <p className="hint">Speak in Tamil or Tanglish (up to 25 seconds). You will see the transcript and can correct it.</p>
          <TamilComposer
            caseId={caseId}
            purpose="findings"
            useLabel="Use this transcript"
            onUse={async (text, draftId) => {
              const r = await cmd('POST', `/api/cases/${caseId}/turns`, { text, ...(draftId ? { draft_id: draftId } : {}) });
              setError(r.ok ? null : r.message);
              return r.ok;
            }}
          />
        </section>
      )}

      {pending.length > 0 && (
        <section className="card attention">
          <h2>
            Decide each finding <span className="badge badge-pending">{pending.length}</span>
          </h2>
          <ul className="plain-list">
            {pending.map((f) => (
              <FindingCard key={f.finding_id} caseId={caseId} f={f} transcript={transcriptOf(f.turn_id)} card={card} onError={setError} />
            ))}
          </ul>
        </section>
      )}

      {!readOnly && <AddFinding caseId={caseId} card={card} onError={setError} />}

      <section className="card">
        <h2>Items</h2>
        {view.items.length === 0 ? (
          <p className="hint">No findings yet.</p>
        ) : (
          <ul className="plain-list">
            {view.items.map((i) => (
              <ItemCard key={`${i.item_id}-${i.version}`} caseId={caseId} item={i} inSelection={inSel(i.item_id)} customer={customer} onError={setError} />
            ))}
          </ul>
        )}
        {view.unresolved > 0 && <p className="status status-pending">Decide the {view.unresolved} finding(s) above before sending.</p>}
        <button
          type="button"
          className="primary"
          disabled={drafts.length === 0 || sending || readOnly || view.unresolved > 0}
          onClick={async () => {
            setSending(true);
            const done = startTiming('send');
            const r = await cmd('POST', `/api/cases/${caseId}/send`, { item_ids: drafts.map((d) => d.item_id) });
            done();
            setSending(false);
            setError(r.ok ? null : r.message);
          }}
        >
          {sending ? 'Translating and sending…' : drafts.length > 0 ? `Send ${drafts.length} to ${customer}` : `Send to ${customer}`}
        </button>
      </section>

      {view.questions.length > 0 && (
        <section className="card">
          <h2>Questions from {customer}</h2>
          <ul className="plain-list">
            {view.questions.map((q) => (
              <QuestionCard key={q.question_id} caseId={caseId} q={q} customer={customer} onError={setError} />
            ))}
          </ul>
        </section>
      )}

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
        <h2>Conversation</h2>
        <ol className="feed" reversed>
          {[...view.feed].reverse().map((f) => (
            <li key={f.seq}>
              <span className="chips">
                {f.chips.map((c) => (
                  <span key={c} className={`chip${c.startsWith('Machine') ? ' chip-machine' : ''}`}>
                    {c}
                  </span>
                ))}
              </span>{' '}
              {f.text} <time className="muted">{new Date(f.at).toLocaleTimeString()}</time>
              {f.detail && <span className="twin">{f.detail}</span>}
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
            const r = await cmd('DELETE', `/api/cases/${caseId}`);
            if (r.ok) navigate('/garage');
            else setError(r.message);
          }}
        >
          {deleting ? 'Tap again to delete for good' : 'Delete case'}
        </button>
      </section>
      <DebugOverlay />
    </main>
    </AcceptCtx.Provider>
  );
}

function ReceiptLink({ caseId, label }: { caseId: string; label: string }) {
  const href = `/garage/case/${caseId}/receipt`;
  return (
    <p>
      <a
        href={href}
        data-action="garage-receipt"
        onClick={(e) => {
          e.preventDefault();
          navigate(href);
        }}
      >
        🧾 {label}
      </a>
    </p>
  );
}

/** B4: the receipt for the garage: English with Tamil item names, same actions as the customer. */
function GarageReceipt({ caseId }: { caseId: string }) {
  const { view } = useLiveView<MechanicView>(`/api/cases/${caseId}`, `/api/cases/${caseId}/stream`);
  const back = () => navigate(`/garage/case/${caseId}`);
  return (
    <main className="page">
      <header className="masthead">
        <p className="crumb">
          <a
            href={`/garage/case/${caseId}`}
            onClick={(e) => {
              e.preventDefault();
              back();
            }}
          >
            ‹ Back to the case
          </a>
        </p>
      </header>
      {!view ? (
        <p className="status status-muted" aria-busy="true">
          <span className="spinner" aria-hidden="true" /> Loading…
        </p>
      ) : (
        <ReceiptLoader url={`/api/cases/${caseId}/receipt`} downloadUrl={`/api/cases/${caseId}/receipt.json`} primary="en" extraName="ta" revision={view.revision} onBack={back} />
      )}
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
  const rc = /^\/garage\/case\/([A-Za-z0-9_-]+)\/receipt$/.exec(path);
  if (rc) return <GarageReceipt caseId={rc[1]!} />;
  const m = /^\/garage\/case\/([A-Za-z0-9_-]+)$/.exec(path);
  return m ? <CaseScreen caseId={m[1]!} /> : <CaseList />;
}
