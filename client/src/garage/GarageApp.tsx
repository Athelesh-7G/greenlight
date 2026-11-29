// Selvam's workspace (FR-M1..M11, M15). English UI with Tamil beside it. He records or types in Tamil, corrects the
// Tamil transcript (never Hindi), decides each finding, sends, and answers questions. No optimistic updates for
// anything approval-related: the screen shows only what the server view says.
// B5: design system, two-column laptop layout (work | conversation), steps Record -> Check -> Decide -> Send, the
// mandatory answer preview with the meaning gate, and per-finding "Translate again" with a Tamil check.
import QRCode from 'qrcode';
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { CaseListEntry, FindingView, MechanicItemView, MechanicQuestionView, MechanicView, RateCardEntry } from '../../../server/view-types.ts';
import { api, command, navigate, newCommandId, type ApiResult } from '../lib/api.ts';
import { DebugOverlay, readEnabled, startTiming } from '../lib/debug.tsx';
import { useLiveView } from '../lib/live.ts';
import { fmtSeconds, MAX_RECORD_MS, useRecorder, type Recording, type RecorderError } from '../lib/recorder.ts';
import { ReceiptLoader } from '../receipt/ReceiptLoader.tsx';
import { Icon } from '../ui/Icon.tsx';
import { AppBar, Banner, Button, Chip, EmptyState, ErrorLine, MicButton, Skeleton, StatusPill, Toast, TranscriptBox, UpdatedAgo, useToast, type Tone } from '../ui/components.tsx';
import type { Provenance } from '../../../src/engine/provenance.ts';
import { EXACT_MATCH_NOTE, provenanceView, type ProvenanceView } from '../../../src/render/provenance-label.ts';
import { clipRecording, leaveSample, useScenario, voiceLabel, type ClipStatus, type ScenarioSummary } from '../lib/sample.ts';
import { ComputedChip, ProvChip, SampleBanner, WhatsReal } from '../ui/Provenance.tsx';
import { DisplayProvider, DisplayToggle, GlossBlock, useDisplayPref } from '../ui/bilingual.tsx';

/** B6: what a sample scenario offers to a composer: a recorded clip and/or scenario texts (for example GATE's answer). */
interface SampleSource {
  readonly clip: ClipStatus | null;
  readonly texts: ScenarioSummary['texts'];
}
const provViews = (list: readonly Provenance[] | undefined): ProvenanceView[] => (list ?? []).map(provenanceView);
const EMBEDDED = typeof window !== 'undefined' && window.location.pathname.startsWith('/sample/');

type Status = { login_required: boolean; logged_in: boolean; configured: boolean; sample_case?: string | null };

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

const STATE_LABEL: Record<MechanicItemView['state'], { text: string; tone: Tone }> = {
  PROPOSED: { text: 'Draft, not sent', tone: 'muted' },
  SENT: { text: 'Sent, waiting', tone: 'pending' },
  APPROVED: { text: 'Confirmed by tap', tone: 'confirmed' },
  DEFERRED: { text: 'Later', tone: 'muted' },
  DECLINED: { text: 'Declined', tone: 'muted' },
  REAUTH_REQUIRED: { text: 'Needs re-confirmation', tone: 'stale' },
  REMOVED: { text: 'Removed', tone: 'muted' },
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
  PROVIDER_CAP: 'Live speech is paused on this server. Please type instead.',
  KEY_NOT_SET: 'Speech provider key not set. Please type instead.',
  NEEDS_KEY: 'Transcribing a new recording needs a Sarvam key. Use a recorded clip or add a key to run this live.',
  RATE_LIMITED: 'Too many requests. Wait a moment and try again.',
};
const DEBUG = typeof window !== 'undefined' && readEnabled();

function QtyStepper({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <div className="qty-stepper" role="group" aria-label="Quantity">
      <button type="button" aria-label="Less" onClick={() => onChange(Math.max(1, value - 1))}>
        <Icon name="minus" />
      </button>
      <output aria-live="polite">{value}</output>
      <button type="button" aria-label="More" onClick={() => onChange(Math.min(99, value + 1))}>
        <Icon name="plus" />
      </button>
    </div>
  );
}

function UrgencyPicker({ value, onChange }: { value: Urgency; onChange: (u: Urgency) => void }) {
  return (
    <div className="segmented" role="group" aria-label="Urgency">
      {URGENCY.map(([v, label]) => (
        <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)}>
          {label}
        </button>
      ))}
    </div>
  );
}

// ---------------- login and case list ----------------
function Login({ onDone }: { onDone: () => void }) {
  const [passcode, setPasscode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <AppBar role="Garage" />
      <main className="page">
        <form
          className="card login-card"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError(null);
            const r = await api('POST', '/api/garage/login', { passcode });
            setBusy(false);
            if (r.ok) onDone();
            else setError(r.code === 'RATE_LIMITED' ? 'Too many attempts. Wait a minute.' : r.code === 'BAD_PASSCODE' ? 'That passcode is not right.' : 'Could not sign in. Try again.');
          }}
        >
          <h1>Garage sign-in</h1>
          <p className="hint">For the mechanic. Customers open the link or QR code the garage shares.</p>
          <label className="field">
            <span>Garage passcode</span>
            <input type="password" autoComplete="current-password" value={passcode} onChange={(e) => setPasscode(e.target.value)} />
          </label>
          <Button variant="primary" type="submit" icon="lock" loading={busy} loadingText="Checking…" disabled={passcode.length === 0}>
            Open the garage
          </Button>
          <ErrorLine text={error} />
        </form>
      </main>
    </>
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
  const [loadError, setLoadError] = useState(false);
  const [busy, setBusy] = useState(false);
  const load = () => void api<{ cases: CaseListEntry[] }>('GET', '/api/cases').then((r) => (r.ok ? (setCases(r.data.cases), setLoadError(false)) : setLoadError(true)));
  useEffect(load, []);
  return (
    <>
      <AppBar role="Garage" />
      <main className="page">
        <header className="masthead">
          <h1>Cases</h1>
          <p className="muted">Start a case, then speak what you found in Tamil.</p>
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
            <div className="segmented" role="group" aria-label="Customer language">
              <button type="button" aria-pressed={lang === 'hi'} onClick={() => setLang('hi')} lang="hi">
                हिन्दी
              </button>
              <button type="button" aria-pressed={lang === 'en'} onClick={() => setLang('en')}>
                English
              </button>
            </div>
          </div>
          <Button variant="primary" type="submit" icon="plus" loading={busy} loadingText="Creating…" disabled={vehicle.trim() === ''}>
            New case
          </Button>
          <ErrorLine text={error} />
        </form>
        <section className="card case-list">
          <h2>Recent cases</h2>
          {loadError ? (
            <ErrorLine text="Could not load the cases." onRetry={load} />
          ) : cases === null ? (
            <Skeleton lines={3} label="Loading cases" />
          ) : cases.length === 0 ? (
            <EmptyState icon="wrench" title="No cases yet">
              Create the first one above.
            </EmptyState>
          ) : (
            <ul className="plain-list">
              {cases.map((c) => (
                <li key={c.case_id}>
                  <button type="button" className="row-button" onClick={() => navigate(`/garage/case/${c.case_id}`)}>
                    <span>
                      {c.vehicle_label ?? c.case_id}
                      <span className="twin">
                        {c.items} item{c.items === 1 ? '' : 's'} · {c.opened_at ? new Date(c.opened_at).toLocaleString() : ''}
                      </span>
                    </span>
                    {c.integrity === 'BROKEN' ? <StatusPill tone="stale">Read-only</StatusPill> : <Icon name="arrow-right" />}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </>
  );
}

// ---------------- Tamil composer (record or type, then check) ----------------
function TamilComposer({
  caseId,
  purpose,
  onUse,
  useLabel,
  initialText = null,
  hint = null,
  sample = null,
}: {
  caseId: string;
  purpose: 'findings' | 'answer';
  onUse: (text: string, draftId: string | null) => Promise<boolean>;
  useLabel: string;
  initialText?: string | null;
  hint?: string | null;
  sample?: SampleSource | null;
}) {
  const [draft, setDraft] = useState<{ text: string; original: string | null; id: string | null; prov?: ProvenanceView[]; label?: string } | null>(initialText !== null ? { text: initialText, original: null, id: null } : null);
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
      const json = (await res.json().catch(() => ({}))) as { transcript?: string; code?: string; message?: string; provenance?: Provenance[] };
      if (!res.ok) setError(json.code === 'NEEDS_KEY' ? (json.message ?? SERVER_ERRORS['NEEDS_KEY']!) : (SERVER_ERRORS[json.code ?? ''] ?? 'The speech service did not answer. Retry, or type instead.'));
      else setDraft({ text: json.transcript ?? '', original: json.transcript ?? '', id, prov: provViews(json.provenance) });
    } catch {
      setError('No connection. Retry, or type instead.');
    }
    setBusy(null);
  };
  // B6 Sample mode: the recorded clip goes through the same upload path when its file is here; otherwise the same
  // transcription path looks its recorded transcript up by the clip's audio hash.
  const useClip = async (clip: ClipStatus) => {
    const rec = await clipRecording(clip);
    if (rec) return upload(rec);
    setBusy('Reading the recorded clip…');
    setError(null);
    const id = newCommandId();
    const r = await api<{ transcript: string; provenance: Provenance[] }>('POST', `/api/cases/${caseId}/sample/clip`, { clip_id: clip.clip_id, command_id: id });
    setBusy(null);
    if (r.ok) setDraft({ text: r.data.transcript, original: r.data.transcript, id, prov: provViews(r.data.provenance) });
    else setError(r.message);
  };
  const useText = async (t: ScenarioSummary['texts'][number]) => {
    const r = await api<{ text: string }>('POST', `/api/cases/${caseId}/sample/text`, { text_id: t.text_id });
    if (r.ok) setDraft({ text: r.data.text, original: null, id: null, label: t.label });
    else setError(r.message);
  };
  const rec = useRecorder((r) => void upload(r));
  const recording = rec.state.kind === 'recording';
  const elapsed = rec.state.kind === 'recording' ? rec.state.elapsedMs : 0;
  return (
    <div className="composer" data-composer={purpose}>
      {!draft && (
        <>
          <MicButton
            recording={recording}
            elapsedMs={elapsed}
            maxMs={MAX_RECORD_MS}
            busy={busy !== null}
            disabled={rec.state.kind === 'requesting' || busy !== null}
            label="Record in Tamil"
            stopLabel={`Stop · ${fmtSeconds(elapsed)} / ${fmtSeconds(MAX_RECORD_MS)}`}
            busyLabel={busy ?? undefined}
            onClick={() => (recording ? rec.stop() : void rec.start())}
          />
          <button type="button" className="link-inline" style={{ alignSelf: 'center' }} onClick={() => setDraft({ text: '', original: null, id: null })}>
            Type instead
          </button>
          {sample && (sample.clip?.recorded || sample.texts.length > 0) && (
            <div className="sample-sources" data-sample-sources={purpose}>
              {sample.clip?.recorded && (
                <Button variant="secondary" icon="history" disabled={busy !== null} onClick={() => void useClip(sample.clip!)} data-sample="use-clip">
                  {purpose === 'answer' ? "Use Selvam's recorded answer" : "Use Selvam's recorded clip"}
                  <span className="twin">
                    {voiceLabel(sample.clip.voice)}
                    {sample.clip.audio_available ? '' : ' · audio not in this copy: its recorded transcript is used'}
                  </span>
                </Button>
              )}
              {purpose === 'answer' &&
                sample.texts.map((t) => (
                  <Button key={t.text_id} variant="secondary" icon="edit" disabled={busy !== null} onClick={() => void useText(t)} data-sample="use-text" data-sample-text={t.text_id}>
                    {t.label}
                  </Button>
                ))}
            </div>
          )}
        </>
      )}
      {rec.state.kind === 'error' && <ErrorLine text={MIC_ERRORS[rec.state.error]} />}
      <ErrorLine text={error} {...(error && last && !draft ? { onRetry: () => void upload(last), retryLabel: 'Retry' } : {})} />
      {draft && (
        <div className="review-transcript">
          {hint && (
            <p className="status status-pending">
              <Icon name="edit" size={18} className="status-icon" />
              <span>{hint}</span>
            </p>
          )}
          {(draft.prov?.length ?? 0) > 0 && (
            <div className="chips">
              {draft.prov!.filter((p) => p.stage === 'stt').map((p, i) => (
                <ProvChip key={i} p={p} extra={p.voice === 'maintainer' ? <span className="chip">{voiceLabel('maintainer')}</span> : undefined} />
              ))}
            </div>
          )}
          {draft.label && <p className="hint">{draft.label}</p>}
          <TranscriptBox
            label={draft.original === null ? 'Type in Tamil (or Tanglish)' : 'Check and correct the Tamil transcript'}
            lang="ta"
            value={draft.text}
            onChange={(text) => setDraft({ ...draft, text })}
            heard={draft.original}
            autoFocus={initialText !== null}
          />
          <div className="actions">
            <Button
              variant="primary"
              data-action="use-transcript"
              icon={purpose === 'answer' ? 'swap' : 'check'}
              loading={busy !== null}
              loadingText={busy ?? undefined}
              disabled={!draft.text.trim()}
              onClick={async () => {
                setBusy(purpose === 'answer' ? 'Translating and checking…' : 'Saving…');
                const ok = await onUse(draft.text.trim(), draft.id);
                setBusy(null);
                if (ok) setDraft(null);
              }}
            >
              {useLabel}
            </Button>
            <Button variant="secondary" onClick={() => setDraft(null)} disabled={busy !== null} data-action="discard">
              Discard
            </Button>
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
        <strong className="status-pending">
          <Icon name="alert" size={18} /> Needs attention: not on the rate card
        </strong>
      )}
      <Highlight text={transcript} start={f.start} end={f.end} />
      {f.kind === 'match' && (
        <>
          <div className="field">
            <span>Urgency{f.urgency !== 'unspecified' && f.urgency_phrase ? ` (you said: "${f.urgency_phrase}")` : ''}</span>
            <UrgencyPicker value={urgency} onChange={setUrgency} />
          </div>
          <div className="actions">
            <QtyStepper value={qty} onChange={setQty} />
            <button type="button" className="primary" disabled={busy} onClick={() => void act('accept', { qty, urgency })} data-action="accept-finding">
              {busy ? <span className="spinner" aria-hidden="true" /> : <Icon name="check" />}
              <span>{busy ? 'Saving…' : 'Accept'}</span>
            </button>
            <button type="button" className="secondary" disabled={busy} onClick={() => void act('dismiss', {})} data-action="dismiss-finding">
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
          <button type="button" className="primary" disabled={!mapKey || busy} onClick={() => void act('map', { key: mapKey })} data-action="map-finding">
            Map
          </button>
          <button type="button" className="secondary" disabled={busy} onClick={() => void act('dismiss', {})} data-action="dismiss-finding">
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
        <h2>Add an item by tap</h2>
      </summary>
      <input className="search" placeholder="Search: brake, chain, பிரேக்…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search the rate card" />
      <ul className="picker">
        {matches.map((c) => (
          <li key={c.key}>
            <button type="button" className={`pick${key === c.key ? ' on' : ''}`} aria-pressed={key === c.key} onClick={() => setKey(c.key)}>
              <span>
                {c.label_en} <span lang="ta" className="muted">{c.label_ta}</span>
              </span>
              <span className="num">{c.price_display}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="field">
        <span>Quantity</span>
        <QtyStepper value={qty} onChange={setQty} />
      </div>
      <div className="field">
        <span>Urgency (you decide)</span>
        <UrgencyPicker value={urgency} onChange={setUrgency} />
      </div>
      <Button
        variant="primary"
        icon="plus"
        loading={busy}
        loadingText="Adding…"
        disabled={!chosen}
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
        {chosen ? `Add ${chosen.label_en}` : 'Choose an item'}
      </Button>
    </details>
  );
}

// ---------------- reasons: Tamil check and Translate again ----------------
interface CheckView {
  ok: boolean;
  issues: readonly { kind: string; detail: string }[];
}
function Issues({ issues }: { issues: CheckView['issues'] }) {
  return (
    <ul>
      {issues.map((i) => (
        <li key={i.kind + i.detail}>{i.detail}</li>
      ))}
    </ul>
  );
}

export function ReasonBlock({ caseId, item, customer }: { caseId: string; item: MechanicItemView; customer: string }) {
  const cmd = useCmd();
  const r = item.reason;
  const [phase, setPhase] = useState<{ kind: 'idle' } | { kind: 'busy'; what: 'preview' | 'apply' | 'check' } | { kind: 'preview'; preview_id: string; translated: string; back: string | null; check: CheckView } | { kind: 'error'; message: string; retry: () => void }>({ kind: 'idle' });
  const again = async () => {
    setPhase({ kind: 'busy', what: 'preview' });
    const res = await api<{ preview_id: string; translated: string; back_translation: string | null; check: CheckView }>('POST', `/api/cases/${caseId}/items/${item.item_id}/reason/preview`, {});
    if (res.ok) setPhase({ kind: 'preview', preview_id: res.data.preview_id, translated: res.data.translated, back: res.data.back_translation, check: res.data.check });
    else setPhase({ kind: 'error', message: res.message, retry: () => void again() });
  };
  const apply = async (previewId: string) => {
    setPhase({ kind: 'busy', what: 'apply' });
    const res = await cmd('POST', `/api/cases/${caseId}/items/${item.item_id}/reason/apply`, { preview_id: previewId });
    if (res.ok) setPhase({ kind: 'idle' });
    else setPhase({ kind: 'error', message: res.message, retry: () => void again() });
  };
  const checkTamil = async () => {
    setPhase({ kind: 'busy', what: 'check' });
    const res = await cmd('POST', `/api/cases/${caseId}/items/${item.item_id}/reason/check`);
    setPhase(res.ok ? { kind: 'idle' } : { kind: 'error', message: res.message, retry: () => void checkTamil() });
  };
  if (!r.source) return null;
  const warn = r.check?.status === 'ok' && r.check.ok === false;
  const showAgain = r.status === 'failed' || r.status === 'rejected' || warn;
  const busy = phase.kind === 'busy';
  return (
    <div className="reason-pair">
      <div className="said">
        <Chip kind="said">Selvam said</Chip>
        <GlossBlock text={r.source} lang="ta" gloss={r.gloss} retryUrl={`/api/cases/${caseId}/gloss/retry`} />
      </div>
      {r.status === 'ok' && (
        <div className={`seen${warn ? ' warn' : ''}`}>
          <span className="chips">
            <Chip kind="machine">Machine-translated · {customer} sees</Chip>
            <ProvChip p={r.provenance} />
          </span>
          <span lang="hi">{r.translated}</span>
          {r.provenance?.match_label && <span className="hint">{EXACT_MATCH_NOTE}</span>}
          {r.check?.status === 'ok' && (
            <span className="hint">
              <strong>Tamil check:</strong> <span lang="ta">{r.check.back}</span>
            </span>
          )}
          {warn && (
            <span className="status status-stale">
              <Icon name="alert" size={18} className="status-icon" />
              <span>
                This translation may change the meaning.
                <Issues issues={r.check!.issues} />
              </span>
            </span>
          )}
          {r.check && r.check.status !== 'ok' && (
            <span className="hint">
              {r.check.message}{' '}
              {r.check.status === 'skipped_cost' && (
                <button type="button" className="link-inline" disabled={busy} onClick={() => void checkTamil()}>
                  {phase.kind === 'busy' && phase.what === 'check' ? 'Checking…' : 'Check in Tamil'}
                </button>
              )}
            </span>
          )}
        </div>
      )}
      {r.status === 'not_sent' && <p className="hint">Translated for {customer} when you send.</p>}
      {(r.status === 'failed' || r.status === 'rejected') && (
        <div className="failed" role="status">
          <span>
            <strong>Reason not shown to {customer}.</strong> {r.message ?? 'Not translated.'} {customer} sees the item and price only.
          </span>
          {DEBUG && (
            <code className="hint" data-debug="reason">
              category={r.category ?? '-'} http={r.http_status ?? '-'}
            </code>
          )}
        </div>
      )}
      {showAgain && phase.kind !== 'preview' && (
        <Button variant="secondary" small icon="refresh" loading={busy && phase.kind === 'busy' && phase.what === 'preview'} loadingText="Translating…" onClick={() => void again()} data-action="translate-again">
          Translate again
        </Button>
      )}
      {phase.kind === 'preview' && (
        <div className={`preview${phase.check.ok ? '' : ' warn'}`} data-reason-preview>
          <span className="label">
            <Icon name="swap" size={16} /> New translation · {customer} would see
          </span>
          <span lang="hi">{phase.translated}</span>
          <div className="tamil-check">
            <span className="label">Tamil check</span>
            <span lang="ta">{phase.back ?? '(Tamil check not available)'}</span>
          </div>
          {!phase.check.ok && (
            <div className="gate">
              <strong>This translation may change the meaning</strong>
              <Issues issues={phase.check.issues} />
            </div>
          )}
          <div className="actions">
            <Button variant="primary" icon="check" onClick={() => void apply(phase.preview_id)}>
              Use this translation
            </Button>
            <Button variant="secondary" onClick={() => setPhase({ kind: 'idle' })}>
              Keep the current one
            </Button>
          </div>
        </div>
      )}
      {phase.kind === 'busy' && phase.what === 'apply' && (
        <p className="hint">
          <span className="spinner" aria-hidden="true" /> Saving…
        </p>
      )}
      {phase.kind === 'error' && <ErrorLine text={phase.message} onRetry={phase.retry} />}
    </div>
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
        <div className="item-main">
          <strong>
            {item.label_en} <span lang="ta" className="muted">{item.label_ta}</span>
          </strong>
          <div className="chips">
            <StatusPill tone={s.tone}>{s.text}</StatusPill>
            <Chip kind="rate">{item.price_source === 'rate_card' ? 'From rate card' : 'Your price'}</Chip>
            {item.urgency === 'urgent' && <Chip kind="urgent">You marked urgent</Chip>}
            {item.urgency === 'can_wait' && <Chip>You said: can wait</Chip>}
            {item.version > 1 && <Chip>v{item.version}</Chip>}
          </div>
        </div>
        <div className="item-price" data-item-key={item.key}>
          <strong>{item.price_display}</strong>
          {item.qty > 1 && <span className="muted">×{item.qty}</span>}
        </div>
      </div>
      <ReasonBlock caseId={caseId} item={item} customer={customer} />
      {editing ? (
        <div className="edit">
          {sensitive && (
            <p className="status status-pending" role="alert">
              <Icon name="alert" size={18} className="status-icon" />
              <span>
                Changing a confirmed item asks {customer} to confirm again.{inSelection ? ` ${customer}'s current review becomes out of date.` : ''}
              </span>
            </p>
          )}
          <label className="field">
            <span>Unit price (₹)</span>
            <input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value.replace(/[^0-9.]/g, ''))} data-field="price" />
          </label>
          <div className="field">
            <span>Quantity</span>
            <QtyStepper value={qty} onChange={setQty} />
          </div>
          <div className="actions">
            <button type="button" className="primary" disabled={busy} onClick={() => void save()} data-action="apply-change">
              {busy ? <span className="spinner" aria-hidden="true" /> : null}
              <span>{busy ? 'Saving…' : 'Apply change'}</span>
            </button>
            <button type="button" className="secondary" onClick={() => setEditing(false)}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="actions">
          <button type="button" className="secondary small" onClick={() => setEditing(true)} data-action="edit-item" data-key={item.key}>
            <Icon name="edit" size={18} />
            <span>Edit</span>
          </button>
          {confirmRemove ? (
            <button
              type="button"
              className="danger small"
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
            <button type="button" className="secondary small" onClick={() => setConfirmRemove(true)}>
              Remove
            </button>
          )}
        </div>
      )}
    </li>
  );
}

// ---------------- questions: mandatory preview with the meaning gate ----------------
interface AnswerPreview {
  text: string;
  draftId: string | null;
  preview_id: string;
  translated: string;
  back: string | null;
  check: CheckView;
  provenance: ProvenanceView | null;
}

export function QuestionCard({ caseId, q, customer, onError, sample = null }: { caseId: string; q: MechanicQuestionView; customer: string; onError: (s: string | null) => void; sample?: SampleSource | null }) {
  const cmd = useCmd();
  const [preview, setPreview] = useState<AnswerPreview | null>(null);
  const [override, setOverride] = useState(false);
  const [sending, setSending] = useState(false);
  const [again, setAgain] = useState(false);
  const [edit, setEdit] = useState<{ text: string; hint: string | null } | null>(null);
  const [composerKey, setComposerKey] = useState(0);
  const runPreview = async (text: string, draftId: string | null): Promise<boolean> => {
    // FR-M10 + B5: translate, read it back into Tamil and check the meaning before anything can be sent.
    const r = await api<{ preview_id: string; translated: string; back_translation: string | null; check: CheckView; provenance?: Provenance | null }>('POST', `/api/cases/${caseId}/answers/preview`, { text, question_id: q.question_id });
    onError(r.ok ? null : r.message);
    if (r.ok) {
      setPreview({ text, draftId, preview_id: r.data.preview_id, translated: r.data.translated, back: r.data.back_translation, check: r.data.check, provenance: r.data.provenance ? provenanceView(r.data.provenance) : null });
      setOverride(false);
      setEdit(null);
    }
    return r.ok;
  };
  const canSend = !!preview && (preview.check.ok || override);
  return (
    <li className="qa">
      <span className="chips">
        <Chip kind="machine">Machine-translated from Hindi</Chip>
        {q.provenance.map((p, i) => (
          <ProvChip key={i} p={p} />
        ))}
      </span>
      {q.translated ? (
        <GlossBlock text={q.translated} lang="ta" gloss={q.gloss} retryUrl={`/api/cases/${caseId}/gloss/retry`} className="q-text" />
      ) : (
        <p className="q-text">The question could not be translated. Ask the customer to type it again.</p>
      )}
      <p lang="hi" className="hint">
        {customer} said: {q.original}
      </p>
      {q.answers.map((a) => (
        <div key={a.answer_id} className="answer">
          <Chip kind="said">You answered</Chip>
          <GlossBlock text={a.text} lang="ta" gloss={a.gloss} retryUrl={`/api/cases/${caseId}/gloss/retry`} />
          <span className="chips">
            <Chip kind="machine">{customer} hears (machine-translated)</Chip>
            <ProvChip p={a.provenance} />
          </span>
          <span lang="hi">{a.translated}</span>
        </div>
      ))}
      {!preview && (
        <TamilComposer key={composerKey} caseId={caseId} purpose="answer" useLabel="Check translation" initialText={edit?.text ?? null} hint={edit?.hint ?? null} onUse={runPreview} sample={sample} />
      )}
      {preview && (
        <div className={`preview${preview.check.ok ? '' : ' warn'}`}>
          <div>
            <span className="label">Your answer</span>
            <p lang="ta">{preview.text}</p>
          </div>
          <div className="tamil-check">
            <span className="label">
              <Icon name="swap" size={16} /> Tamil check · Back into Tamil, so you can check the meaning
            </span>
            <p lang="ta">{preview.back ?? '(Tamil check not available)'}</p>
          </div>
          <div>
            <span className="label">
              <Icon name="swap" size={16} /> {customer} will see (machine-translated) <ProvChip p={preview.provenance} />
            </span>
            <p lang="hi">{preview.translated}</p>
            {preview.provenance?.match_label && <p className="hint">{EXACT_MATCH_NOTE}</p>}
          </div>
          {preview.check.ok ? (
            <p className="status status-neutral" data-gate="pass">
              <Icon name="check" size={18} className="status-icon" />
              <span>No meaning problem found by the automatic check. Read the Tamil check yourself before sending.</span>
            </p>
          ) : (
            <div className="gate" data-gate="warn" role="alert">
              <strong>
                <Icon name="alert" size={18} /> This translation may change the meaning
              </strong>
              <Issues issues={preview.check.issues} />
              <div className="actions">
                <Button
                  variant="secondary"
                  small
                  icon="refresh"
                  loading={again}
                  loadingText="Translating…"
                  data-action="translate-again"
                  onClick={async () => {
                    setAgain(true);
                    await runPreview(preview.text, preview.draftId);
                    setAgain(false);
                  }}
                >
                  Translate again
                </Button>
                <Button
                  variant="secondary"
                  small
                  icon="edit"
                  onClick={() => {
                    setEdit({ text: preview.text, hint: 'Use simpler words: one short sentence per item, for example "பிரேக் இப்பவே மாத்தணும்."' });
                    setComposerKey((k) => k + 1);
                    setPreview(null);
                  }}
                >
                  Use simpler wording
                </Button>
              </div>
              <label className="status status-stale override-row">
                <input type="checkbox" checked={override} onChange={(e) => setOverride(e.target.checked)} data-action="override" />
                <span>I checked it, send anyway (recorded)</span>
              </label>
            </div>
          )}
          <div className="actions">
            <button
              type="button"
              className="primary"
              data-action="send-answer"
              disabled={sending || !canSend}
              aria-disabled={!canSend}
              onClick={async () => {
                setSending(true);
                const done = startTiming('answer');
                const r = await cmd('POST', `/api/cases/${caseId}/answers`, { text: preview.text, question_id: q.question_id, preview_id: preview.preview_id, ...(preview.draftId ? { draft_id: preview.draftId } : {}), ...(override ? { override: true } : {}) });
                done();
                setSending(false);
                onError(r.ok ? null : r.message);
                if (r.ok) setPreview(null);
                else if (r.code === 'PREVIEW_EXPIRED' || r.code === 'PREVIEW_REQUIRED') setPreview(null);
              }}
            >
              {sending ? <span className="spinner" aria-hidden="true" /> : <Icon name="arrow-right" />}
              <span>{sending ? 'Sending…' : `Send answer to ${customer}`}</span>
            </button>
            <button
              type="button"
              className="secondary"
              disabled={sending}
              data-action="change-words"
              onClick={() => {
                setEdit({ text: preview.text, hint: null });
                setComposerKey((k) => k + 1);
                setPreview(null);
              }}
            >
              Change my words
            </button>
          </div>
        </div>
      )}
    </li>
  );
}

// ---------------- customer link ----------------
function LinkCard({ view, onError, toast }: { view: MechanicView; onError: (s: string | null) => void; toast: (s: string) => void }) {
  // One primary action per screen: the link becomes the primary action only once something has been sent.
  const ready = view.items.some((i) => i.state !== 'PROPOSED' && i.state !== 'REMOVED');
  const cmd = useCmd();
  const [url, setUrl] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const active = view.link.status === 'active';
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
  return (
    <details className="card" open={!active || url !== null}>
      <summary>
        <h2>
          <Icon name="link" /> Customer link
        </h2>
        <StatusPill tone={active ? 'neutral' : 'muted'} icon={active ? 'link' : 'minus'}>
          {active ? 'Active' : view.link.status === 'revoked' ? 'Revoked' : 'Not created yet'}
        </StatusPill>
      </summary>
      {url && (
        <div className="link-once">
          <p className="hint">Shown once. Let {view.customer_name} scan the code or send the link.</p>
          {qr && <img src={qr} alt="QR code for the customer link" width={200} height={200} />}
          <input readOnly value={url} aria-label="Customer link" onFocus={(e) => e.currentTarget.select()} />
          <div className="actions">
            <button
              type="button"
              className="secondary small"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(url);
                  toast('Link copied');
                } catch {
                  onError('Could not copy. Select the link and copy it.');
                }
              }}
            >
              <Icon name="copy" size={18} />
              <span>Copy link</span>
            </button>
            <a className="button secondary small" href={`https://wa.me/?text=${encodeURIComponent(`Your repair details from the garage: ${url}`)}`} target="_blank" rel="noreferrer noopener">
              <Icon name="share" size={18} />
              <span>Share on WhatsApp</span>
            </a>
          </div>
        </div>
      )}
      {active && !url && <p className="hint">The link was shown when it was created. Create a new one if {view.customer_name} needs it again.</p>}
      <div className="actions">
        <Button variant={active || !ready ? 'secondary' : 'primary'} icon="link" loading={busy} loadingText="Working…" onClick={() => void create()}>
          {active ? 'New link (old one stops working)' : 'Create customer link'}
        </Button>
        {active && (
          <Button variant="secondary" disabled={busy} onClick={() => void revoke()}>
            Revoke link
          </Button>
        )}
      </div>
    </details>
  );
}

// ---------------- case workspace ----------------
function Steps({ current }: { current: 0 | 1 | 2 | 3 | 4 }) {
  const steps = ['Record', 'Check transcript', 'Decide findings', 'Send'];
  return (
    <ol className="steps" aria-label="Steps">
      {steps.map((s, i) => (
        <li key={s} className={i < current ? 'done' : i === current ? 'current' : ''} aria-current={i === current ? 'step' : undefined}>
          <span className="n">{i < current ? <Icon name="check" size={14} /> : i + 1}</span>
          {s}
        </li>
      ))}
    </ol>
  );
}

function CaseScreen({ caseId }: { caseId: string }) {
  const { view, connection, accept, transport, updatedAt, refetch } = useLiveView<MechanicView>(`/api/cases/${caseId}`, `/api/cases/${caseId}/stream`);
  const scenario = useScenario(view?.scenario_id ?? null);
  const [whatsReal, setWhatsReal] = useState(false);
  // B7: தமிழ் + English (default) | தமிழ் | English. Display only: nothing reaches the server.
  const [pref, setPref] = useDisplayPref('mechanic');
  const cmd = useCmd(accept);
  const [card, setCard] = useState<RateCard>([]);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [toastMsg, toast] = useToast();
  const errRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    void api<{ items: RateCardEntry[] }>('GET', '/api/rate-card').then((r) => r.ok && setCard(r.data.items));
  }, []);
  useEffect(() => {
    if (error) errRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [error]);
  if (connection === 'unauthorized') {
    return (
      <>
        <AppBar role="Garage" />
        <main className="page">
          <Banner tone="pending" title="Please sign in again">
            Your garage session has ended. <a href="/garage">Go to sign-in</a>
          </Banner>
        </main>
      </>
    );
  }
  if (connection === 'gone') {
    return (
      <>
        <AppBar role="Garage" />
        <main className="page">
          <EmptyState icon="wrench" title="This case no longer exists">
            <button type="button" className="secondary" onClick={() => navigate('/garage')}>
              Back to cases
            </button>
          </EmptyState>
        </main>
      </>
    );
  }
  if (!view) {
    return (
      <>
        <AppBar role="Garage" />
        <main className="page wide" aria-busy="true">
          <Skeleton lines={5} label="Loading the case" />
        </main>
      </>
    );
  }
  const customer = view.customer_name;
  const drafts = view.items.filter((i) => i.state === 'PROPOSED');
  const activeSel = view.selection?.status === 'ACTIVE' ? view.selection : null;
  const inSel = (id: string) => !!activeSel && (activeSel.items.some((i) => i.item_id === id) || activeSel.deferred.some((d) => d.item_id === id));
  const readOnly = view.integrity === 'BROKEN';
  const pending = view.findings.filter((f) => f.status === 'pending');
  const transcriptOf = (turnId: string) => view.turns.find((t) => t.turn_id === turnId)?.corrected_transcript ?? '';
  const step: 0 | 1 | 2 | 3 | 4 = pending.length > 0 ? 2 : drafts.length > 0 ? 3 : view.items.length === 0 ? 0 : 4;
  const send = async () => {
    setSending(true);
    const done = startTiming('send');
    const r = await cmd('POST', `/api/cases/${caseId}/send`, { item_ids: drafts.map((d) => d.item_id) });
    done();
    setSending(false);
    setError(r.ok ? null : r.message);
  };
  return (
    <AcceptCtx.Provider value={accept}>
      <AppBar role={`Garage · ${view.vehicle_label ?? 'Case'}`}>
        <UpdatedAgo transport={transport} updatedAt={updatedAt} />
        <DisplayToggle side="mechanic" pref={pref} onChange={setPref} />
      </AppBar>
      <DisplayProvider side="mechanic" pref={pref}>
      <main className="page wide">
        <header className="case-head">
          <div className="masthead">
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
            <div className="case-meta">
              <Chip>
                <Icon name="user" size={16} /> {customer} · {view.customer_language === 'hi' ? 'हिन्दी (Hindi)' : 'English'}
              </Chip>
              {connection !== 'live' && (
                <StatusPill tone="pending" icon="refresh">
                  Reconnecting…
                </StatusPill>
              )}
            </div>
          </div>
          {!readOnly && <Steps current={step} />}
        </header>

        {view.mode === 'sample' && !EMBEDDED && <SampleBanner onWhatsReal={() => setWhatsReal((x) => !x)} />}
        {whatsReal && <WhatsReal onClose={() => setWhatsReal(false)} />}
        {readOnly && <ErrorLine text="This case cannot be changed: its record failed verification." />}
        {view.confirmed && (
          <Banner tone="confirmed" title={view.confirmed.en}>
            <p lang="ta">{view.confirmed.ta}</p>
            <ReceiptLink caseId={caseId} label="Open the receipt" />
          </Banner>
        )}
        {!view.confirmed && view.has_receipt && (
          <Banner tone="pending" title={`${customer} has items to confirm again`}>
            <p>The receipt shows the earlier confirmation and the change.</p>
            <ReceiptLink caseId={caseId} label="Open the receipt" />
          </Banner>
        )}
        <div ref={errRef}>
          <ErrorLine text={error} />
        </div>
        {view.questions.some((q) => q.answers.length === 0) && (
          <Banner tone="pending" icon="chat" title={`${customer} asked a question`}>
            <a href="#questions">Answer it in Tamil</a>
          </Banner>
        )}

        <div className="workspace">
          <div>
            {!readOnly && (
              <section className="card">
                <div className="step-head">
                  <span className="step-num">
                    <Icon name="mic" size={16} />
                  </span>
                  <h2>Tell me what you found</h2>
                </div>
                <p className="hint">Speak in Tamil or Tanglish (up to 25 seconds). You will see the transcript and can correct it.</p>
                <TamilComposer
                  caseId={caseId}
                  purpose="findings"
                  sample={scenario ? { clip: scenario.findings, texts: [] } : null}
                  useLabel="Use this transcript"
                  onUse={async (text, draftId) => {
                    const r = await cmd('POST', `/api/cases/${caseId}/turns`, { text, ...(draftId ? { draft_id: draftId } : {}) });
                    setError(r.ok ? null : r.message);
                    return r.ok;
                  }}
                />
                {view.turns.length > 0 && (
                  <ul className="plain-list turns" aria-label="Saved transcripts">
                    {view.turns.map((t) => (
                      <li key={t.turn_id}>
                        <span className="chips">
                          <Chip kind="said">{t.input === 'stt' ? 'Selvam said (transcript)' : 'Selvam typed'}</Chip>
                          {t.provenance
                            .filter((p) => p.stage === 'stt')
                            .map((p, i) => (
                              <ProvChip key={i} p={p} />
                            ))}
                        </span>
                        <p lang="ta" className="hint">
                          {t.corrected_transcript}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}

            {pending.length > 0 && (
              <section className="card attention">
                <div className="step-head">
                  <span className="step-num">
                    <Icon name="flag" size={16} />
                  </span>
                  <h2>Decide each finding</h2>
                  <StatusPill tone="pending">{pending.length} to decide</StatusPill>
                </div>
                <ul className="plain-list">
                  {pending.map((f) => (
                    <FindingCard key={f.finding_id} caseId={caseId} f={f} transcript={transcriptOf(f.turn_id)} card={card} onError={setError} />
                  ))}
                </ul>
              </section>
            )}

            <section className="card">
              <div className="step-head">
                <span className="step-num">
                  <Icon name="tag" size={16} />
                </span>
                <h2>Items for {customer}</h2>
                <ComputedChip />
              </div>
              {view.items.length === 0 ? (
                <EmptyState icon="wrench" title="No items yet">
                  Record your findings above, or add an item by tap.
                </EmptyState>
              ) : (
                <ul className="plain-list">
                  {view.items.map((i) => (
                    <ItemCard key={`${i.item_id}-${i.version}`} caseId={caseId} item={i} inSelection={inSel(i.item_id)} customer={customer} onError={setError} />
                  ))}
                </ul>
              )}
              {view.unresolved > 0 && (
                <p className="status status-pending">
                  <Icon name="alert" size={18} className="status-icon" />
                  <span>Decide the {view.unresolved} finding(s) above before sending.</span>
                </p>
              )}
              {drafts.length > 0 && (
                <div className="sticky-bar">
                  <button type="button" className="primary" disabled={sending || readOnly || view.unresolved > 0} onClick={() => void send()} data-action="send">
                    {sending ? <span className="spinner" aria-hidden="true" /> : <Icon name="arrow-right" />}
                    <span>{sending ? 'Translating and sending…' : `Send ${drafts.length} to ${customer}`}</span>
                  </button>
                </div>
              )}
            </section>

            {!readOnly && <AddFinding caseId={caseId} card={card} onError={setError} />}
          </div>

          <div>
            {!readOnly && <LinkCard view={view} onError={setError} toast={toast} />}

            <section className="card" id="questions">
              <h2>
                <Icon name="chat" /> Questions from {customer}
              </h2>
              {view.questions.length === 0 ? (
                <p className="hint">No questions yet. They appear here, translated into Tamil.</p>
              ) : (
                <ul className="plain-list">
                  {view.questions.map((q) => (
                    <QuestionCard key={q.question_id} caseId={caseId} q={q} customer={customer} onError={setError} sample={scenario ? { clip: scenario.answer?.kind === 'clip' ? scenario.answer : null, texts: scenario.texts } : null} />
                  ))}
                </ul>
              )}
            </section>

            <section className="card">
              <h2>
                <Icon name="check" /> Authorised work <ComputedChip />
              </h2>
              {view.summary.lines.length === 0 ? (
                <p className="hint">Nothing confirmed yet. Only {customer}'s tap on Confirm authorises work.</p>
              ) : (
                <ul className="plain-list">
                  {view.summary.lines.map((l) => (
                    <li key={l.item_id} className="line">
                      <span>
                        {l.label_en}
                        {l.qty > 1 ? ` ×${l.qty}` : ''}
                      </span>
                      <strong className="num">{l.price_display}</strong>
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
                        <span>
                          <Icon name="alert" size={16} /> {l.label_en}
                        </span>
                        <span className="num">{l.price_display}</span>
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
                        <span className="num">{l.price_display}</span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </section>

            <details className="card">
              <summary>
                <h2>What {customer} sees on the phone</h2>
              </summary>
              {view.customer_sees.text && (
                <p lang={view.customer_language} className="template">
                  {view.customer_sees.text}
                </p>
              )}
              <p className="twin">{view.customer_sees.en}</p>
            </details>

            <details className="card">
              <summary>
                <h2>Conversation record</h2>
              </summary>
              <p className="hint">
                <ComputedChip /> Every entry is hash-chained in this case's record.
              </p>
              <ol className="feed" reversed>
                {[...view.feed].reverse().map((f) => (
                  <li key={f.seq}>
                    <span className="chips">
                      {f.chips.map((c) => (
                        <Chip key={c} kind={c.startsWith('Machine') ? 'machine' : 'neutral'}>
                          {c}
                        </Chip>
                      ))}
                    </span>{' '}
                    {f.text} <time className="muted">{new Date(f.at).toLocaleTimeString()}</time>
                    {f.detail && <span className="twin">{f.detail}</span>}
                  </li>
                ))}
              </ol>
            </details>

            {view.speech === 'paused' && (
              <p className="status status-pending" data-speech="paused">
                <Icon name="alert" size={18} className="status-icon" />
                <span>Live speech is paused on this server.</span>
              </p>
            )}

            <details className="card">
              <summary>
                <h2>Delete case</h2>
              </summary>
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
            </details>
          </div>
        </div>
        {connection === 'reconnecting' && (
          <p className="hint">
            <button type="button" className="link-inline" onClick={() => void refetch()}>
              Refresh now
            </button>
          </p>
        )}
        <Toast message={toastMsg} />
        <DebugOverlay />
      </main>
      </DisplayProvider>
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
        <Icon name="receipt" size={18} /> {label}
      </a>
    </p>
  );
}

/** B4: the receipt for the garage: English with Tamil item names, same actions as the customer. */
function GarageReceipt({ caseId }: { caseId: string }) {
  const { view, connection } = useLiveView<MechanicView>(`/api/cases/${caseId}`, `/api/cases/${caseId}/stream`);
  const back = () => navigate(`/garage/case/${caseId}`);
  return (
    <>
      <AppBar role="Garage · Receipt" />
      <main className="page doc">
        <h1 className="sr-only">Receipt</h1>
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
        {connection === 'unauthorized' ? (
          <Banner tone="pending" title="Please sign in again">
            <a href="/garage">Go to sign-in</a>
          </Banner>
        ) : !view ? (
          <Skeleton lines={6} label="Loading the receipt" />
        ) : (
          <ReceiptLoader url={`/api/cases/${caseId}/receipt`} downloadUrl={`/api/cases/${caseId}/receipt.json`} primary="en" extraName="ta" revision={view.revision} onBack={back} />
        )}
      </main>
    </>
  );
}

export function GarageApp({ path }: { path: string }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = () => void api<Status>('GET', '/api/garage/status').then((r) => (r.ok ? (setStatus(r.data), setError(null)) : setError('Could not reach the Greenlight server.')));
  useEffect(load, []);
  if (error)
    return (
      <>
        <AppBar role="Garage" />
        <main className="page">
          <ErrorLine text={error} onRetry={load} />
        </main>
      </>
    );
  if (!status)
    return (
      <>
        <AppBar role="Garage" />
        <main className="page" aria-busy="true">
          <Skeleton lines={3} />
        </main>
      </>
    );
  if (!status.configured) {
    return (
      <>
        <AppBar role="Garage" />
        <main className="page">
          <Banner tone="error" title="The garage is locked">
            A speech key is set but GARAGE_PASSCODE is not. Set a passcode in .env and restart.
          </Banner>
        </main>
      </>
    );
  }
  if (status.login_required && !status.logged_in) return <Login onDone={load} />;
  const rc = /^\/garage\/case\/([A-Za-z0-9_-]+)\/receipt$/.exec(path);
  if (rc) return <GarageReceipt caseId={rc[1]!} />;
  const m = /^\/garage\/case\/([A-Za-z0-9_-]+)$/.exec(path);
  // B6: this browser holds a sample session (scoped to one sample case): offer to go back to it or leave it.
  if (!m && status.sample_case) {
    const sampleCase = status.sample_case;
    return (
      <>
        <AppBar role="Garage" />
        <main className="page">
          <Banner tone="pending" title="This browser is in a sample">
            <p>The garage list is not open to a sample session. Go back to the sample, or leave it to open the garage.</p>
            <div className="actions">
              <button type="button" className="secondary" onClick={() => navigate(`/sample/run/${sampleCase}`)}>
                Back to the sample
              </button>
              <button
                type="button"
                className="secondary"
                data-action="leave-sample"
                onClick={async () => {
                  await leaveSample();
                  load();
                }}
              >
                Leave the sample
              </button>
            </div>
          </Banner>
        </main>
      </>
    );
  }
  return m ? <CaseScreen caseId={m[1]!} /> : <CaseList />;
}
