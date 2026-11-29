// Deepak's experience (FR-C1..C12). One screen at a time; Hindi-first with an English UI toggle that never changes
// the case language, the selection or the audio (A1). Nothing here can approve except the Confirm control: speech
// only fills in what the screen proposes, and every change needs a tap (GL-2, DEC-20).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { formatRupees } from '../../../src/render/numbers.ts';
import type { CustomerItemView, CustomerView } from '../../../server/view-types.ts';
import { AudioButton } from '../lib/AudioButton.tsx';
import { api, command, newCommandId } from '../lib/api.ts';
import { DebugOverlay, startTiming } from '../lib/debug.tsx';
import { useLiveView, type Connection } from '../lib/live.ts';
import type { UiLocale } from '../lib/locale.ts';
import { DisplayProvider, DisplayToggle, GlossBlock, useDisplayPref, useShowEn } from '../ui/bilingual.tsx';
import { fmtSeconds, MAX_RECORD_MS, useRecorder, type Recording, type RecorderError } from '../lib/recorder.ts';
import { ReceiptLoader } from '../receipt/ReceiptLoader.tsx';
import { RECEIPT_TEXT } from '../../../src/render/receipt.ts';
import { Icon } from '../ui/Icon.tsx';
import { AppBar, Banner, Chip, EmptyState, MicButton, Skeleton, Stepper, UpdatedAgo } from '../ui/components.tsx';
import type { Provenance } from '../../../src/engine/provenance.ts';
import { provenanceView, type ProvenanceView } from '../../../src/render/provenance-label.ts';
import { clipRecording, useScenario, type ScenarioSummary } from '../lib/sample.ts';
import { AudioChip, ComputedChip, ProvChip, SampleAudioNote, SampleBanner, WhatsReal } from '../ui/Provenance.tsx';
import { Banners } from './Banners.tsx';
import { ConfirmButton } from './ConfirmButton.tsx';
import { both, t, type StringKey } from './strings.ts';

type Step = 'items' | 'budget' | 'choose' | 'review' | 'done' | 'receipt';

function Bi({ hi, en, locale, className }: { hi: string; en: string; locale: UiLocale; className?: string }) {
  // B7: the English twin follows the display preference (both or English); in English-only CSS hides the Hindi.
  const showEn = useShowEn() || locale === 'en';
  return (
    <span className={className}>
      <span lang="hi" className="bi-native-twin">
        {hi}
      </span>
      {showEn && (
        <span className="twin" lang="en">
          {en}
        </span>
      )}
    </span>
  );
}

function L({ k, locale }: { k: StringKey; locale: UiLocale }) {
  // B7: Hindi with its English beneath (both), Hindi only, or English only (CSS hides the Hindi half).
  return <Bi hi={t(k, 'hi')} en={t(k, 'en')} locale={locale} />;
}

const audioLabels = (locale: UiLocale, listenKey: StringKey = 'listen') => ({
  listen: t(listenKey, locale),
  loading: t('loadingAudio', locale),
  pause: t('pause', locale),
  resume: t('resume', locale),
  again: t('again', locale),
  retry: t('retryAudio', locale),
});

const STEPS = ['stepFindings', 'stepAsk', 'stepChoose', 'stepReview', 'stepDone'] as const;
/** B5: where the customer is (Findings > Ask > Choose > Review > Confirmed). */
export function stepIndex(step: Step, view: CustomerView): number {
  if (step === 'done' || step === 'receipt') return 4;
  if (step === 'review') return 3;
  if (step === 'choose' || step === 'budget') return 2;
  return view.questions.length > 0 ? 1 : 0;
}

/** Which screen the server state forces, if any. */
export function autoStep(view: CustomerView): Step | null {
  const sel = view.selection;
  const reauth = view.items.some((i) => i.state === 'REAUTH_REQUIRED');
  if (sel?.status === 'ACTIVE') return 'review';
  if (sel?.status === 'STALE' || reauth) return 'choose';
  if (sel?.status === 'CONFIRMED') return 'done';
  return null;
}

function StateBadge({ item, locale }: { item: CustomerItemView; locale: UiLocale }) {
  const map: Partial<Record<CustomerItemView['state'], StringKey>> = { APPROVED: 'approved', DEFERRED: 'deferred', DECLINED: 'declined', REAUTH_REQUIRED: 'needsReconfirm' };
  const k = map[item.state];
  if (!k) return null;
  const icon = item.state === 'APPROVED' ? 'check' : item.state === 'REAUTH_REQUIRED' ? 'alert' : 'clock';
  return (
    <span className={`badge badge-${item.state.toLowerCase()}`}>
      <Icon name={icon} size={16} />
      {t(k, locale)}
    </span>
  );
}

function ItemRow({ item, locale, children, showReason = false, sample = false }: { item: CustomerItemView; locale: UiLocale; children?: React.ReactNode; showReason?: boolean; sample?: boolean }) {
  const showEn = useShowEn();
  return (
    <li className="item-row" data-item={item.item_id}>
      {children}
      <div className="item-main">
        <div className="item-top">
          <Bi hi={item.label} en={item.label_en} locale={locale} className="item-label" />
          <div className="item-price">
            <strong>{item.price_display}</strong>
            {item.previous_price_display && (
              <span className="was">
                {t('wasPrice', locale)} <s>{item.previous_price_display}</s>
              </span>
            )}
          </div>
        </div>
        <span className="chips">
          {item.urgency_chip && <Chip kind="urgent">{locale === 'en' ? item.urgency_chip.en : item.urgency_chip.text}</Chip>}
          <Chip kind="rate">{t('chipRateCard', locale)}</Chip>
          <StateBadge item={item} locale={locale} />
        </span>
        {showReason && item.reason && (
          <div className="reason">
            <span className="chips">
              <Chip kind="machine">{locale === 'en' ? item.reason.chip.en : item.reason.chip.text}</Chip>
              <ProvChip p={item.reason.provenance} />
            </span>
            <GlossBlock text={item.reason.text} lang="hi" gloss={item.reason.gloss} retryUrl="/api/me/gloss/retry" />
          </div>
        )}
        {showReason && showEn && (
          <span className="twin" lang="en">
            {item.line_en}
          </span>
        )}
        {showReason && item.has_audio && (
          <span className="audio-with-chip">
            <AudioButton src={`/api/me/audio/item/${encodeURIComponent(item.item_id)}`} labels={audioLabels(locale, 'listenHindi')} failText={t('audioFailed', locale)} className="secondary small" />
            <AudioChip sample={sample} />
          </span>
        )}
        {showReason && !item.has_audio && sample && <SampleAudioNote text={item.reason ? `${item.label}। ${item.reason.text}` : item.label} />}
      </div>
    </li>
  );
}

// ---------------- speaking: "What I heard" (FR-C4, FR-C6, FR-C8) ----------------
type Intent =
  | { kind: 'budget'; amount_paise: number; amount_display: string }
  | { kind: 'selection'; item_ids: string[]; deferred_item_ids: string[]; labels: string[]; labels_en: string[]; deferred_labels: string[]; deferred_labels_en: string[] }
  | { kind: 'question' }
  | { kind: 'confirm_like' }
  | { kind: 'unclear'; reason: string };

const recorderMessage: Record<RecorderError, StringKey> = { insecure: 'micInsecure', unsupported: 'micUnsupported', permission: 'micPermission', no_mic: 'micUnsupported', busy: 'speechError', too_large: 'tooLarge', failed: 'speechError' };
const serverMessage = (code: string): StringKey => (code === 'UNSUPPORTED_LANGUAGE' ? 'unsupported' : code === 'NOTHING_HEARD' ? 'nothingHeard' : code === 'PROVIDER_CAP' ? 'speechPaused' : code === 'NEEDS_KEY' ? 'needsKey' : 'speechError');
const EMBEDDED = typeof window !== 'undefined' && window.location.pathname.startsWith('/sample/');

export function SpeakPanel({ locale, onSelection, onBudget, sampleLines = null }: { locale: UiLocale; onSelection: (ids: string[], deferred: string[]) => void; onBudget: (paise: number) => Promise<void>; sampleLines?: ScenarioSummary['customer_lines'] | null }) {
  const [heard, setHeard] = useState<{ text: string; draft: string | null; intent: Intent; prov?: ProvenanceView[] } | null>(null);
  const [busy, setBusy] = useState<StringKey | null>(null);
  const [message, setMessage] = useState<StringKey | null>(null);
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState('');
  const lastUpload = useRef<Recording | null>(null);

  const upload = useCallback(async (r: Recording) => {
    lastUpload.current = r;
    setBusy('understanding');
    setMessage(r.capped ? 'capped' : null);
    const commandId = newCommandId();
    try {
      const res = await fetch('/api/me/turns/audio', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': r.mime, 'X-Command-Id': commandId, 'X-Duration-Ms': String(r.durationMs) }, body: r.blob });
      const json = (await res.json().catch(() => ({}))) as { transcript?: string; intent?: Intent; code?: string; provenance?: Provenance[] };
      if (!res.ok) setMessage(serverMessage(json.code ?? ''));
      else setHeard({ text: json.transcript ?? '', draft: commandId, intent: json.intent ?? { kind: 'unclear', reason: 'empty' }, prov: (json.provenance ?? []).map(provenanceView) });
    } catch {
      setMessage('speechError');
    }
    setBusy(null);
  }, []);
  // B6 Sample mode: a recorded line goes through the same upload path when its audio is here, otherwise the server
  // looks its recorded transcript up by the clip's audio hash. Either way the customer still reviews it.
  const useLine = async (line: ScenarioSummary['customer_lines'][number]) => {
    const rec = await clipRecording(line);
    if (rec) return upload(rec);
    setBusy('understanding');
    setMessage(null);
    const commandId = newCommandId();
    const r = await api<{ transcript: string; intent: Intent; provenance: Provenance[] }>('POST', '/api/me/sample/line', { line_id: line.line_id, command_id: commandId });
    setBusy(null);
    if (r.ok) setHeard({ text: r.data.transcript, draft: commandId, intent: r.data.intent, prov: r.data.provenance.map(provenanceView) });
    else setMessage(serverMessage(r.code));
  };
  const rec = useRecorder((r) => void upload(r));

  // Re-read the intent when the customer edits the text (no state change, no command).
  const reparse = useCallback(async (text: string, draft: string | null) => {
    const r = await api<{ intent: Intent }>('POST', '/api/me/understand', { text });
    if (r.ok) setHeard({ text, draft, intent: r.data.intent });
  }, []);
  useEffect(() => {
    if (!heard) return;
    const h = heard;
    const timer = window.setTimeout(() => void reparse(h.text, h.draft), 450);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [heard?.text]);

  const send = async () => {
    if (!heard) return;
    setBusy('sending');
    const r = await command('POST', '/api/me/questions', { text: heard.text, ...(heard.draft ? { draft_id: heard.draft } : {}) });
    setBusy(null);
    if (r.ok) setHeard(null);
    else setMessage('error');
  };

  const recording = rec.state.kind === 'recording';
  const intent = heard?.intent;
  return (
    <section className="card speak" aria-labelledby="speak-title">
      <h2 id="speak-title">
        <L k="speakTitle" locale={locale} />
      </h2>
      <p className="hint">{t('speakHelp', locale)}</p>
      <MicButton
        recording={recording}
        elapsedMs={rec.state.kind === 'recording' ? rec.state.elapsedMs : 0}
        maxMs={MAX_RECORD_MS}
        busy={busy !== null}
        disabled={rec.state.kind === 'requesting' || busy !== null}
        label={<span lang={locale}>{t('mic', locale)}</span>}
        stopLabel={<span lang={locale}>{`${t('stop', locale)} · ${fmtSeconds(rec.state.kind === 'recording' ? rec.state.elapsedMs : 0)} / ${fmtSeconds(MAX_RECORD_MS)}`}</span>}
        busyLabel={busy ? <span lang={locale}>{t(busy, locale)}</span> : undefined}
        onClick={() => (recording ? rec.stop() : void rec.start())}
      />
      <p className="hint" style={{ textAlign: 'center' }}>
        <Icon name="lock" size={16} /> {t('noSpeechApproves', locale)}
      </p>
      {sampleLines && sampleLines.length > 0 && !heard && (
        <div className="sample-sources" data-sample-sources="customer">
          <p className="hint">Sample: use a recorded line (synthetic customer voice)</p>
          {sampleLines.map((l) => (
            <button key={l.line_id} type="button" className="secondary small" disabled={busy !== null} onClick={() => void useLine(l)} data-sample-line={l.line_id}>
              <Icon name="history" size={16} />
              <span lang="hi">{l.text_hi}</span>
            </button>
          ))}
        </div>
      )}
      {rec.state.kind === 'error' && (
        <p className="status status-stale" role="alert">
          {t(recorderMessage[rec.state.error], locale)}
        </p>
      )}
      {message && (
        <p className={`status ${message === 'capped' ? 'status-pending' : 'status-stale'}`} role="alert">
          {t(message, locale)}
          {message !== 'capped' && lastUpload.current && (
            <button type="button" className="link-inline" onClick={() => lastUpload.current && void upload(lastUpload.current)}>
              {t('retryAudio', locale)}
            </button>
          )}
        </p>
      )}
      {!typing && !heard && (
        <button type="button" className="link-inline" style={{ alignSelf: 'center' }} onClick={() => setTyping(true)}>
          {t('typeInstead', locale)}
        </button>
      )}
      {typing && !heard && (
        <div className="field">
          <label>
            <span className="sr-only">{t('yourText', locale)}</span>
            <textarea lang="hi" value={typed} onChange={(e) => setTyped(e.target.value)} rows={2} placeholder={t('yourText', locale)} />
          </label>
          <button type="button" className="secondary" disabled={!typed.trim()} onClick={() => void reparse(typed.trim(), null)}>
            {t('next', locale)}
          </button>
        </div>
      )}
      {heard && (
        <div className="heard" data-intent={intent?.kind}>
          <h3>
            <L k="whatIHeard" locale={locale} />
          </h3>
          {(heard.prov?.length ?? 0) > 0 && (
            <span className="chips">
              {heard.prov!.filter((p) => p.stage === 'stt').map((p, i) => (
                <ProvChip key={i} p={p} />
              ))}
            </span>
          )}
          <textarea lang="hi" value={heard.text} onChange={(e) => setHeard({ ...heard, text: e.target.value })} rows={2} aria-label={t('whatIHeard', locale)} />
          {intent?.kind === 'question' && (
            <button type="button" className="primary" disabled={busy !== null || !heard.text.trim()} onClick={() => void send()} data-action="send-question">
              {busy === 'sending' ? t('sending', locale) : t('sendQuestion', locale)}
            </button>
          )}
          {intent?.kind === 'budget' && (
            <button
              type="button"
              className="primary"
              data-action="set-budget"
              onClick={async () => {
                await onBudget(intent.amount_paise);
                setHeard(null);
              }}
            >
              {t('setBudgetTo', locale)} {intent.amount_display}
            </button>
          )}
          {intent?.kind === 'selection' && (
            <button
              type="button"
              className="primary"
              data-action="review-these"
              onClick={() => {
                onSelection(intent.item_ids, intent.deferred_item_ids);
                setHeard(null);
              }}
            >
              {t('reviewThese', locale)}: {(locale === 'en' ? intent.labels_en : intent.labels).join(' + ')}
              {intent.deferred_labels.length > 0 && `, ${(locale === 'en' ? intent.deferred_labels_en : intent.deferred_labels).join(' + ')} ${t('later', locale)}`}
            </button>
          )}
          {intent?.kind === 'confirm_like' && <p className="status status-pending">{t('tapToConfirm', locale)}</p>}
          {intent?.kind === 'unclear' && <p className="status status-pending">{t('unclear', locale)}</p>}
          {/* B6: whatever the rules read it as, Deepak can still send his words to Selvam as a question (no state change). */}
          {intent && intent.kind !== 'question' && (
            <button type="button" className="secondary" disabled={busy !== null || !heard.text.trim()} onClick={() => void send()} data-action="send-question">
              {busy === 'sending' ? t('sending', locale) : t('sendAsQuestion', locale)}
            </button>
          )}
          <button
            type="button"
            className="secondary"
            onClick={() => {
              setHeard(null);
              void rec.start();
            }}
          >
            {t('recordAgain', locale)}
          </button>
        </div>
      )}
    </section>
  );
}

function Questions({ view, locale }: { view: CustomerView; locale: UiLocale }) {
  if (view.questions.length === 0) return null;
  return (
    <section className="card" aria-labelledby="q-title">
      <h2 id="q-title">
        <L k="questionsTitle" locale={locale} />
      </h2>
      <ul className="plain-list">
        {view.questions.map((q) => (
          <li key={q.question_id} className="qa">
            <GlossBlock text={q.text} lang="hi" gloss={q.gloss} retryUrl="/api/me/gloss/retry" className="q-text" />
            {q.provenance.length > 0 && (
              <span className="chips">
                {q.provenance.map((p, i) => (
                  <ProvChip key={i} p={p} />
                ))}
              </span>
            )}
            {q.status === 'waiting' && (
              <p className="hint" role="status">
                <span className="spinner" aria-hidden="true" /> {t('waitingSelvam', locale)}
              </p>
            )}
            {q.answers.map((a) => (
              <div key={a.answer_id} className="answer">
                <span className="chips">
                  <Chip kind="machine">{locale === 'en' ? a.label.en : a.label.text}</Chip>
                  <ProvChip p={a.provenance} />
                </span>
                <GlossBlock text={a.text} lang="hi" gloss={a.gloss} retryUrl="/api/me/gloss/retry" />
                {a.has_audio && (
                  <span className="audio-with-chip">
                    <AudioButton src={`/api/me/audio/answer/${encodeURIComponent(a.answer_id)}`} labels={audioLabels(locale)} failText={t('audioFailed', locale)} className="secondary small" />
                    <AudioChip sample={view.mode === 'sample'} />
                  </span>
                )}
                {!a.has_audio && view.mode === 'sample' && <SampleAudioNote text={a.text} />}
              </div>
            ))}
          </li>
        ))}
      </ul>
    </section>
  );
}

function ItemsScreen({ view, locale, go, speak }: { view: CustomerView; locale: UiLocale; go: (s: Step) => void; speak: React.ReactNode }) {
  const showEn = useShowEn();
  if (view.items.length === 0)
    return (
      <EmptyState icon="wrench" title={<span lang="hi">{t('waiting', 'hi')}</span>}>
        {showEn && <span lang="en">{t('waiting', 'en')}</span>}
      </EmptyState>
    );
  return (
    <section className="screen">
      <h2>
        <L k="fromSelvam" locale={locale} />
      </h2>
      <ul className="item-list">
        {view.items.map((i) => (
          <ItemRow key={`${i.item_id}-${i.version}`} item={i} locale={locale} showReason sample={view.mode === 'sample'} />
        ))}
      </ul>
      {speak}
      <Questions view={view} locale={locale} />
      <div className="action-bar">
        <button type="button" className="primary" onClick={() => go('choose')} data-action="choose">
          <L k="chooseWork" locale={locale} />
        </button>
        <button type="button" className="secondary" onClick={() => go('budget')} data-action="budget">
          <L k="setBudget" locale={locale} />
        </button>
      </div>
    </section>
  );
}

function BudgetScreen({ view, locale, go, onPreset, setBudget }: { view: CustomerView; locale: UiLocale; go: (s: Step) => void; onPreset: (ids: readonly string[]) => void; setBudget: (paise: number) => Promise<boolean> }) {
  const [rupees, setRupees] = useState(view.budget_paise !== null ? String(view.budget_paise / 100) : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async (value: number) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const ok = await setBudget(Math.round(value * 100));
    setBusy(false);
    if (!ok) setError(t('error', locale));
  };
  const parsed = Number(rupees);
  const valid = rupees.trim() !== '' && Number.isInteger(parsed) && parsed >= 0 && parsed <= 99999;
  return (
    <section className="screen">
      <button type="button" className="link-back" onClick={() => go('items')}>
        {t('back', locale)}
      </button>
      <h2>
        <L k="budgetTitle" locale={locale} />
      </h2>
      <label className="money-input">
        <span>₹</span>
        <input inputMode="numeric" pattern="[0-9]*" value={rupees} onChange={(e) => setRupees(e.target.value.replace(/[^0-9]/g, ''))} aria-label={t('budgetHelp', locale)} placeholder="700" />
      </label>
      <div className="quick-chips">
        {[500, 700, 1000].map((v) => (
          <button
            key={v}
            type="button"
            className="chip-button"
            disabled={busy}
            onClick={() => {
              setRupees(String(v));
              void save(v);
            }}
          >
            {formatRupees(v * 100)}
          </button>
        ))}
      </div>
      {error && <p className="status status-stale">{error}</p>}
      {view.budget && (
        <p className="template">
          <Bi hi={view.budget.text} en={view.budget.en} locale={locale} />
        </p>
      )}
      {view.options.kind === 'options' && (
        <>
          <h3>
            <L k="options" locale={locale} /> <ComputedChip />
          </h3>
          {view.options.options.length === 0 && <p className="hint">{t('noOptions', locale)}</p>}
          <ul className="option-list">
            {view.options.options.map((o) => (
              <li key={o.item_ids.join('+')}>
                <button type="button" className="option-card" onClick={() => onPreset(o.item_ids)} data-option={o.item_ids.length}>
                  <Bi hi={o.labels.join(' + ')} en={o.labels_en.join(' + ')} locale={locale} />
                  <strong>{o.total_display}</strong>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {view.options.kind === 'narrow_first' && <p className="hint">{t('narrow', locale)}</p>}
      <div className="action-bar">
        <button type="button" className="primary" disabled={!valid || busy} aria-busy={busy} onClick={() => void save(parsed)}>
          {busy ? <span className="spinner" aria-hidden="true" /> : null}
          {busy ? t('saving', locale) : t('saveBudget', locale)}
        </button>
        <button type="button" className="secondary" onClick={() => go('choose')} data-action="choose">
          <L k="chooseWork" locale={locale} />
        </button>
      </div>
    </section>
  );
}

function ChooseScreen({ view, locale, preset, go, review }: { view: CustomerView; locale: UiLocale; preset: { ids: readonly string[]; deferred: readonly string[]; from: 'speech' | 'option' } | null; go: (s: Step) => void; review: (ids: string[], deferred: string[], basis: 'taps' | 'speech') => void }) {
  const selectable = view.items.filter((i) => i.selectable);
  const others = view.items.filter((i) => !i.selectable);
  const [picked, setPicked] = useState<Set<string>>(() => new Set(preset?.ids ?? selectable.map((i) => i.item_id).filter((id) => view.selection?.items.some((s) => s.item_id === id))));
  const [later, setLater] = useState<Set<string>>(() => new Set(preset?.deferred ?? []));
  const total = selectable.filter((i) => picked.has(i.item_id)).reduce((s, i) => s + i.price_paise, 0);
  const over = view.budget_paise !== null && total > view.budget_paise;
  const toggle = (set: Set<string>, id: string) => {
    const n = new Set(set);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  };
  return (
    <section className="screen">
      <button type="button" className="link-back" onClick={() => go('items')}>
        {t('back', locale)}
      </button>
      <h2>
        <L k="chooseTitle" locale={locale} />
      </h2>
      <ul className="item-list">
        {selectable.map((i) => (
          <ItemRow key={i.item_id} item={i} locale={locale}>
            <label className="check">
              <input type="checkbox" checked={picked.has(i.item_id)} onChange={() => setPicked((p) => toggle(p, i.item_id))} />
              <span className="sr-only">{i.label_en}</span>
            </label>
            {!picked.has(i.item_id) && (
              <button type="button" className={`later-toggle${later.has(i.item_id) ? ' on' : ''}`} aria-pressed={later.has(i.item_id)} onClick={() => setLater((p) => toggle(p, i.item_id))}>
                {t('later', locale)}
              </button>
            )}
          </ItemRow>
        ))}
        {others.map((i) => (
          <ItemRow key={i.item_id} item={i} locale={locale} />
        ))}
      </ul>
      {over && <p className="status status-pending">{t('overBudget', locale)}</p>}
      <div className="action-bar">
        <p className="running-total">
          <L k="runningTotal" locale={locale} />: <strong>{formatRupees(total)}</strong>
        </p>
        <button
          type="button"
          className="primary"
          disabled={picked.size === 0}
          data-action="review"
          onClick={() => review(selectable.filter((i) => picked.has(i.item_id)).map((i) => i.item_id), selectable.filter((i) => !picked.has(i.item_id) && later.has(i.item_id)).map((i) => i.item_id), preset?.from === 'speech' ? 'speech' : 'taps')}
        >
          <L k="review" locale={locale} />
        </button>
      </div>
    </section>
  );
}

export function ReviewScreen({ view, locale, connection, onConfirm, busy, onChange, pending = false }: { view: CustomerView; locale: UiLocale; connection: Connection; onConfirm: (id: string, total: number) => void; busy: boolean; onChange: () => void; pending?: boolean }) {
  const showEn = useShowEn() || locale === 'en';
  const sel = pending ? null : view.selection;
  const active = sel?.status === 'ACTIVE' ? sel : null;
  const readyTimer = useRef<(() => void) | null>(null);
  useEffect(() => {
    readyTimer.current = active ? startTiming('audio ready (read-back, from review)') : null;
  }, [active?.selection_id]);
  return (
    <section className="screen review">
      <h2>
        <L k="reviewTitle" locale={locale} />
      </h2>
      {!sel ? (
        <p className="card hint" role="status" aria-busy="true">
          <span className="spinner" aria-hidden="true" /> {t('preparingReview', locale)}
        </p>
      ) : (
        <>
          <p className="template readback">
            <Bi hi={sel.readback.text} en={sel.readback.en} locale={locale} />
          </p>
          <p className="running-total">
            <span>{t('total', locale)}</span>
            <strong>{formatRupees(sel.total_paise)}</strong>
          </p>
          <span className="chips">
            <Chip kind="rate">{t('chipRateCard', locale)}</Chip>
            <ComputedChip />
          </span>
          {sel.has_audio ? (
            <span className="audio-with-chip">
              <AudioButton src={`/api/me/selection/${encodeURIComponent(sel.selection_id)}/audio`} prefetch labels={audioLabels(locale)} failText={t('audioFailed', locale)} onPlaying={() => readyTimer.current?.()} />
              <AudioChip sample={view.mode === 'sample'} />
            </span>
          ) : view.mode === 'sample' ? (
            <SampleAudioNote text={sel.readback.text} />
          ) : (
            <p className="hint">{view.speech === 'paused' ? t('speechPaused', locale) : t('audioUnavailable', locale)}</p>
          )}
          <ul className="item-list compact">
            {sel.items.map((i) => (
              <li key={i.item_id} className="item-row">
                <Bi hi={i.label} en={i.label_en} locale={locale} className="item-label" />
                <strong>{i.price_display}</strong>
              </li>
            ))}
            {sel.deferred.map((d) => (
              <li key={d.item_id} className="item-row muted">
                <Bi hi={d.label} en={d.label_en} locale={locale} className="item-label" />
                <span>{t('later', locale)}</span>
              </li>
            ))}
          </ul>
          {sel.over_budget && <p className="status status-pending">{t('overBudget', locale)}</p>}
          <button type="button" className="secondary" onClick={onChange}>
            <L k="change" locale={locale} />
          </button>
        </>
      )}
      <div className="confirm-bar">
        <p className="neutral-line">
          <span lang="hi">{sel ? sel.review_line.text : view.texts.review_selection.text}</span>
          {showEn && (
            <span className="twin" lang="en">
              {sel ? sel.review_line.en : view.texts.review_selection.en}
            </span>
          )}
        </p>
        <ConfirmButton selection={sel} connection={connection} busy={busy} pending={pending} onConfirm={onConfirm} />
      </div>
    </section>
  );
}

function DoneScreen({ view, locale, go }: { view: CustomerView; locale: UiLocale; go: (s: Step) => void }) {
  return (
    <section className="screen">
      <h2>
        <L k="doneTitle" locale={locale} />
      </h2>
      <Banner tone="confirmed" title={view.confirmed_notice ? <Bi hi={view.confirmed_notice.text} en={view.confirmed_notice.en} locale={locale} /> : <Bi {...both('chipConfirmed')} locale={locale} />}>
        <span className="status status-confirmed">
          <Bi {...both('selvamSees')} locale={locale} />
        </span>
      </Banner>
      <span className="chips">
        <Chip kind="confirmed">{t('chipConfirmed', locale)}</Chip>
        <ComputedChip />
      </span>
      <ul className="item-list compact">
        {view.summary.lines.map((l) => (
          <li key={l.item_id} className="item-row">
            <Bi hi={l.label} en={l.label_en} locale={locale} className="item-label" />
            <strong>{l.price_display}</strong>
          </li>
        ))}
      </ul>
      <p className="running-total">
        {t('total', locale)}: <strong>{view.summary.total_display}</strong>
      </p>
      {view.summary.later.length > 0 && (
        <>
          <h3>
            <L k="laterTitle" locale={locale} />
          </h3>
          <ul className="item-list compact">
            {view.summary.later.map((l) => (
              <li key={l.item_id} className="item-row muted">
                <Bi hi={l.label} en={l.label_en} locale={locale} className="item-label" />
                <span>{l.price_display}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {view.has_receipt && (
        <button type="button" className="primary" data-action="open-receipt" onClick={() => go('receipt')}>
          <Icon name="receipt" />
          <Bi hi={RECEIPT_TEXT.hi.receipt} en={RECEIPT_TEXT.en.receipt} locale={locale} />
        </button>
      )}
      <Questions view={view} locale={locale} />
      <div className="action-bar">
        <button type="button" className="secondary" onClick={() => go('items')}>
          <L k="seeAllWork" locale={locale} />
        </button>
      </div>
    </section>
  );
}

export function LocaleToggle({ locale, setLocale }: { locale: UiLocale; setLocale: (l: UiLocale) => void }) {
  return (
    <div className="locale-toggle" role="group" aria-label="Screen language">
      <button type="button" aria-pressed={locale === 'hi'} onClick={() => setLocale('hi')} lang="hi">
        हिन्दी
      </button>
      <span aria-hidden="true">|</span>
      <button type="button" aria-pressed={locale === 'en'} onClick={() => setLocale('en')}>
        EN
      </button>
    </div>
  );
}

export function CustomerApp() {
  // B7: the display preference (हिंदी + English | हिंदी | English) is per device. It never changes customer_language
  // (what is spoken), never reaches the server and never calls a provider.
  const [pref, setPref] = useDisplayPref('customer');
  // Hindi stays the interface language in both Hindi choices; English-only switches it.
  const locale: UiLocale = pref === 'en' ? 'en' : 'hi';
  const showEn = pref !== 'native';
  const { view, connection, refetch, accept, transport, updatedAt } = useLiveView<CustomerView>('/api/me', '/api/me/stream');
  const [step, setStep] = useState<Step>('items');
  const [preset, setPreset] = useState<{ ids: readonly string[]; deferred: readonly string[]; from: 'speech' | 'option' } | null>(null);
  const [busy, setBusy] = useState(false);
  const [pendingReview, setPendingReview] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const scenario = useScenario(view?.scenario_id ?? null);
  const [whatsReal, setWhatsReal] = useState(false);

  useEffect(() => {
    if (window.location.pathname !== '/c' && !EMBEDDED) window.history.replaceState({}, '', `/c${window.location.search}`);
  }, []);

  const signature = useMemo(() => (view ? `${view.selection?.selection_id ?? ''}:${view.selection?.status ?? ''}:${view.items.filter((i) => i.state === 'REAUTH_REQUIRED').length}` : ''), [view]);
  useEffect(() => {
    if (!view || pendingReview) return;
    const forced = autoStep(view);
    if (forced) setStep(forced);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  if (connection === 'unauthorized' || connection === 'gone') {
    return (
      <>
        <AppBar role={<span lang="hi">{t('role', 'hi')}</span>} />
        <main className="page customer">
          <h1 lang="hi">{t('title', 'hi')}</h1>
          <Banner tone="pending" icon="link" title={<Bi {...both('openLinkAgain')} locale={locale} />} data={{ neutral: 'link' }}>
            <Bi {...both('invalidLink')} locale={locale} />
          </Banner>
        </main>
      </>
    );
  }
  if (!view)
    return (
      <>
        <AppBar role={<span lang="hi">{t('role', 'hi')}</span>} />
        <main className="page customer" aria-busy="true">
          <Skeleton lines={4} label={t('loading', locale)} />
        </main>
      </>
    );

  // Writes return the new view: apply it directly (no refetch). Errors re-read state (DEC-30).
  const setBudget = async (paise: number): Promise<boolean> => {
    const done = startTiming('budget');
    const r = await command<{ view: CustomerView }>('POST', '/api/me/budget', { amount_paise: paise });
    if (r.ok) accept(r.data.view);
    else await refetch();
    done();
    return r.ok;
  };
  const review = async (ids: string[], deferred: string[], basis: 'taps' | 'speech') => {
    // Switch at once; the Confirm bar stays visible but disabled ("Preparing…") until the ACTIVE selection arrives.
    setPendingReview(true);
    setStep('review');
    const done = startTiming('selection');
    const r = await command<{ view: CustomerView }>('POST', '/api/me/selection', { item_ids: ids, deferred_item_ids: deferred, basis });
    if (r.ok) accept(r.data.view);
    else {
      await refetch();
      setStep('choose');
      setConfirmError(t('error', locale));
    }
    setPendingReview(false);
    setPreset(null);
    done();
  };
  const confirm = async (selectionId: string, total: number) => {
    setBusy(true);
    setConfirmError(null);
    const done = startTiming('confirm');
    const r = await command<{ view: CustomerView }>('POST', '/api/me/confirm', { selection_id: selectionId, expected_total_paise: total });
    setBusy(false);
    if (r.ok) accept(r.data.view);
    else {
      setConfirmError(r.code === 'STALE_VIEW' || r.status === 409 ? view.texts.stale.text : t('error', locale));
      await refetch();
    }
    done();
  };

  const speak = (
    <SpeakPanel
      locale={locale}
      onBudget={async (paise) => {
        await setBudget(paise);
        setStep('budget');
      }}
      onSelection={(ids, deferred) => {
        setPreset({ ids, deferred, from: 'speech' });
        setStep('choose');
      }}
      sampleLines={scenario?.customer_lines ?? null}
    />
  );

  return (
    <>
      <AppBar role={<span lang="hi">{t('role', 'hi')}</span>}>
        <UpdatedAgo transport={transport} updatedAt={updatedAt} lang={locale} />
        <div className="topbar-actions">
          {view.has_receipt && step !== 'receipt' && (
            <button type="button" className="secondary topbar-receipt" data-action="topbar-receipt" onClick={() => setStep('receipt')}>
              <Icon name="receipt" size={18} />
              <span lang="hi">{RECEIPT_TEXT.hi.receipt}</span>
              {showEn && <span lang="en" className="topbar-receipt-en"> · {RECEIPT_TEXT.en.receipt}</span>}
            </button>
          )}
          <DisplayToggle side="customer" pref={pref} onChange={setPref} />
        </div>
      </AppBar>
    <DisplayProvider side="customer" pref={pref}>
    <main className="page customer">
      <header className="masthead">
        <h1 lang="hi">{t('title', 'hi')}</h1>
        {(showEn || view.vehicle_label) && (
          <p className="muted">
            {showEn ? <span lang="en">{t('title', 'en')}</span> : ''}
            {showEn && view.vehicle_label ? ' · ' : ''}
            {view.vehicle_label}
          </p>
        )}
      </header>
      {view.mode === 'sample' && !EMBEDDED && <SampleBanner onWhatsReal={() => setWhatsReal((x) => !x)} />}
      {whatsReal && <WhatsReal onClose={() => setWhatsReal(false)} />}
      {step !== 'receipt' && <Stepper label={t('progress', locale)} current={stepIndex(step, view)} steps={STEPS.map((k) => ({ key: k, label: <span lang={locale}>{t(k, locale)}</span> }))} />}
      <Banners view={view} connection={connection} locale={locale} />
      {confirmError && <p className="banner banner-stale">{confirmError}</p>}
      {step === 'items' && <ItemsScreen view={view} locale={locale} go={setStep} speak={speak} />}
      {step === 'budget' && (
        <BudgetScreen
          view={view}
          locale={locale}
          go={setStep}
          setBudget={setBudget}
          onPreset={(ids) => {
            setPreset({ ids, deferred: [], from: 'option' });
            setStep('choose');
          }}
        />
      )}
      {step === 'choose' && (
        <>
          <ChooseScreen key={`${view.revision}-${preset?.ids.join() ?? ''}`} view={view} locale={locale} preset={preset} go={setStep} review={(ids, deferred, basis) => void review(ids, deferred, basis)} />
          {speak}
        </>
      )}
      {step === 'review' && <ReviewScreen view={view} locale={locale} connection={connection} onConfirm={(id, total) => void confirm(id, total)} busy={busy} pending={pendingReview} onChange={() => setStep('choose')} />}
      {step === 'done' && <DoneScreen view={view} locale={locale} go={setStep} />}
      {step === 'receipt' && (
        <section className="screen">
          <ReceiptLoader
            url="/api/me/receipt"
            downloadUrl="/api/me/receipt.json"
            primary={view.language}
            twin={showEn && view.language !== 'en' ? 'en' : null}
            revision={view.revision}
            onBack={() => setStep(autoStep(view) ?? 'items')}
          />
        </section>
      )}
      <DebugOverlay />
    </main>
    </DisplayProvider>
    </>
  );
}
