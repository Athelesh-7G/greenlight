// Deepak's experience (FR-C1..C12). One screen at a time; Hindi-first with an English UI toggle that never changes
// the case language, the selection or the audio (A1). Nothing here can approve except the Confirm control: speech
// only fills in what the screen proposes, and every change needs a tap (GL-2, DEC-20).
import QRCode from 'qrcode';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { formatRupees } from '../../../src/render/numbers.ts';
import type { CustomerItemView, CustomerView } from '../../../server/view-types.ts';
import { AudioButton } from '../lib/AudioButton.tsx';
import { api, command, newCommandId } from '../lib/api.ts';
import { DebugOverlay, startTiming } from '../lib/debug.tsx';
import { useLiveView, type Connection } from '../lib/live.ts';
import type { UiLocale } from '../lib/locale.ts';
import { DisplayProvider, DisplayToggle, GlossBlock, useDisplayPref, useShowEn } from '../ui/bilingual.tsx';
import { fmtSeconds, MAX_RECORD_MS, useRecorder, type Recording, type RecorderError } from '../lib/recorder.ts';
import { startUpload, type UploadHandle } from '../lib/upload.ts';
import { clearDraft, clearDrafts, loadDraft, saveDraft } from '../lib/drafts.ts';
import type { SpeechFailure } from '../../../src/speech/stt-errors.ts';
import { ReceiptLoader } from '../receipt/ReceiptLoader.tsx';
import { RECEIPT_TEXT } from '../../../src/render/receipt.ts';
import { Icon } from '../ui/Icon.tsx';
import { AppBar, Banner, Chip, EmptyState, MicButton, Skeleton, Stepper, UpdatedAgo } from '../ui/components.tsx';
import type { Provenance } from '../../../src/engine/provenance.ts';
import { provenanceView, type ProvenanceView } from '../../../src/render/provenance-label.ts';
import { clipRecording, useScenario, type ScenarioSummary } from '../lib/sample.ts';
import { AudioChip, ComputedChip, DeviceVoice, ProvChip, SampleAudioNote, SampleBanner, WhatsReal } from '../ui/Provenance.tsx';
import { InfoTip } from '../ui/InfoTip.tsx';
import { Banners, TeluguDraftBanner } from './Banners.tsx';
import { ChooseConfirmButton, ConfirmButton } from './ConfirmButton.tsx';
import { customerNextStep, type CustomerNext, type CustomerPageFacts } from './next-step.ts';
import { NextStepBar, usePageFacts, useVoiceOn } from '../ui/NextStepBar.tsx';
import { guideAllowed, GuideToggle } from '../ui/guide.tsx';
import { GuideTour } from '../ui/tour.tsx';
import { teString as teStr } from '../../../src/render/telugu.ts';
import { getVoiceRun, voiceBody } from '../lib/voice/source.ts';
import { VoiceLayer } from '../lib/voice/VoiceLayer.tsx';
import { both, customerNative, pair, pairFor, pairInDomain, setCustomerNative, t, type CustomerDomain, type CustomerNative, type StringKey } from './strings.ts';

/** DEC-236: an RO case's view carries domain: 'ro'; every T below then uses the RO words (Murugan, the purifier). */
const DomainCtx = createContext<CustomerDomain>('garage');
const domainOfView = (view: CustomerView | null | undefined): CustomerDomain => ((view as { domain?: unknown } | null | undefined)?.domain === 'ro' ? 'ro' : 'garage');
function T({ k, inline = false, vars, className }: { k: StringKey; inline?: boolean; vars?: Readonly<Record<string, string | number>>; className?: string }) {
  const p = pairFor(k, useContext(DomainCtx));
  return <Tx p={vars ? fill(p, vars) : p} inline={inline} {...(className ? { className } : {})} />;
}
import { fill, Tx, useTxs } from '../ui/tx.tsx';
/** DEC-386: direction lines of a Hindi-speaking mechanic's case for an English customer (English only). */
const HI_MECH_DIR = {
  asked: { en: 'You asked in English → Selvam reads it in Hindi' },
  answered: { en: 'Selvam answered in Hindi → you read it in English' },
} as const;

/** DEC-397: direction lines of an English-speaking mechanic's case for a Hindi customer. The Hindi is a DRAFT (the
 * reviewed dirAsked/dirAnswered lines with तमिल -> अंग्रेज़ी), listed in docs/HINDI-REVIEW-ENGLISH-MECHANIC.md for native
 * review. A Telugu customer gets none (config/telugu is not changed; its lines say Tamil). */
const EN_MECH_DIR = {
  asked: { hi: 'आपने हिंदी में पूछा → सेल्वम इसे अंग्रेज़ी में पढ़ते हैं', en: 'You asked in Hindi → Selvam reads it in English' },
  answered: { hi: 'सेल्वम ने अंग्रेज़ी में जवाब दिया → आप हिंदी में पढ़ते हैं', en: 'Selvam answered in English → you read it in Hindi' },
} as const;

function EnMechDir({ which }: { which: keyof typeof EN_MECH_DIR }) {
  return <Tx p={pairInDomain(EN_MECH_DIR[which], useContext(DomainCtx))} inline />;
}

type Step = 'items' | 'budget' | 'choose' | 'review' | 'done' | 'receipt';

function Bi({ hi, te, en, className, inline = false }: { hi?: string; te?: string; en: string; locale?: UiLocale; className?: string; inline?: boolean }) {
  // B8: one bilingual helper (Hindi with English beneath, Hindi only, or English only; see ui/tx.tsx). Lane T: Telugu.
  return <Tx p={{ ...(hi !== undefined ? { hi } : {}), ...(te !== undefined ? { te } : {}), en }} inline={inline} {...(className ? { className } : {})} />;
}

function L({ k }: { k: StringKey; locale?: UiLocale }) {
  return <T k={k} />;
}

const audioLabels = (_locale: UiLocale, listenKey: StringKey = 'listen') => ({
  listen: <T k={listenKey} inline />,
  loading: <T k="loadingAudio" inline />,
  pause: <T k="pause" inline />,
  resume: <T k="resume" inline />,
  again: <T k="again" inline />,
  retry: <T k="retryAudio" inline />,
});

const STEPS = ['stepFindings', 'stepAsk', 'stepChoose', 'stepDone'] as const;
/**
 * B5: where the customer is (Findings > Ask > Choose > Confirmed). taps-and-stats Task A: Confirm sits on the Choose
 * screen, so the Review circle is gone; the Review screen (an ACTIVE selection left by a failed confirm) counts as
 * Choose.
 */
export function stepIndex(step: Step, view: CustomerView): number {
  // B11: after the confirm every circle is ticked (4 = all done); a price change that voids an approval goes back
  // to Choose with Confirmed pending until Deepak's new tap
  const reauth = view.items.some((i) => i.state === 'REAUTH_REQUIRED');
  if (reauth) return 2;
  if (view.selection?.status === 'CONFIRMED') return 4;
  if (step === 'done' || step === 'receipt') return 3;
  if (step === 'review' || step === 'choose' || step === 'budget') return 2;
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

function StateBadge({ item }: { item: CustomerItemView; locale?: UiLocale }) {
  const map: Partial<Record<CustomerItemView['state'], StringKey>> = { APPROVED: 'approved', DEFERRED: 'deferred', DECLINED: 'declined', REAUTH_REQUIRED: 'needsReconfirm' };
  const k = map[item.state];
  if (!k) return null;
  const icon = item.state === 'APPROVED' ? 'check' : item.state === 'REAUTH_REQUIRED' ? 'alert' : 'clock';
  return (
    <span className={`badge badge-${item.state.toLowerCase()}`}>
      <Icon name={icon} size={16} />
      <T k={k} inline />
    </span>
  );
}

export function ItemRow({ item, locale, children, showReason = false, sample = false }: { item: CustomerItemView; locale: UiLocale; children?: React.ReactNode; showReason?: boolean; sample?: boolean }) {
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
                <T k="wasPrice" inline /> <s>{item.previous_price_display}</s>
              </span>
            )}
          </div>
        </div>
        <span className="chips">
          {item.urgency_chip && (
            <Chip kind="urgent">
              <Bi hi={item.urgency_chip.text} en={item.urgency_chip.en} inline />
            </Chip>
          )}
          <Chip kind="rate">
            <T k="chipRateCard" inline />
          </Chip>
          <StateBadge item={item} locale={locale} />
        </span>
        {showReason && item.reason && (
          <div className="reason">
            <span className="chips">
              <Chip kind="machine">
                <Bi hi={item.reason.chip.text} en={item.reason.chip.en} inline />
              </Chip>
              <ProvChip p={item.reason.provenance} />
            </span>
            <GlossBlock text={item.reason.text} lang={customerNative()} gloss={item.reason.gloss} retryUrl="/api/me/gloss/retry" />
          </div>
        )}
        {showReason && !item.reason && item.reason_pending && (
          <p className="hint reason-pending" data-reason-pending={item.item_id}>
            <Icon name="clock" size={16} /> <Bi {...both('reasonNotYet')} locale={locale} />
          </p>
        )}
        {showReason && showEn && (
          <span className="twin" lang="en">
            {item.line_en}
          </span>
        )}
        {showReason && item.has_audio && (
          <span className="audio-with-chip">
            <AudioButton src={`/api/me/audio/item/${encodeURIComponent(item.item_id)}`} labels={audioLabels(locale, 'listenHindi')} failText={<T k="audioFailed" />} className="secondary small" action="listen-item" />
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
/** Finale Phase 1 (bugs 1, 2): Deepak's line per speech failure category. Account problems (key, credits) are the
 * garage's to fix, so Deepak only hears that speech is unavailable and can type. */
export const CUSTOMER_SPEECH_KEYS: Record<SpeechFailure, StringKey> = {
  key_rejected: 'speechUnavailable',
  no_credits: 'speechUnavailable',
  key_not_set: 'speechUnavailable',
  too_long: 'tooLong',
  too_large: 'tooLarge',
  empty_audio: 'noSound',
  unsupported_format: 'formatUnsupported',
  audio_rejected: 'speechError',
  invalid_upload: 'speechError',
  rate_limited: 'speechBusy',
  unavailable: 'speechBusy',
  timeout: 'speechTimeout',
  offline: 'speechOffline',
  cancelled: 'speechCancelled',
  nothing_heard: 'nothingHeard',
  wrong_language: 'unsupported',
  paused: 'speechPaused',
  needs_key: 'needsKey',
};
const EMBEDDED = typeof window !== 'undefined' && window.location.pathname.startsWith('/sample/');

export type SpeakStage = 'ask' | 'budget' | 'choose';
/** B8: only the recorded line that fits the current screen (question at Ask, budget at Budget, selection at Choose). */
export const LINE_FOR_STAGE: Record<SpeakStage, 'question' | 'budget' | 'selection'> = { ask: 'question', budget: 'budget', choose: 'selection' };
const LINE_LABEL: Record<'question' | 'budget' | 'selection', StringKey> = { question: 'lineYourQuestion', budget: 'lineYourBudget', selection: 'lineYourChoice' };
const LINE_CTA: Record<'question' | 'budget' | 'selection', StringKey> = { question: 'lineAskCta', budget: 'lineBudgetCta', selection: 'lineChoiceCta' };
const LINES_HINT: Record<SpeakStage, StringKey> = { ask: 'sampleLinesAsk', budget: 'sampleLinesBudget', choose: 'sampleLinesChoose' };
const STAGE_HINT: Record<SpeakStage, StringKey> = { ask: 'askHint', budget: 'budgetSpeakHint', choose: 'chooseSpeakHint' };

export function SpeakPanel({ locale, onSelection, onBudget, sampleLines = null, stage = 'ask', scope = null }: { locale: UiLocale; onSelection: (ids: string[], deferred: string[]) => void; onBudget: (paise: number) => Promise<void>; sampleLines?: ScenarioSummary['customer_lines'] | null; stage?: SpeakStage; scope?: string | null }) {
  const showLineEn = useShowEn();
  // Finale Phase 1 (fix 6): Deepak's unsent words (what he typed, or what was heard and reviewed) survive a refresh in
  // this tab only. Restoring calls no provider: the intent is re-read by rules (/api/me/understand).
  const slot = `speak:${stage}`;
  const tslot = `typed:${stage}`;
  const [restored] = useState(() => (scope ? { heard: loadDraft('customer', scope, slot), typed: loadDraft('customer', scope, tslot) } : null));
  const [heard, setHeard] = useState<{ text: string; draft: string | null; intent: Intent; prov?: ProvenanceView[]; restored?: boolean } | null>(() =>
    restored?.heard ? { text: restored.heard.text, draft: restored.heard.draft_id ?? null, intent: { kind: 'unclear', reason: 'empty' }, restored: true } : null,
  );
  const [busy, setBusy] = useState<StringKey | null>(null);
  const [message, setMessage] = useState<StringKey | null>(null);
  const [typing, setTyping] = useState(!restored?.heard && !!restored?.typed?.text);
  const [typed, setTyped] = useState(!restored?.heard ? (restored?.typed?.text ?? '') : '');
  const sendCmd = useRef<string | null>(restored?.heard?.send_cmd ?? null);
  useEffect(() => {
    if (!heard) sendCmd.current = null; // a new question always gets a new command id
    if (!scope) return;
    if (heard) saveDraft('customer', scope, slot, { text: heard.text, draft_id: heard.draft, send_cmd: sendCmd.current });
    else clearDraft('customer', scope, slot);
  }, [scope, slot, heard]);
  useEffect(() => {
    if (!scope) return;
    if (typing && typed && !heard) saveDraft('customer', scope, tslot, { text: typed });
    else clearDraft('customer', scope, tslot);
  }, [scope, tslot, typing, typed, heard]);
  const lastUpload = useRef<{ rec: Recording; id: string } | null>(null);
  const [canRetry, setCanRetry] = useState(false);
  const inflight = useRef<UploadHandle<{ transcript?: string; intent?: Intent; provenance?: Provenance[] }> | null>(null);
  useEffect(() => () => inflight.current?.cancel(), []);
  const s = useTxs();
  const lines = (sampleLines ?? []).filter((l) => l.line_id === LINE_FOR_STAGE[stage]);

  const upload = useCallback(async (r: Recording, reuseId?: string) => {
    inflight.current?.cancel();
    const commandId = reuseId ?? newCommandId();
    lastUpload.current = { rec: r, id: commandId };
    setCanRetry(false);
    setBusy('understanding');
    setMessage(r.capped ? 'capped' : null);
    const h = startUpload<{ transcript?: string; intent?: Intent; provenance?: Provenance[] }>('/api/me/turns/audio', r, commandId);
    inflight.current = h;
    const out = await h.done;
    if (inflight.current !== h) return; // cancelled or replaced: a late answer is never used
    inflight.current = null;
    setBusy(null);
    if (out.ok) setHeard({ text: out.data.transcript ?? '', draft: commandId, intent: out.data.intent ?? { kind: 'unclear', reason: 'empty' }, prov: (out.data.provenance ?? []).map(provenanceView) });
    else {
      setMessage(CUSTOMER_SPEECH_KEYS[out.failure]);
      setCanRetry(out.retry);
    }
  }, []);
  const cancelUpload = () => {
    const h = inflight.current;
    if (!h) return;
    inflight.current = null;
    h.cancel();
    setBusy(null);
    setMessage('speechCancelled');
    setCanRetry(false);
  };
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
    if (r.ok) setHeard((h) => ({ text, draft, intent: r.data.intent, ...(h?.restored ? { restored: true } : {}) }));
  }, []);
  useEffect(() => {
    if (!heard) return;
    const h = heard;
    const timer = window.setTimeout(() => void reparse(h.text, h.draft), 450);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [heard?.text]);

  // Policy v2 (DEC-303): sending a question is a tap. Voice only highlights this button; it never carries a source.
  const send = async () => {
    if (!heard) return;
    setBusy('sending');
    // The id is stored with the draft BEFORE the request, so a refresh mid-send repeats the same command (a duplicate).
    const c = sendCmd.current ?? newCommandId();
    sendCmd.current = c;
    if (scope) saveDraft('customer', scope, slot, { text: heard.text, draft_id: heard.draft, send_cmd: c });
    const r = await command('POST', '/api/me/questions', { text: heard.text, ...(heard.draft ? { draft_id: heard.draft } : {}) }, c);
    setBusy(null);
    if (r.ok) {
      sendCmd.current = null;
      setHeard(null);
      setTyped('');
      setTyping(false);
    } else setMessage('error');
  };

  const recording = rec.state.kind === 'recording';
  const intent = heard?.intent;
  const elapsed = rec.state.kind === 'recording' ? rec.state.elapsedMs : 0;
  return (
    <section className="card speak" aria-labelledby={`speak-title-${stage}`} data-speak-stage={stage}>
      <h2 id={`speak-title-${stage}`}>
        <L k="speakTitle" locale={locale} />
      </h2>
      <p className="hint">
        <T k={STAGE_HINT[stage]} />
      </p>
      <MicButton
        recording={recording}
        elapsedMs={elapsed}
        maxMs={MAX_RECORD_MS}
        busy={busy !== null}
        disabled={rec.state.kind === 'requesting' || busy !== null}
        level={rec.level}
        label={<T k="mic" />}
        stopLabel={<T k="stopTimer" vars={{ time: `${fmtSeconds(elapsed)} / ${fmtSeconds(MAX_RECORD_MS)}` }} />}
        busyLabel={busy ? <T k={busy} /> : undefined}
        onClick={() => (recording ? rec.stop() : void rec.start())}
        onCancel={recording ? () => rec.cancel() : undefined}
        cancelLabel={<T k="cancel" inline />}
        onCancelBusy={busy === 'understanding' && inflight.current ? cancelUpload : undefined}
        cancelBusyLabel={<T k="cancel" inline />}
        guide={`${stage}-mic`}
      />
      <p className="hint lock-note">
        <Icon name="lock" size={16} /> <T k="noSpeechApproves" />
      </p>
      {lines.length > 0 && !heard && (
        <div className="sample-sources" data-sample-sources="customer" data-sample-stage={stage}>
          <p className="hint">
            <T k={LINES_HINT[stage]} />
          </p>
          {lines.map((l) => (
            <div key={l.line_id} className={`sample-line voice-line${busy === 'understanding' ? ' hearing' : ''}`}>
              <button type="button" className="voice-line-button" disabled={busy !== null} onClick={() => void useLine(l)} data-sample-line={l.line_id} data-guide-target={`sample-line-${l.line_id}`}>
                <span className="voice-line-mic" aria-hidden="true">
                  <Icon name="mic" size={20} />
                </span>
                <span className="voice-line-text">
                  <T k={busy === 'understanding' ? 'lineHearing' : LINE_LABEL[l.line_id]} inline />
                  <span lang="hi" className="voice-line-hi">
                    {l.text_hi}
                  </span>
                  {showLineEn && l.text_en && (
                    <span lang="en" className="voice-line-en">
                      {l.text_en}
                    </span>
                  )}
                  <span className="voice-line-cta" data-line-cta={l.line_id}>
                    <Icon name="arrow-right" size={16} />
                    <T k={LINE_CTA[l.line_id]} inline />
                  </span>
                </span>
              </button>
              <span className="voice-line-extra">
                <DeviceVoice text={l.text_hi} />
                <InfoTip label={s(pair('provInfo'))} align="end">
                  <T k={l.audio_available ? 'syntheticVoiceLocal' : 'syntheticVoice'} />
                  {l.selection_note && <span className="line-prov-note"> {l.selection_note}</span>}
                </InfoTip>
              </span>
            </div>
          ))}
        </div>
      )}
      {rec.state.kind === 'error' && (
        <p className="status status-stale" role="alert">
          <T k={recorderMessage[rec.state.error]} />
        </p>
      )}
      {message && (
        <p className={`status ${message === 'capped' ? 'status-pending' : 'status-stale'}`} role="alert">
          <T k={message} />
          {message !== 'capped' && canRetry && lastUpload.current && (
            <button type="button" className="link-inline" onClick={() => lastUpload.current && void upload(lastUpload.current.rec, lastUpload.current.id)}>
              <T k="retryAudio" inline />
            </button>
          )}
        </p>
      )}
      {!typing && !heard && (
        <button type="button" className="link-inline type-instead" onClick={() => setTyping(true)} data-action="type-instead">
          <Icon name="edit" size={16} /> <T k="typeInstead" inline />
        </button>
      )}
      {typing && !heard && (
        <div className="field">
          <label>
            <span className="sr-only">{s(pair('yourText'))}</span>
            <textarea lang={customerNative()} value={typed} onChange={(e) => setTyped(e.target.value)} rows={2} placeholder={s(pair('yourText'))} />
          </label>
          <button type="button" className="secondary" disabled={!typed.trim()} onClick={() => void reparse(typed.trim(), null)}>
            <T k="next" inline />
          </button>
        </div>
      )}
      {heard && (
        <div className="heard" data-intent={intent?.kind} data-guide-target="heard">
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
          {heard.restored && (
            <p className="hint" data-draft-restored={stage}>
              <Icon name="history" size={16} /> <T k="draftRestored" inline />
            </p>
          )}
          <textarea lang={customerNative()} value={heard.text} onChange={(e) => setHeard({ ...heard, text: e.target.value })} rows={2} aria-label={s(pair('whatIHeard'))} />
          {intent?.kind === 'question' && (
            <button type="button" className="primary" disabled={busy !== null || !heard.text.trim()} onClick={() => void send()} data-action="send-question" data-guide-target="send-question">
              <T k={busy === 'sending' ? 'sending' : 'sendQuestion'} />
            </button>
          )}
          {intent?.kind === 'budget' && (
            <button
              type="button"
              className="primary"
              data-action="set-budget"
              data-guide-target="set-budget"
              onClick={async () => {
                await onBudget(intent.amount_paise);
                setHeard(null);
              }}
            >
              <T k="setBudgetAmount" vars={{ amount: intent.amount_display }} />
            </button>
          )}
          {intent?.kind === 'selection' && (
            <button
              type="button"
              className="primary"
              data-action="review-these"
              data-guide-target="review-these"
              onClick={() => {
                onSelection(intent.item_ids, intent.deferred_item_ids);
                setHeard(null);
              }}
            >
              <Tx p={selectionPair(intent)} />
            </button>
          )}
          {intent?.kind === 'confirm_like' && (
            <p className="status status-pending">
              <T k="tapToConfirm" />
            </p>
          )}
          {intent?.kind === 'unclear' && (
            <p className="status status-pending">
              <T k="unclear" />
            </p>
          )}
          {/* B6: whatever the rules read it as, Deepak can still send his words to Selvam as a question (no state change). */}
          {intent && intent.kind !== 'question' && (
            <button type="button" className="secondary" disabled={busy !== null || !heard.text.trim()} onClick={() => void send()} data-action="send-question">
              <T k={busy === 'sending' ? 'sending' : 'sendAsQuestion'} />
            </button>
          )}
          <button
            type="button"
            className="secondary"
            data-action="record-again"
            onClick={() => {
              setHeard(null);
              void rec.start();
            }}
          >
            <T k="recordAgain" />
          </button>
        </div>
      )}
    </section>
  );
}

/** "ये देखिए: ब्रेक + चेन, हॉर्न बाद में" with its English twin (names from the rate card, never translated). */
function selectionPair(intent: Extract<Intent, { kind: 'selection' }>) {
  const hi = fill(pair('reviewTheseList'), { list: intent.labels.join(' + ') });
  const en = fill(pair('reviewTheseList'), { list: intent.labels_en.join(' + ') });
  const later = intent.deferred_labels.length > 0;
  const lhi = later ? `, ${fill(pair('laterList'), { list: intent.deferred_labels.join(' + ') }).hi}` : '';
  const len = later ? `, ${fill(pair('laterList'), { list: intent.deferred_labels_en.join(' + ') }).en}` : '';
  return { hi: `${hi.hi}${lhi}`, en: `${en.en}${len}` };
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
            {/* DEC-386: a Hindi-speaking mechanic's case: English line for an English customer; the Telugu table's
                lines say Tamil, so a Telugu customer gets none (config/telugu is not changed here). */}
            {view.mechanic_language === 'en' ? (
              view.language === 'hi' ? (
                <p className="hint dir-line" data-dir="out">
                  <Icon name="arrow-right" size={14} /> <EnMechDir which="asked" />
                </p>
              ) : null
            ) : view.mechanic_language !== 'hi' ? (
              <p className="hint dir-line" data-dir="out">
                <Icon name="arrow-right" size={14} /> <T k="dirAsked" inline />
              </p>
            ) : view.language === 'en' ? (
              <p className="hint dir-line" data-dir="out">
                <Icon name="arrow-right" size={14} /> <Tx p={HI_MECH_DIR.asked} inline />
              </p>
            ) : null}
            <GlossBlock text={q.text} lang={customerNative()} gloss={q.gloss} retryUrl="/api/me/gloss/retry" className="q-text" />
            {q.provenance.length > 0 && (
              <span className="chips">
                {q.provenance.map((p, i) => (
                  <ProvChip key={i} p={p} />
                ))}
              </span>
            )}
            {q.status === 'waiting' && (
              <p className="hint" role="status">
                <span className="spinner" aria-hidden="true" /> <T k="waitingSelvam" inline />
              </p>
            )}
            {q.answers.map((a) => (
              <div key={a.answer_id} className="answer">
                {view.mechanic_language === 'en' ? (
                  view.language === 'hi' ? (
                    <p className="hint dir-line" data-dir="in">
                      <Icon name="arrow-left" size={14} /> <EnMechDir which="answered" />
                    </p>
                  ) : null
                ) : view.mechanic_language !== 'hi' ? (
                  <p className="hint dir-line" data-dir="in">
                    <Icon name="arrow-left" size={14} /> <T k="dirAnswered" inline />
                  </p>
                ) : view.language === 'en' ? (
                  <p className="hint dir-line" data-dir="in">
                    <Icon name="arrow-left" size={14} /> <Tx p={HI_MECH_DIR.answered} inline />
                  </p>
                ) : null}
                <span className="chips">
                  <Chip kind="machine">
                    <Bi hi={a.label.text} en={a.label.en} inline />
                  </Chip>
                  <ProvChip p={a.provenance} />
                </span>
                <GlossBlock text={a.text} lang={customerNative()} gloss={a.gloss} retryUrl="/api/me/gloss/retry" />
                {a.has_audio && (
                  <span className="audio-with-chip">
                    <AudioButton src={`/api/me/audio/answer/${encodeURIComponent(a.answer_id)}`} labels={audioLabels(locale)} failText={<T k="audioFailed" />} className="secondary small" action="listen-answer" />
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
  if (view.items.length === 0)
    return (
      <div data-guide-target="customer-waiting">
        <EmptyState icon="wrench" title={<T k="waiting" />}>
          <p data-waiting-note>
            <T k="waitingNote" />
          </p>
        </EmptyState>
      </div>
    );
  return (
    <section className="screen">
      <h2>
        <L k="fromSelvam" locale={locale} />
      </h2>
      <ul className="item-list" data-guide-target="customer-items">
        {view.items.map((i) => (
          <ItemRow key={`${i.item_id}-${i.version}`} item={i} locale={locale} showReason sample={view.mode === 'sample'} />
        ))}
      </ul>
      {speak}
      <Questions view={view} locale={locale} />
      <div className="action-bar" data-gl-bottom-bar>
        <button type="button" className="primary" onClick={() => go('choose')} data-action="choose" data-guide-target="choose">
          <L k="chooseWork" locale={locale} />
        </button>
        <button type="button" className="secondary" onClick={() => go('budget')} data-action="budget" data-guide-target="budget">
          <L k="setBudget" locale={locale} />
        </button>
      </div>
    </section>
  );
}

function BudgetScreen({ view, locale, go, onPreset, setBudget, speak }: { view: CustomerView; locale: UiLocale; go: (s: Step) => void; onPreset: (ids: readonly string[]) => void; setBudget: (paise: number) => Promise<boolean>; speak?: React.ReactNode }) {
  const s = useTxs();
  const [rupees, setRupees] = useState(view.budget_paise !== null ? String(view.budget_paise / 100) : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async (value: number) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const ok = await setBudget(Math.round(value * 100));
    setBusy(false);
    if (!ok) setError('error');
  };
  const parsed = Number(rupees);
  const valid = rupees.trim() !== '' && Number.isInteger(parsed) && parsed >= 0 && parsed <= 99999;
  return (
    <section className="screen">
      <button type="button" className="link-back" onClick={() => go('items')} data-guide-target="back-to-items" data-action="back">
        <Icon name="arrow-left" size={16} /> <T k="back" inline />
      </button>
      <h2>
        <L k="budgetTitle" locale={locale} />
      </h2>
      <p className="hint">
        <T k="budgetHelp" />
      </p>
      <label className="money-input" data-guide-target="budget-input">
        <span>₹</span>
        <input inputMode="numeric" pattern="[0-9]*" value={rupees} onChange={(e) => setRupees(e.target.value.replace(/[^0-9]/g, ''))} aria-label={s(pair('budgetHelp'))} placeholder="700" />
      </label>
      <div className="quick-chips">
        {[500, 700, 1000].map((v) => (
          <button
            key={v}
            type="button"
            className="chip-button"
            disabled={busy}
            data-action="budget-preset"
            onClick={() => {
              setRupees(String(v));
              void save(v);
            }}
          >
            {formatRupees(v * 100)}
          </button>
        ))}
      </div>
      {error && (
        <p className="status status-stale">
          <T k="error" />
        </p>
      )}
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
          {view.options.options.length === 0 && (
            <p className="hint">
              <T k="noOptions" />
            </p>
          )}
          <ul className="option-list" data-guide-target="budget-options">
            {view.options.options.map((o) => (
              <li key={o.item_ids.join('+')}>
                <button type="button" className="option-card" onClick={() => onPreset(o.item_ids)} data-option={o.item_ids.length} data-action="choose-option">
                  <Bi hi={o.labels.join(' + ')} en={o.labels_en.join(' + ')} locale={locale} />
                  <strong>{o.total_display}</strong>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {view.options.kind === 'narrow_first' && (
        <p className="hint">
          <T k="narrow" />
        </p>
      )}
      {speak}
      <div className="action-bar" data-gl-bottom-bar>
        <button type="button" className={view.budget_paise === null ? 'primary' : 'secondary'} disabled={!valid || busy} aria-busy={busy} onClick={() => void save(parsed)} data-action="save-budget" data-guide-target="save-budget">
          {busy ? <span className="spinner" aria-hidden="true" /> : null}
          <T k={busy ? 'saving' : 'saveBudget'} />
        </button>
        <button type="button" className={view.budget_paise === null ? 'secondary' : 'primary'} onClick={() => go('choose')} data-action="choose" data-guide-target="choose">
          <L k="chooseWork" locale={locale} />
        </button>
      </div>
    </section>
  );
}

export function ChooseScreen({ view, locale, preset, go, connection, busy, onConfirm }: { view: CustomerView; locale: UiLocale; preset: { ids: readonly string[]; deferred: readonly string[]; from: 'speech' | 'option' } | null; go: (s: Step) => void; connection: Connection; busy: boolean; onConfirm: (ids: string[], deferred: string[], basis: 'taps' | 'speech', shownTotalPaise: number) => void }) {
  const s = useTxs();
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
      <button type="button" className="link-back" onClick={() => go('items')} data-guide-target="back-to-items" data-action="back">
        <Icon name="arrow-left" size={16} /> <T k="back" inline />
      </button>
      <h2>
        <L k="chooseTitle" locale={locale} />
      </h2>
      <ul className="item-list" data-guide-target="choose-items">
        {selectable.map((i) => (
          <ItemRow key={i.item_id} item={i} locale={locale}>
            <label className="check">
              <input type="checkbox" checked={picked.has(i.item_id)} onChange={() => setPicked((p) => toggle(p, i.item_id))} data-action="tick-item" />
              <span className="sr-only">{s({ hi: i.label, en: i.label_en })}</span>
            </label>
            {!picked.has(i.item_id) && (
              <button type="button" className={`later-toggle${later.has(i.item_id) ? ' on' : ''}`} aria-pressed={later.has(i.item_id)} onClick={() => setLater((p) => toggle(p, i.item_id))} data-action="later-toggle">
                <T k="later" inline />
              </button>
            )}
          </ItemRow>
        ))}
        {others.map((i) => (
          <ItemRow key={i.item_id} item={i} locale={locale} />
        ))}
      </ul>
      {over && (
        <p className="status status-pending">
          <T k="overBudget" />
        </p>
      )}
      {/* Phase 4 D1: a stale selection or a re-confirmation holds the phone here; an answer must still be seen */}
      <Questions view={view} locale={locale} />
      {/* taps-and-stats Task A: the chosen items, their prices and the total are on this screen, and one deliberate tap
          confirms exactly this total. A choice that came from speech keeps the "Review what I heard" line. */}
      <div className="confirm-bar choose-confirm" data-guide-target="confirm-bar" data-gl-bottom-bar>
        <p className="running-total" data-guide-target="running-total">
          <L k="runningTotal" locale={locale} /> <strong>{formatRupees(total)}</strong> <ComputedChip />
        </p>
        <p className="neutral-line" data-review-line={preset?.from === 'speech' ? 'speech' : 'taps'}>
          <Bi hi={(preset?.from === 'speech' ? view.texts.review_prompt : view.texts.review_selection).text} en={(preset?.from === 'speech' ? view.texts.review_prompt : view.texts.review_selection).en} />
        </p>
        <ChooseConfirmButton
          totalPaise={total}
          picked={picked.size}
          connection={connection}
          busy={busy}
          onConfirm={(shown) => onConfirm(selectable.filter((i) => picked.has(i.item_id)).map((i) => i.item_id), selectable.filter((i) => !picked.has(i.item_id) && later.has(i.item_id)).map((i) => i.item_id), preset?.from === 'speech' ? 'speech' : 'taps', shown)}
        />
      </div>
    </section>
  );
}

export function ReviewScreen({ view, locale, connection, onConfirm, busy, onChange, pending = false }: { view: CustomerView; locale: UiLocale; connection: Connection; onConfirm: (id: string, total: number) => void; busy: boolean; onChange: () => void; pending?: boolean }) {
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
          <span className="spinner" aria-hidden="true" /> <T k="preparingReview" inline />
        </p>
      ) : (
        <>
          <div className="selection-snapshot" data-guide-target="selection-snapshot">
          <p className="template readback">
            <Bi hi={sel.readback.text} en={sel.readback.en} locale={locale} />
          </p>
          <p className="running-total">
            <T k="total" />
            <strong>{formatRupees(sel.total_paise)}</strong>
          </p>
          <span className="chips">
            <Chip kind="rate">
              <T k="chipRateCard" inline />
            </Chip>
            <ComputedChip />
          </span>
          {sel.has_audio ? (
            <span className="audio-with-chip">
              <AudioButton src={`/api/me/selection/${encodeURIComponent(sel.selection_id)}/audio`} prefetch labels={audioLabels(locale)} failText={<T k="audioFailed" />} onPlaying={() => readyTimer.current?.()} action="listen-selection" />
              <AudioChip sample={view.mode === 'sample'} />
            </span>
          ) : view.mode === 'sample' ? (
            <SampleAudioNote text={sel.readback.text} />
          ) : (
            <p className="hint">
              <T k={view.speech === 'paused' ? 'speechPaused' : 'audioUnavailable'} />
            </p>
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
                <T k="later" inline />
              </li>
            ))}
          </ul>
          </div>
          {sel.over_budget && (
            <p className="status status-pending">
              <T k="overBudget" />
            </p>
          )}
          <button type="button" className="secondary" onClick={onChange} data-action="change-selection">
            <L k="change" locale={locale} />
          </button>
        </>
      )}
      {/* Phase 4 D1: an ACTIVE selection holds the phone on Review; Selvam's answer arriving now must be shown here */}
      <Questions view={view} locale={locale} />
      <div className="confirm-bar" data-guide-target="confirm-bar" data-gl-bottom-bar>
        <p className="neutral-line">
          <Bi hi={sel ? sel.review_line.text : view.texts.review_selection.text} en={sel ? sel.review_line.en : view.texts.review_selection.en} />
        </p>
        <ConfirmButton selection={sel} connection={connection} busy={busy} pending={pending} onConfirm={onConfirm} />
      </div>
    </section>
  );
}

/** DEC-322: "ab12 cd34" from the first 8 hex of the confirm event's hash (a human-comparison convenience only). */
export const shortFingerprint = (hash: string): string => `${hash.slice(0, 4)} ${hash.slice(4, 8)}`.toLowerCase();
/** The QR target: this page's own origin (the customer link's base) + /verify with the FULL hash in the fragment. */
export const fingerprintUrl = (origin: string, hash: string): string => `${origin}/verify#h=${hash.toLowerCase()}`;

function Fingerprint({ hash, locale }: { hash: string; locale: UiLocale }) {
  const [qr, setQr] = useState<string | null>(null);
  const url = fingerprintUrl(window.location.origin, hash);
  useEffect(() => {
    let on = true;
    void QRCode.toDataURL(url, { margin: 1, width: 240 })
      .then((d) => on && setQr(d))
      .catch(() => undefined);
    return () => {
      on = false;
    };
  }, [url]);
  return (
    <section className="card fingerprint" aria-labelledby="fp-title" data-fingerprint={hash.slice(0, 8)}>
      <h3 id="fp-title">
        <T k="fpTitle" />
      </h3>
      <p className="fingerprint-code" translate="no">
        <code>{shortFingerprint(hash)}</code>
      </p>
      <p className="hint">
        <T k="fpCaption" />
      </p>
      {qr && <img className="fingerprint-qr" src={qr} alt={t('fpQrAlt', locale)} width={160} height={160} data-qr-url={url} />}
      <p className="hint">
        <T k="fpQr" />
      </p>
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
        <Chip kind="confirmed">
          <T k="chipConfirmed" inline />
        </Chip>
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
        <T k="total" /> <strong>{view.summary.total_display}</strong>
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
        <button type="button" className="primary" data-action="open-receipt" data-guide-target="open-receipt" onClick={() => go('receipt')}>
          <Icon name="receipt" />
          <Bi {...{ [customerNative()]: RECEIPT_TEXT[customerNative()].receipt }} en={RECEIPT_TEXT.en.receipt} locale={locale} />
        </button>
      )}
      {view.confirm_hash && <Fingerprint hash={view.confirm_hash} locale={locale} />}
      <Questions view={view} locale={locale} />
      <div className="action-bar" data-gl-bottom-bar>
        <button type="button" className="secondary" onClick={() => go('items')} data-action="see-all-work">
          <L k="seeAllWork" locale={locale} />
        </button>
      </div>
    </section>
  );
}

export function LocaleToggle({ locale, setLocale }: { locale: UiLocale; setLocale: (l: UiLocale) => void }) {
  return (
    <div className="locale-toggle" role="group" aria-label="Screen language">
      <button type="button" aria-pressed={locale === 'hi'} onClick={() => setLocale('hi')} lang="hi" data-action="locale-hi">
        हिन्दी
      </button>
      <span aria-hidden="true">|</span>
      <button type="button" aria-pressed={locale === 'en'} onClick={() => setLocale('en')} data-action="locale-en">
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
  // Lane T: a Telugu case shows Telugu where Hindi would be (strings, toggle, receipt label); set before rendering.
  const cn: CustomerNative = view?.language === 'te' ? 'te' : 'hi';
  setCustomerNative(cn);
  // Finale Phase 1 (fix 6): drafts of another case are dropped when this case loads; all are dropped when the session
  // ends (revoked, expired or deleted link).
  const caseRef = view?.case_ref ?? null;
  useEffect(() => {
    if (caseRef) clearDrafts('customer', caseRef);
  }, [caseRef]);
  useEffect(() => {
    if (connection === 'unauthorized' || connection === 'gone') clearDrafts('customer');
  }, [connection]);
  const [step, setStep] = useState<Step>('items');
  const [preset, setPreset] = useState<{ ids: readonly string[]; deferred: readonly string[]; from: 'speech' | 'option' } | null>(null);
  const [busy, setBusy] = useState(false);
  // taps-and-stats Task A: true while the one-tap Confirm runs (selection, then confirm); the screen holds still until
  // both answers are in, then autoStep decides (done, Review with its Confirm, or Choose).
  const [oneTap, setOneTap] = useState(false);
  // The Choose screen keeps its ticks while the one-tap Confirm runs (its key re-keys on a new revision otherwise).
  const chooseKey = useRef('');
  // taps-and-stats Task B: what the page shows (open "What I heard" card, ticks and the shown total) for the bar.
  const pageFacts = usePageFacts<Omit<CustomerPageFacts, 'step'>>(readCustomerPage);
  const voiceOn = useVoiceOn();
  const [confirmError, setConfirmError] = useState<'stale' | 'error' | null>(null);
  const scenario = useScenario(view?.scenario_id ?? null);
  const [whatsReal, setWhatsReal] = useState(false);

  useEffect(() => {
    if (window.location.pathname !== '/c' && !EMBEDDED) window.history.replaceState({}, '', `/c${window.location.search}`);
  }, []);

  const signature = useMemo(() => (view ? `${view.selection?.selection_id ?? ''}:${view.selection?.status ?? ''}:${view.items.filter((i) => i.state === 'REAUTH_REQUIRED').length}` : ''), [view]);
  // B10 Phase 5: when a mechanic edit voids an approval (an item newly needs re-confirmation), the phone moves to the
  // choose screen by itself (autoStep), scrolls to the top so the re-confirm banner and the changed item are in view,
  // and the banner pulses briefly (no motion under prefers-reduced-motion; the banner is role="alert"). No approval
  // logic changes: only a new deliberate tap confirms.
  const reauthCount = view ? view.items.filter((i) => i.state === 'REAUTH_REQUIRED').length : 0;
  const prevReauth = useRef(reauthCount);
  const [attention, setAttention] = useState(false);
  useEffect(() => {
    if (!view || oneTap) return;
    const forced = autoStep(view);
    if (forced) setStep(forced);
    if (reauthCount > prevReauth.current) {
      window.scrollTo({ top: 0, behavior: 'auto' });
      setAttention(true);
      const t = window.setTimeout(() => setAttention(false), 2600);
      prevReauth.current = reauthCount;
      return () => window.clearTimeout(t);
    }
    prevReauth.current = reauthCount;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, oneTap]);

  const bar = (
    <AppBar role={<Tx p={pair('role')} inline />}>
      {view && <UpdatedAgo transport={transport} updatedAt={updatedAt} lang={locale} />}
      <div className="topbar-actions">
        {view?.has_receipt && step !== 'receipt' && (
          <button type="button" className="secondary topbar-receipt" data-action="topbar-receipt" data-guide-target="open-receipt" onClick={() => setStep('receipt')}>
            <Icon name="receipt" size={18} />
            <span lang={cn} className="topbar-receipt-hi">
              {pref === 'en' ? null : RECEIPT_TEXT[cn].receipt}
            </span>
            {pref === 'en' ? <span lang="en">{RECEIPT_TEXT.en.receipt}</span> : showEn && <span lang="en" className="topbar-receipt-en"> · {RECEIPT_TEXT.en.receipt}</span>}
          </button>
        )}
        <DisplayToggle side="customer" pref={pref} onChange={setPref} customerNative={cn} />
        {view && guideAllowed(view.mode) && <GuideToggle />}
      </div>
    </AppBar>
  );

  if (connection === 'unauthorized' || connection === 'gone') {
    return (
      <DisplayProvider side="customer" pref={pref} customerNative={cn}>
        {bar}
        <main className="page customer">
          <h1>
            <T k="title" />
          </h1>
          <Banner tone="pending" icon="link" title={<Bi {...both('openLinkAgain')} locale={locale} />} data={{ neutral: 'link' }}>
            <Bi {...both('invalidLink')} locale={locale} />
          </Banner>
        </main>
      </DisplayProvider>
    );
  }
  if (!view)
    return (
      <DisplayProvider side="customer" pref={pref} customerNative={cn}>
        {bar}
        <main className="page customer" aria-busy="true">
          <Skeleton lines={4} label={t('loading', locale)} />
        </main>
      </DisplayProvider>
    );

  // Writes return the new view: apply it directly (no refetch). Errors re-read state (DEC-30).
  const setBudget = async (paise: number): Promise<boolean> => {
    const voice = voiceBody(getVoiceRun());
    const done = startTiming('budget');
    const r = await command<{ view: CustomerView }>('POST', '/api/me/budget', { amount_paise: paise, ...voice });
    if (r.ok) accept(r.data.view);
    else await refetch();
    done();
    return r.ok;
  };
  // taps-and-stats Task A: one tap on Choose. The selection is created from the ticked items, then confirmed with
  // expected_total_paise = the total the Choose screen showed. If the server's total differs (a price changed
  // meanwhile), nothing is confirmed: the customer lands on Review with the new total and its Confirm button. If the
  // confirm is refused or fails, the existing stale/error banner shows and autoStep leaves one tap to retry.
  const confirmChoice = async (ids: string[], deferred: string[], basis: 'taps' | 'speech', shown: number) => {
    setOneTap(true);
    setBusy(true);
    setConfirmError(null);
    const done = startTiming('confirm');
    try {
      const r = await command<{ view: CustomerView }>('POST', '/api/me/selection', { item_ids: ids, deferred_item_ids: deferred, basis });
      if (!r.ok) {
        setConfirmError('error');
        await refetch();
        return;
      }
      accept(r.data.view);
      const sel = r.data.view.selection;
      if (!sel || sel.status !== 'ACTIVE' || sel.total_paise !== shown) {
        setConfirmError('stale');
        return;
      }
      const c = await command<{ view: CustomerView }>('POST', '/api/me/confirm', { selection_id: sel.selection_id, expected_total_paise: shown });
      if (c.ok) {
        accept(c.data.view);
        setPreset(null);
      } else {
        setConfirmError(c.code === 'STALE_VIEW' || c.status === 409 ? 'stale' : 'error');
        await refetch();
      }
    } finally {
      setBusy(false);
      setOneTap(false);
      done();
    }
  };
  const confirm = async (selectionId: string, total: number) => {
    setBusy(true);
    setConfirmError(null);
    const done = startTiming('confirm');
    const r = await command<{ view: CustomerView }>('POST', '/api/me/confirm', { selection_id: selectionId, expected_total_paise: total });
    setBusy(false);
    if (r.ok) accept(r.data.view);
    else {
      setConfirmError(r.code === 'STALE_VIEW' || r.status === 409 ? 'stale' : 'error');
      await refetch();
    }
    done();
  };

  if (!oneTap) chooseKey.current = `${view.revision}-${preset?.ids.join() ?? ''}`;
  const speakFor = (stage: SpeakStage) => (
    <SpeakPanel
      key={stage}
      stage={stage}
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
      scope={view?.mode === 'sample' ? null : (view?.case_ref ?? null)}
    />
  );

  return (
    <DomainCtx.Provider value={domainOfView(view)}>
    <DisplayProvider side="customer" pref={pref} customerNative={cn}>
      {bar}
      <main className="page customer" data-customer-step={step}>
        <header className="masthead">
          <h1>
            <T k="title" />
          </h1>
          {view.vehicle_label && <p className="muted">{view.vehicle_label}</p>}
        </header>
        <TeluguDraftBanner view={view} />
        {view.mode === 'sample' && !EMBEDDED && <SampleBanner onWhatsReal={() => setWhatsReal((x) => !x)} />}
        {whatsReal && <WhatsReal onClose={() => setWhatsReal(false)} />}
        {step !== 'receipt' && <Stepper label={t('progress', locale)} current={stepIndex(step, view)} steps={STEPS.map((k) => ({ key: k, label: <T k={k} /> }))} />}
        {step !== 'receipt' && <CustomerNextBar next={connection === 'live' ? customerNextStep(view, { ...pageFacts, step }) : null} voiceOn={voiceOn} mode={view.mode} />}
        {!EMBEDDED && step !== 'receipt' && <GuideTour side="customer" mode={view.mode} display />}
        <Banners view={view} connection={connection} locale={locale} attention={attention} />
        {confirmError && (
          <p className="banner banner-stale">{confirmError === 'stale' ? <Bi hi={view.texts.stale.text} en={view.texts.stale.en} /> : <T k="error" />}</p>
        )}
        {step === 'items' && <ItemsScreen view={view} locale={locale} go={setStep} speak={speakFor('ask')} />}
        {step === 'budget' && (
          <BudgetScreen
            view={view}
            locale={locale}
            go={setStep}
            setBudget={setBudget}
            speak={speakFor('budget')}
            onPreset={(ids) => {
              setPreset({ ids, deferred: [], from: 'option' });
              setStep('choose');
            }}
          />
        )}
        {step === 'choose' && (
          <>
            <ChooseScreen key={chooseKey.current} view={view} locale={locale} preset={preset} go={setStep} connection={connection} busy={busy} onConfirm={(ids, deferred, basis, shown) => void confirmChoice(ids, deferred, basis, shown)} />
            {speakFor('choose')}
          </>
        )}
        {step === 'review' && <ReviewScreen view={view} locale={locale} connection={connection} onConfirm={(id, total) => void confirm(id, total)} busy={busy} onChange={() => setStep('choose')} />}
        {step === 'done' && <DoneScreen view={view} locale={locale} go={setStep} />}
        {step === 'receipt' && (
          <section className="screen" data-guide-target="receipt">
            <ReceiptLoader
              url="/api/me/receipt"
              downloadUrl="/api/me/receipt.json"
              primary={pref === 'en' ? 'en' : view.language}
              twin={pref === 'both' && view.language !== 'en' ? 'en' : null}
              extraName={pref === 'en' && view.language !== 'en' ? view.language : null}
              revision={view.revision}
              onBack={() => setStep(autoStep(view) ?? 'items')}
            />
          </section>
        )}
        <DebugOverlay />
      </main>
      <VoiceLayer side="customer" />
    </DisplayProvider>
    </DomainCtx.Provider>
  );
}

/** taps-and-stats Task B: read from this page's DOM only (no state change). */
function readCustomerPage(): Omit<CustomerPageFacts, 'step'> {
  const heard = document.querySelector('.heard[data-intent]')?.getAttribute('data-intent') ?? null;
  const total = document.querySelector('button.confirm[data-confirm-total]')?.getAttribute('data-confirm-total');
  return {
    heard: heard === 'question' || heard === 'budget' || heard === 'selection' || heard === 'confirm_like' || heard === 'unclear' ? heard : null,
    picked: document.querySelectorAll('[data-guide-target="choose-items"] input[type="checkbox"]:checked').length,
    shownTotalPaise: total ? Number(total) : null,
  };
}

/** The bar's words: existing strings only (a string key, the Confirm label, the receipt label) and English phrases. */
function CustomerNextBar({ next, voiceOn, mode }: { next: CustomerNext | null; voiceOn: boolean; mode: string | undefined }) {
  const cn = customerNative();
  let label: React.ReactNode = null;
  if (next?.label.kind === 'key') label = <T k={next.label.key} inline />;
  else if (next?.label.kind === 'confirm') {
    const amount = formatRupees(next.label.amountPaise);
    label = <Tx p={cn === 'te' ? { te: teStr('c.x_confirm_amount', 'Confirm {amount}', { amount }), en: `Confirm ${amount}` } : { hi: `पक्का करें ${amount}`, en: `Confirm ${amount}` }} inline />;
  } else if (next?.label.kind === 'receipt') label = <Tx p={{ [cn]: RECEIPT_TEXT[cn].receipt, en: RECEIPT_TEXT.en.receipt }} inline />;
  return <NextStepBar side="customer" mode={mode} target={next?.target ?? null} label={label} say={voiceOn ? (next?.say ?? []) : []} sayLabel={<T k="lineSay" inline />} />;
}
