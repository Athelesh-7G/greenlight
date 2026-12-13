// Selvam's workspace (FR-M1..M11, M15). He records or types in Tamil, corrects the Tamil transcript (never Hindi),
// decides each finding, sends, and answers questions. No optimistic updates for anything approval-related: the
// screen shows only what the server view says.
// B8: Tamil-primary with English beneath (the display choice: தமிழ் + English | தமிழ் | English; every label is an
// exact pair in ./strings.ts). A modular workspace: a sticky case header with the decision summary, then Findings
// (record or type, finding cards, items, send) and, beside it on wide screens or as tabs on narrow ones,
// Conversation (questions, answers, recordings, transcripts) and Customer & session (link, retention, record).
// The same component is the guided demo's mechanic pane.
import QRCode from 'qrcode';
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { CaseListEntry, FindingView, MechanicItemView, MechanicQuestionView, MechanicView, RateCardEntry } from '../../../server/view-types.ts';
import { api, command, navigate, newCommandId, type ApiResult } from '../lib/api.ts';
import { demoIsSinglePane, requestShowPhone } from '../lib/demo-bridge.ts';
import { AudioButton } from '../lib/AudioButton.tsx';
import { DebugOverlay, readEnabled, startTiming } from '../lib/debug.tsx';
import { useLiveView } from '../lib/live.ts';
import { fmtSeconds, MAX_RECORD_MS, useRecorder, type Recording, type RecorderError } from '../lib/recorder.ts';
import { startSpeechJson, startUpload, type UploadHandle } from '../lib/upload.ts';
import { clearDraft, clearDrafts, loadDraft, saveDraft } from '../lib/drafts.ts';
import type { SpeechFailure } from '../../../src/speech/stt-errors.ts';
import { ReceiptLoader } from '../receipt/ReceiptLoader.tsx';
import { Icon, type IconName } from '../ui/Icon.tsx';
import { AppBar, Banner, Button, Chip, EmptyState, ErrorLine, MicButton, Skeleton, StatusPill, Toast, TranscriptBox, UpdatedAgo, useToast, type Tone } from '../ui/components.tsx';
import type { Provenance } from '../../../src/engine/provenance.ts';
import { EXACT_MATCH_NOTE, provenanceView, type ProvenanceView } from '../../../src/render/provenance-label.ts';
import { clipRecording, leaveSample, useConfig, useScenario, type ClipStatus, type ScenarioSummary } from '../lib/sample.ts';
import { ComputedChip, ProvChip, SampleBanner, WhatsReal } from '../ui/Provenance.tsx';
import { DisplayProvider, DisplayToggle, GlossBlock, useDisplay, useDisplayPref } from '../ui/bilingual.tsx';
import { fill, Tx, txs, type Pair } from '../ui/tx.tsx';
import { DOMAIN_FORM, DOMAIN_LABEL, feedChip, forDomain, forTelugu, G, type GarageDomain, type GKey } from './strings.ts';
import { hindiWorkspacePair } from './hindi-garage-strings.ts';
import { type HiCustomer } from './hindi-mechanic-strings.ts';
import { englishWorkspacePair, type EnCustomer } from './english-mechanic-strings.ts';
import { domainOfCase } from '../../../src/understand/domain-pack.ts';
import { InfoTip } from '../ui/InfoTip.tsx';
import { priceSanity } from './price-sanity.ts';
import { formatRupees } from '../../../src/render/numbers.ts';
import { getVoiceRun, reportVoiceResult, voiceBody } from '../lib/voice/source.ts';
import { VoiceLayer } from '../lib/voice/VoiceLayer.tsx';
import { garageNextStep, type GaragePageFacts } from './next-step.ts';
import { JobNumbers } from './JobNumbers.tsx';
import { NextStepBar, usePageFacts, useVoiceOn } from '../ui/NextStepBar.tsx';
import { guideAllowed, GuideToggle, revealEl } from '../ui/guide.tsx';
import { GuideTour } from '../ui/tour.tsx';
import { publicSafeHref } from '../../../config/branding.ts';

/** B6: what a sample scenario offers to a composer: a recorded clip and/or scenario texts (for example GATE's answer). */
/** B11 1.4: an English gloss for the mechanic's own Tamil, for understanding only (never sent, never in the record). */
function TranscriptGloss({ text }: { text: string }) {
  return (
    <div className="gloss-en transcript-gloss" data-transcript-gloss>
      <p lang="en">{text}</p>
      <span className="gloss-label">English gloss (for your understanding; not part of the record)</span>
    </div>
  );
}

interface SampleSource {
  readonly clip: ClipStatus | null;
  readonly texts: ScenarioSummary['texts'];
}
const provViews = (list: readonly Provenance[] | undefined): ProvenanceView[] => (list ?? []).map(provenanceView);
const EMBEDDED = typeof window !== 'undefined' && window.location.pathname.startsWith('/sample/');

type Status = { login_required: boolean; logged_in: boolean; configured: boolean; sample_case?: string | null; live_clip?: boolean; sample_enabled?: boolean; guided_url?: string | null };

/** Finale Phase 1 (fixes 7, 10): the Live garage screen's options from /api/garage/status (flags only, fetched once). */
type GarageFlags = { live_clip: boolean; guided_url: string | null };
let flagsP: Promise<GarageFlags> | null = null;
function useGarageFlags(): GarageFlags {
  const [f, setF] = useState<GarageFlags>({ live_clip: false, guided_url: null });
  useEffect(() => {
    flagsP ??= api<Status>('GET', '/api/garage/status').then((r) => (r.ok ? { live_clip: r.data.live_clip === true, guided_url: r.data.sample_enabled === true && typeof r.data.guided_url === 'string' ? r.data.guided_url : null } : { live_clip: false, guided_url: null }));
    let on = true;
    void flagsP.then((x) => on && setF(x));
    return () => {
      on = false;
    };
  }, []);
  return f;
}

/** Writes return the new view; apply it at once instead of waiting for SSE or refetching (B3 fix 7). */
const AcceptCtx = createContext<(v: MechanicView) => void>(() => undefined);
function useCmd(override?: (v: MechanicView) => void) {
  const ctx = useContext(AcceptCtx);
  const accept = override ?? ctx;
  return async <T,>(method: 'POST' | 'PATCH' | 'DELETE', url: string, body: Record<string, unknown> = {}, commandId?: string): Promise<ApiResult<T>> => {
    const r = await command<T & { view?: MechanicView }>(method, url, body, commandId);
    if (r.ok && r.data.view) accept(r.data.view);
    return r;
  };
}

// ---------------- B8: bilingual strings with the customer's name filled in ----------------
// DEC-386: `mech` is present ('hi') only in a Hindi-speaking mechanic's case, with its customer language `cust`.
// DEC-387: `nameHi` is the customer's name for the Hindi lines of a Hindi-speaking mechanic's case.
// DEC-397: `mech` is 'en' in an English-speaking mechanic's case (customer Hindi or Telugu): English-only workspace.
type Names = { name: string; nameTa: string; nameHi?: string; domain?: GarageDomain; te?: boolean; mech?: 'hi' | 'en'; cust?: HiCustomer | EnCustomer };
const NamesCtx = createContext<Names>({ name: 'Deepak', nameTa: 'தீபக்' });
/** One workspace string with the case's names filled in: Tamil + English, or (DEC-387) Hindi + English in a Hindi case. */
function garagePair(k: GKey, ctx: Names, vars: Readonly<Record<string, string | number>> = {}): Pair {
  const { domain = 'garage', te = false, mech, cust = 'en', ...names } = ctx;
  const base = mech === 'hi' ? hindiWorkspacePair(k, cust === 'te' ? 'te' : 'en') : mech === 'en' ? englishWorkspacePair(k, cust === 'te' ? 'te' : 'hi', domain) : forTelugu(k, forDomain(G[k], domain), te);
  return fill(base, { ...names, nameHi: names.nameHi ?? names.name, ...vars });
}
/** DEC-386: the case's mechanic language, for the `lang` of his own words and the language-specific controls. */
function useMechLang(): 'ta' | 'hi' | 'en' {
  return useContext(NamesCtx).mech ?? 'ta';
}
/** DEC-236: the RO service is offered only with GL_DOMAIN_RO=1 (/api/config shows domainRo: true only then). */
/** DEC-397: customer languages per mechanic language (server: CUSTOMER_LANGUAGES_FOR, which also rejects the rest). */
const MECH_PAIRS: Readonly<Record<'ta' | 'hi' | 'en', ReadonlyArray<'hi' | 'en' | 'te'>>> = { ta: ['hi', 'en', 'te'], hi: ['en', 'te'], en: ['hi', 'te'] };
const roOffered = (config: unknown): boolean => (config as { domainRo?: unknown } | null)?.domainRo === true;
/** Lane T (DEC-367): Telugu is a choice only when /api/config says telugu: true (the server's review gate). */
const teluguOffered = (config: unknown): boolean => (config as { telugu?: unknown } | null)?.telugu === true;
const teluguDraft = (config: unknown): boolean => (config as { teluguDraft?: unknown } | null)?.teluguDraft === true;
function useG() {
  const ctx = useContext(NamesCtx);
  const d = useDisplay();
  const p = (k: GKey, vars: Readonly<Record<string, string | number>> = {}): Pair => garagePair(k, ctx, vars);
  return { p, s: (k: GKey, vars?: Readonly<Record<string, string | number>>) => txs(p(k, vars), d.pref, d.native) };
}
function GT({ k, vars, inline = false, className }: { k: GKey; vars?: Readonly<Record<string, string | number>>; inline?: boolean; className?: string }) {
  const { p } = useG();
  return <Tx p={p(k, vars)} inline={inline} {...(className ? { className } : {})} />;
}
/** An item name: Tamil from the rate card with the English name beneath (per the display choice). */
function ItemName({ ta, en, hi }: { ta: string | null; en: string | null; hi?: string | null | undefined }) {
  // DEC-386/387: a Hindi-speaking mechanic sees the rate card's Hindi label, never the Tamil one.
  const mechLang = useMechLang();
  if (mechLang === 'hi') return <Tx p={{ en: en ?? hi ?? '', ...(hi ? { hi } : {}) }} className="item-name" />;
  // DEC-397: an English-speaking mechanic sees the rate card's English name only.
  if (mechLang === 'en') return <Tx p={{ en: en ?? ta ?? '' }} className="item-name" />;
  return <Tx p={{ en: en ?? ta ?? '', ...(ta ? { ta } : {}) }} className="item-name" />;
}

type Urgency = 'urgent' | 'can_wait' | 'unspecified';
const URGENCY: ReadonlyArray<{ v: Urgency; k: GKey; icon: IconName }> = [
  { v: 'urgent', k: 'urgencyUrgent', icon: 'flag' },
  { v: 'can_wait', k: 'urgencyCanWait', icon: 'clock' },
  { v: 'unspecified', k: 'urgencyUnspecified', icon: 'minus' },
];
const STATE_TONE: Record<MechanicItemView['state'], Tone> = { PROPOSED: 'muted', SENT: 'pending', APPROVED: 'confirmed', DEFERRED: 'muted', DECLINED: 'muted', REAUTH_REQUIRED: 'stale', REMOVED: 'muted' };
const MIC_ERRORS: Record<RecorderError, GKey> = { insecure: 'micInsecure', unsupported: 'micUnsupported', permission: 'micPermission', no_mic: 'micNone', busy: 'micBusy', too_large: 'micTooLarge', failed: 'micFailed' };
/** Finale Phase 1 (bugs 1, 2, 4): one plain line per speech failure category (never the server's or provider's text). */
export const SPEECH_FAILURE_KEYS: Record<SpeechFailure, GKey> = {
  key_rejected: 'errKeyRejected',
  no_credits: 'errNoCredits',
  too_long: 'errTooLong',
  too_large: 'errTooLarge',
  empty_audio: 'errEmpty',
  unsupported_format: 'errFormat',
  audio_rejected: 'errAudioRejected',
  invalid_upload: 'errInvalidUpload',
  rate_limited: 'errRate',
  unavailable: 'errUnavailable',
  timeout: 'errTimeout',
  offline: 'errOffline',
  cancelled: 'errCancelled',
  nothing_heard: 'errNothing',
  wrong_language: 'errLanguage',
  paused: 'errPaused',
  key_not_set: 'errKeyNotSet',
  needs_key: 'errNeedsKey',
};
const DEBUG = typeof window !== 'undefined' && readEnabled();

/** A message shown to Selvam: either a bilingual pair from the table or a server message (English). */
type Msg = { k: GKey } | { text: string };
function MsgLine({ msg, onRetry }: { msg: Msg | null; onRetry?: () => void }) {
  if (!msg) return null;
  return (
    <p className="status status-stale" role="alert">
      <Icon name="alert" size={18} className="status-icon" />
      {'k' in msg ? <GT k={msg.k} /> : <span>{msg.text}</span>}
      {onRetry && (
        <button type="button" className="link-inline" onClick={onRetry}>
          <GT k="retry" inline />
        </button>
      )}
    </p>
  );
}

function QtyStepper({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const { s } = useG();
  return (
    <div className="qty-stepper" role="group" aria-label={s('quantity')}>
      <button type="button" aria-label={s('less')} onClick={() => onChange(Math.max(1, value - 1))} data-action="qty-less">
        <Icon name="minus" />
      </button>
      <output aria-live="polite">{value}</output>
      <button type="button" aria-label={s('more')} onClick={() => onChange(Math.min(99, value + 1))} data-action="qty-more">
        <Icon name="plus" />
      </button>
    </div>
  );
}

function UrgencyPicker({ value, onChange }: { value: Urgency; onChange: (u: Urgency) => void }) {
  const { s } = useG();
  return (
    <div className="segmented" role="group" aria-label={s('urgency')}>
      {URGENCY.map((u) => (
        <button key={u.v} type="button" aria-pressed={value === u.v} onClick={() => onChange(u.v)} data-action={`urgency-${u.v}`}>
          <Icon name={u.icon} size={16} />
          <GT k={u.k} inline />
        </button>
      ))}
    </div>
  );
}

/** Urgency as the mechanic stated it: an icon and words (never colour alone). */
function UrgencyLabel({ u }: { u: Urgency }) {
  const def = URGENCY.find((x) => x.v === u)!;
  return (
    <span className={`ds-badge ws-urgency ws-urgency-${u}`} data-urgency={u}>
      <Icon name={def.icon} size={14} />
      <GT k={def.k} inline />
    </span>
  );
}

// ---------------- login and case list ----------------
/**
 * guide-heroes-open: the Live garage app bar's extras. The Guide switch (DEC-400; never in the Guided demo) and, when
 * the Guided demo is enabled, a quiet same-origin "Guided demo" link (DEC-401; never a localhost address).
 */
function GarageBarExtras({ mode }: { mode: string | undefined }) {
  const flags = useGarageFlags();
  if (!guideAllowed(mode)) return null;
  const guided = flags.guided_url && publicSafeHref(flags.guided_url, window.location.origin);
  return (
    <>
      {guided && (
        <a className="appbar-guided-link" href={guided} data-action="open-guided" lang="en">
          Guided demo
        </a>
      )}
      <GuideToggle />
    </>
  );
}

function Login({ onDone }: { onDone: () => void }) {
  // Finale Phase 1 (fix 6): the login screen means the session ended (logout or expiry): drop every unsent draft.
  useEffect(() => clearDrafts('garage'), []);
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
          <Button variant="primary" type="submit" icon="lock" loading={busy} loadingText="Checking…" disabled={passcode.length === 0} data-action="login">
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
  const config = useConfig();
  const [cases, setCases] = useState<CaseListEntry[] | null>(null);
  // DEC-236: "/garage?domain=ro" (the home's RO entry) preselects the RO service; it is sent only when offered.
  const [domain, setDomainState] = useState<GarageDomain>(() => (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('domain') === 'ro' ? 'ro' : 'garage'));
  const ro = roOffered(config);
  const formDomain: GarageDomain = ro ? domain : 'garage';
  const [vehicle, setVehicle] = useState(DOMAIN_FORM[domain].subjectDefault);
  const [name, setName] = useState(DOMAIN_FORM[domain].customer);
  const [nameTa, setNameTa] = useState(DOMAIN_FORM[domain].customerTa);
  const setDomain = (d: GarageDomain) => {
    // Untouched defaults follow the domain; anything typed stays.
    const was = DOMAIN_FORM[formDomain];
    const to = DOMAIN_FORM[d];
    if (vehicle === was.subjectDefault) setVehicle(to.subjectDefault);
    if (name === was.customer) setName(to.customer);
    if (nameTa === was.customerTa) setNameTa(to.customerTa);
    setDomainState(d);
  };
  useEffect(() => {
    // The flag is known only after /api/config: without it, an RO preselection falls back to the garage defaults.
    if (config && !ro && domain === 'ro') setDomain('garage');
  }, [config, ro]);
  const [lang, setLang] = useState<'hi' | 'en' | 'te'>('hi');
  // DEC-386: the mechanic's language, per case: Tamil (default) or Hindi; garage only, Live mode only (the Guided demo
  // replays a Tamil mechanic). A Hindi mechanic's customer is English or Telugu, never Hindi.
  // DEC-397: or English (garage and RO, Live mode only). The customer languages follow the pair matrix (MECH_PAIRS).
  // DEC-408: in Live mode the form preselects a Hindi-speaking mechanic (then English, the first customer language offered).
  const [mechState, setMech] = useState<'ta' | 'hi' | 'en'>('hi');
  const liveForm = (config as { mode?: unknown } | null)?.mode === 'live';
  const hindiOffered = liveForm && formDomain === 'garage';
  const mech: 'ta' | 'hi' | 'en' = !liveForm || (mechState === 'hi' && !hindiOffered) ? 'ta' : mechState;
  const custOptions = MECH_PAIRS[mech].filter((c) => c !== 'te' || teluguOffered(config));
  // Default stays Hindi; a choice the matrix (or the Telugu gate) does not offer falls back to the first one offered.
  useEffect(() => {
    if (config && !custOptions.includes(lang) && custOptions[0]) setLang(custOptions[0]);
  }, [config, lang, mech]);
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [busy, setBusy] = useState(false);
  const load = () => void api<{ cases: CaseListEntry[] }>('GET', '/api/cases').then((r) => (r.ok ? (setCases(r.data.cases), setLoadError(false)) : setLoadError(true)));
  useEffect(load, []);
  return (
    <>
      <AppBar role="Garage">
        <GarageBarExtras mode="live" />
      </AppBar>
      <main className="page">
        <header className="masthead">
          <h1>Cases</h1>
          <p className="muted">Start a case, then speak what you found in Tamil.</p>
        </header>
        {config && !config.liveAvailable && (
          <Banner tone="info" icon="info" title="The live workspace needs a speech key" data={{ keyless: 'yes' }}>
            <p>The guided demo shows the full flow with no key. You can still open a case here and type in Tamil; speaking needs a key.</p>
            <a className="button primary small" href="/sample">
              <Icon name="play" size={16} />
              <span>Explore the demo</span>
            </a>
          </Banner>
        )}
        <form
          className="card"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            const r = await cmd<{ case_id: string }>('POST', '/api/cases', {
              vehicle_label: vehicle.trim(),
              customer_language: lang,
              ...(mech !== 'ta' ? { mechanic_language: mech } : {}),
              ...(ro ? { domain: formDomain } : {}),
              ...(name.trim() ? { customer_name: name.trim() } : {}),
              // DEC-387: a Hindi-speaking mechanic's case has no Tamil lines, so no Tamil-script name is sent.
              ...(mech === 'ta' && nameTa.trim() ? { customer_name_ta: nameTa.trim() } : {}),
            });
            setBusy(false);
            if (r.ok) navigate(`/garage/case/${r.data.case_id}`);
            else setError(r.message);
          }}
        >
          <h2>New case</h2>
          {ro && (
            <div className="field">
              <span>Service</span>
              <div className="segmented" role="group" aria-label="Service" data-domain-field="yes">
                {(['garage', 'ro'] as const).map((d) => (
                  <button key={d} type="button" aria-pressed={formDomain === d} onClick={() => setDomain(d)} data-domain={d}>
                    {DOMAIN_LABEL[d].en}
                  </button>
                ))}
              </div>
            </div>
          )}
          <label className="field">
            <span>{DOMAIN_FORM[formDomain].subject.en}</span>
            <input value={vehicle} onChange={(e) => setVehicle(e.target.value)} maxLength={80} />
          </label>
          <label className="field">
            <span>Customer name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
          </label>
          {mech === 'ta' && (
            <label className="field">
              <span>Customer name in Tamil script (for your Tamil lines)</span>
              <input lang="ta" value={nameTa} onChange={(e) => setNameTa(e.target.value)} maxLength={60} />
            </label>
          )}
          {liveForm && (
            <div className="field">
              <span>Mechanic speaks</span>
              <div className="segmented" role="group" aria-label="Mechanic speaks" data-mechanic-language-field="yes">
                <button type="button" aria-pressed={mech === 'ta'} onClick={() => setMech('ta')} data-mechanic-language="ta">
                  <span lang="ta">தமிழ்</span> · Tamil
                </button>
                {hindiOffered && (
                  <button type="button" aria-pressed={mech === 'hi'} onClick={() => setMech('hi')} data-mechanic-language="hi">
                    <span lang="hi">हिन्दी</span> · Hindi
                  </button>
                )}
                <button type="button" aria-pressed={mech === 'en'} onClick={() => setMech('en')} data-mechanic-language="en">
                  English
                </button>
              </div>
              {mech === 'hi' && (
                <p className="hint" data-mechanic-language-note="hi">
                  <span lang="hi">इस केस का वर्कस्पेस हिंदी में होगा।</span> The workspace for this case reads Hindi; the customer reads {teluguOffered(config) ? 'English or Telugu' : 'English'}.
                </p>
              )}
              {mech === 'en' && (
                <p className="hint" data-mechanic-language-note="en">
                  The workspace for this case reads English; the customer reads {teluguOffered(config) ? 'Hindi or Telugu' : 'Hindi'}.
                </p>
              )}
            </div>
          )}
          <div className="field">
            <span>Customer language</span>
            <div className="segmented" role="group" aria-label="Customer language">
              {custOptions.includes('hi') && (
                <button type="button" aria-pressed={lang === 'hi'} onClick={() => setLang('hi')} lang="hi">
                  हिन्दी
                </button>
              )}
              {custOptions.includes('en') && (
                <button type="button" aria-pressed={lang === 'en'} onClick={() => setLang('en')}>
                  English
                </button>
              )}
              {custOptions.includes('te') && (
                // Lane T: Tamil option label "தெலுங்கு" is a DRAFT (needs native Tamil review, lane notes).
                <button type="button" aria-pressed={lang === 'te'} onClick={() => setLang('te')} data-lang-option="te">
                  <span lang="te">తెలుగు</span> · {mech === 'hi' ? <span lang="hi">तेलुगु</span> : mech === 'en' ? 'Telugu' : <span lang="ta">தெலுங்கு</span>}
                  {teluguDraft(config) && <span lang="en"> (draft)</span>}
                </button>
              )}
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
                  <button type="button" className="row-button" onClick={() => navigate(`/garage/case/${c.case_id}`)} data-action="open-case">
                    <span>
                      {c.vehicle_label ?? c.case_id}
                      <span className="twin">
                        {ro ? `${DOMAIN_LABEL[domainOfCase(c.case_id)].en} · ` : ''}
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
/** B8: the source recording of a sample clip (the maintainer's own voice, committed), with its exact provenance. */
function ClipPlayback({ clip, compact = false }: { clip: ClipStatus; compact?: boolean }) {
  const { p, s: str } = useG();
  if (!clip.audio_available) {
    return (
      <span className="line-prov" data-clip-audio="absent">
        <Icon name="info" size={14} />
        <GT k="clipTextOnly" inline />
      </span>
    );
  }
  // B9: "Hear Selvam · 11 s" (whose voice, and how long); the provenance is one tap away, not a repeated label.
  const n = secs(clip.duration_ms);
  const hear = <Tx p={p('playClip')} inline />;
  const label = (
    <span className="hear">
      {hear}
      {n && <span className="hear-secs num"> · 0:{String(n).padStart(2, '0')}</span>}
    </span>
  );
  return (
    <div className="clip-play" data-clip-audio="present">
      <span {...(compact ? {} : { 'data-guide-target': 'play-clip' })}>
        <AudioButton src={`/api/sample/clips/${encodeURIComponent(clip.clip_id)}`} labels={{ listen: label, loading: '…', pause: '❚❚', resume: label, again: label, retry: <GT k="retry" inline /> }} failText={<GT k="errSpeech" />} className="secondary small" bars />
      </span>
      {!compact && clip.voice === 'maintainer' && (
        <span className="clip-prov" data-clip-prov="maintainer">
          <InfoTip label={str('provInfo')}>
            <GT k="maintainerVoice" />
          </InfoTip>
        </span>
      )}
    </div>
  );
}

export function TamilComposer({
  caseId,
  purpose,
  onUse,
  useLabel,
  initialText = null,
  hint = null,
  sample = null,
  listen = false,
  persist = null,
  liveClip = false,
}: {
  /** Finale Phase 1 (fix 7): offer "Send the recorded clip" (GL_LIVE_CLIP=1, Live findings only). */
  liveClip?: boolean;
  listen?: boolean;
  /** Finale Phase 1 (fix 6): keep the unsent transcript in sessionStorage under this slot (text only). */
  persist?: string | null;
  caseId: string;
  purpose: 'findings' | 'answer';
  /** commandId: the id to send with (kept across a refresh until the send succeeds, so a repeat is a duplicate). */
  onUse: (text: string, draftId: string | null, commandId: string) => Promise<boolean>;
  useLabel: GKey;
  initialText?: string | null;
  hint?: GKey | null;
  sample?: SampleSource | null;
}) {
  const mechLang = useMechLang();
  const { s } = useG();
  // Finale Phase 1 (fix 6): an unsent transcript restored after a refresh (never when the parent passes text to edit).
  const restored = useMemo(() => (persist && initialText === null ? loadDraft('garage', caseId, persist) : null), [persist, caseId, initialText]);
  const [draft, setDraft] = useState<{ text: string; original: string | null; id: string | null; prov?: ProvenanceView[]; label?: string; restored?: boolean; clip?: boolean } | null>(
    initialText !== null ? { text: initialText, original: null, id: null } : restored ? { text: restored.text, original: restored.original ?? null, id: restored.draft_id ?? null, restored: true, ...(restored.clip ? { clip: true } : {}) } : null,
  );
  const sendCmd = useRef<string | null>(restored?.send_cmd ?? null);
  useEffect(() => {
    if (!persist) return;
    if (draft) saveDraft('garage', caseId, persist, { text: draft.text, original: draft.original, draft_id: draft.id, send_cmd: sendCmd.current, ...(draft.clip ? { clip: true } : {}) });
    else clearDraft('garage', caseId, persist);
  }, [persist, caseId, draft]);
  // B11 1.4: the English gloss of a recorded voice note or scenario text (scenario data, maintainer-reviewable; never a
  // provider call); shown under the transcript in the English and Tamil + English displays, never part of the record
  const [gloss, setGloss] = useState<string | null>(null);
  const display = useDisplay();
  const [busy, setBusy] = useState<GKey | null>(null);
  const [error, setError] = useState<Msg | null>(null);
  // Finale Phase 1 (bug 2): the last recording and its command id (a Retry reuses the id, so a server result that
  // arrived after a timeout or Cancel is returned again at no cost), whether Retry is offered, and the upload in flight.
  const [last, setLast] = useState<{ rec: Recording; id: string } | null>(null);
  const [canRetry, setCanRetry] = useState(false);
  const inflight = useRef<UploadHandle<{ transcript?: string; provenance?: Provenance[] }> | null>(null);
  useEffect(() => () => inflight.current?.cancel(), []);
  const upload = async (r: Recording, reuseId?: string) => {
    inflight.current?.cancel();
    const id = reuseId ?? newCommandId();
    setLast({ rec: r, id });
    setCanRetry(false);
    setBusy('listening');
    setError(r.capped ? { k: 'capped' } : null);
    // taps-and-stats Task D: the speech-to-text round trip on this device (upload to transcript), for "in numbers".
    const sttDone = startTiming('stt');
    const h = startUpload<{ transcript?: string; provenance?: Provenance[] }>(`/api/cases/${caseId}/turns/audio?purpose=${purpose}`, r, id);
    inflight.current = h;
    const out = await h.done;
    if (inflight.current !== h) return; // cancelled or replaced: a late answer is never used
    if (out.ok) sttDone();
    inflight.current = null;
    setBusy(null);
    if (out.ok) setDraft({ text: out.data.transcript ?? '', original: out.data.transcript ?? '', id, prov: provViews(out.data.provenance) });
    else {
      setError({ k: SPEECH_FAILURE_KEYS[out.failure] });
      setCanRetry(out.retry);
    }
  };
  // Finale Phase 1 (fix 7): the server sends ITS copy of the maintainer's A1 recording through real Saaras; the result
  // is a draft to review like any recording (nothing is submitted until "Use"), visibly labelled "Recorded clip".
  const sendLiveClip = async () => {
    inflight.current?.cancel();
    const id = newCommandId();
    setLast(null);
    setCanRetry(false);
    setGloss(null);
    setBusy('listening');
    setError(null);
    const h = startSpeechJson<{ transcript?: string; provenance?: Provenance[] }>(`/api/cases/${caseId}/live-clip`, { command_id: id });
    inflight.current = h;
    const out = await h.done;
    if (inflight.current !== h) return;
    inflight.current = null;
    setBusy(null);
    if (out.ok) setDraft({ text: out.data.transcript ?? '', original: out.data.transcript ?? '', id, prov: provViews(out.data.provenance), clip: true });
    else setError({ k: SPEECH_FAILURE_KEYS[out.failure] });
  };
  const cancelUpload = () => {
    const h = inflight.current;
    if (!h) return;
    inflight.current = null;
    h.cancel();
    setBusy(null);
    setError({ k: 'errCancelled' });
    setCanRetry(false);
  };
  // B6 Sample mode: the recorded clip goes through the same upload path when its file is here; otherwise the same
  // transcription path looks its recorded transcript up by the clip's audio hash.
  const useClip = async (clip: ClipStatus) => {
    setGloss((clip as ClipStatus & { text_en?: string | null }).text_en ?? null);
    const rec = await clipRecording(clip);
    if (rec) return upload(rec);
    setBusy('readingClip');
    setError(null);
    const id = newCommandId();
    const r = await api<{ transcript: string; provenance: Provenance[] }>('POST', `/api/cases/${caseId}/sample/clip`, { clip_id: clip.clip_id, command_id: id });
    setBusy(null);
    if (r.ok) setDraft({ text: r.data.transcript, original: r.data.transcript, id, prov: provViews(r.data.provenance) });
    else setError({ text: r.message });
  };
  const useText = async (t: ScenarioSummary['texts'][number]) => {
    setGloss(t.text_en ?? null);
    const r = await api<{ text: string }>('POST', `/api/cases/${caseId}/sample/text`, { text_id: t.text_id });
    if (r.ok) setDraft({ text: r.data.text, original: null, id: null, label: t.label });
    else setError({ text: r.message });
  };
  const rec = useRecorder((r) => {
    setGloss(null);
    void upload(r);
  });
  const recording = rec.state.kind === 'recording';
  const elapsed = rec.state.kind === 'recording' ? rec.state.elapsedMs : 0;
  const hasSample = !!sample && (sample.clip?.recorded || sample.texts.length > 0);
  // B9: "Send this voice note" in the Voice notes module asks THIS composer to run its own button's path.
  const latest = useRef({ draft, busy, useClip, sample });
  latest.current = { draft, busy, useClip, sample };
  useEffect(() => {
    if (!listen) return;
    const on = (e: Event) => {
      const l = latest.current;
      if ((e as CustomEvent).detail !== purpose || l.draft || l.busy || !l.sample?.clip?.recorded) return;
      void l.useClip(l.sample.clip);
    };
    window.addEventListener('gl-voice-note', on);
    return () => window.removeEventListener('gl-voice-note', on);
  }, [listen, purpose]);
  return (
    <div className="composer" data-composer={purpose}>
      {!draft && (
        <div className="composer-inputs">
          <div className="composer-voice">
            <MicButton
              recording={recording}
              elapsedMs={elapsed}
              maxMs={MAX_RECORD_MS}
              busy={busy !== null}
              disabled={rec.state.kind === 'requesting' || busy !== null}
              level={rec.level}
              label={<GT k="recordTa" />}
              stopLabel={<GT k="stopTimer" vars={{ time: `${fmtSeconds(elapsed)} / ${fmtSeconds(MAX_RECORD_MS)}` }} />}
              busyLabel={busy ? <GT k={busy} /> : undefined}
              onClick={() => (recording ? rec.stop() : void rec.start())}
              onCancel={recording ? () => rec.cancel() : undefined}
              cancelLabel={<GT k="cancel" inline />}
              onCancelBusy={busy === 'listening' ? cancelUpload : undefined}
              cancelBusyLabel={<GT k="cancelListening" inline />}
              guide={`record-${purpose}`}
            />
            <button type="button" className="secondary small type-instead" onClick={() => {
                setGloss(null);
                setDraft({ text: '', original: null, id: null });
              }} data-action="type-instead" data-guide-target={`type-${purpose}`}>
              <Icon name="edit" size={16} />
              <GT k="typeInstead" inline />
            </button>
          </div>
          {liveClip && (
            <div className="sample-sources live-clip" data-live-clip="available">
              <div className="sample-clip">
                <span className="sample-clip-title">
                  <Icon name="history" size={16} /> <GT k="liveClipTitle" inline />
                  <InfoTip label={s('provInfo')}>
                    <GT k="liveClipNote" />
                  </InfoTip>
                </span>
                <Button variant="secondary" icon="history" disabled={busy !== null} onClick={() => void sendLiveClip()} data-action="send-live-clip">
                  <GT k="liveClipSend" />
                </Button>
              </div>
            </div>
          )}
          {hasSample && (
            <div className="sample-sources" data-sample-sources={purpose}>
              {sample!.clip?.recorded && (
                <div className="sample-clip">
                  <span className="sample-clip-title">
                    <Icon name="history" size={16} /> <GT k="recordedSource" inline />
                  </span>
                  <ClipPlayback clip={sample!.clip} />
                  <Button variant="secondary" icon="history" disabled={busy !== null} onClick={() => void useClip(sample!.clip!)} data-sample="use-clip" data-guide-target={purpose === 'answer' ? 'use-answer-clip' : 'use-clip'}>
                    <GT k={purpose === 'answer' ? 'useAnswerClip' : 'useClip'} />
                  </Button>
                </div>
              )}
              {purpose === 'answer' &&
                sample!.texts.map((t) => (
                  <Button key={t.text_id} variant="secondary" icon="edit" disabled={busy !== null} onClick={() => void useText(t)} data-sample="use-text" data-sample-text={t.text_id} data-guide-target="use-answer-text">
                    {t.label}
                  </Button>
                ))}
            </div>
          )}
        </div>
      )}
      {rec.state.kind === 'error' && <MsgLine msg={{ k: MIC_ERRORS[rec.state.error] }} />}
      <MsgLine msg={error} {...(error && last && canRetry && !draft ? { onRetry: () => void upload(last.rec, last.id) } : {})} />
      {draft && (
        <div className="review-transcript" data-guide-target={`transcript-${purpose}`}>
          {hint && (
            <p className="status status-pending">
              <Icon name="edit" size={18} className="status-icon" />
              <GT k={hint} />
            </p>
          )}
          {(draft.prov?.length ?? 0) > 0 && (
            <div className="chips">
              {draft.prov!.filter((p) => p.stage === 'stt').map((p, i) => (
                <ProvChip key={i} p={p} />
              ))}
            </div>
          )}
          {draft.label && <p className="hint">{draft.label}</p>}
          {draft.clip && (
            <p className="status status-pending" data-input="recorded-clip">
              <Icon name="history" size={18} className="status-icon" />
              <GT k="liveClipTitle" inline />
              <InfoTip label={s('provInfo')}>
                <GT k="liveClipDraft" />
              </InfoTip>
            </p>
          )}
          {draft.restored && (
            <p className="hint" data-draft-restored={purpose}>
              <Icon name="history" size={16} /> <GT k="draftRestored" inline />
            </p>
          )}
          <TranscriptBox label={<GT k={draft.original === null ? 'typeLabel' : 'checkLabel'} />} lang={mechLang} value={draft.text} onChange={(text) => setDraft({ ...draft, text })} heard={draft.original} autoFocus={initialText !== null} />
          {gloss && display.pref !== 'native' && <TranscriptGloss text={gloss} />}
          <div className="actions">
            <Button
              variant="primary"
              data-action="use-transcript"
              data-guide-target={purpose === 'answer' ? 'check-translation' : 'use-transcript'}
              icon={purpose === 'answer' ? 'swap' : 'check'}
              loading={busy !== null}
              loadingText={busy ? <GT k={busy} inline /> : undefined}
              disabled={!draft.text.trim()}
              onClick={async () => {
                setBusy(purpose === 'answer' ? 'translatingChecking' : 'saving');
                // The id is stored with the draft BEFORE the request, so a refresh mid-send repeats the same command.
                const c = sendCmd.current ?? newCommandId();
                sendCmd.current = c;
                if (persist) saveDraft('garage', caseId, persist, { text: draft.text, original: draft.original, draft_id: draft.id, send_cmd: c, ...(draft.clip ? { clip: true } : {}) });
                const ok = await onUse(draft.text.trim(), draft.id, c);
                setBusy(null);
                if (ok) {
                  sendCmd.current = null;
                  // Phase 4 D1: clear the stored draft HERE, not only through the effect: the parent may already have
                  // unmounted this composer (the answer preview replaces it), and an unmounted setDraft never runs.
                  if (persist) clearDraft('garage', caseId, persist);
                  setDraft(null);
                }
              }}
            >
              <GT k={useLabel} />
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                sendCmd.current = null;
                setDraft(null);
              }}
              disabled={busy !== null}
              data-action="discard"
            >
              <GT k="discard" inline />
            </Button>
          </div>
          <span className="sr-only">{s('checkLabel')}</span>
        </div>
      )}
    </div>
  );
}

/** The clause of the transcript that carries this finding (the mechanic's own words, never a generated reason). */
function ownWords(text: string, start: number, end: number): { before: string; hit: string; after: string } {
  const isStop = (ch: string) => /[.!?।\n]/.test(ch);
  let a = start;
  while (a > 0 && !isStop(text[a - 1]!)) a--;
  let b = end;
  while (b < text.length && !isStop(text[b]!)) b++;
  return { before: text.slice(a, start).trimStart(), hit: text.slice(start, end), after: text.slice(end, Math.min(text.length, b + 1)) };
}

function FindingCard({ caseId, f, transcript, card, onError }: { caseId: string; f: FindingView; transcript: string; card: RateCard; onError: (s: string | null) => void }) {
  const mechLang = useMechLang();
  const cmd = useCmd();
  const { s } = useG();
  const [qty, setQty] = useState(1);
  const [urgency, setUrgency] = useState<Urgency>(f.urgency);
  const [editing, setEditing] = useState(false);
  const [mapKey, setMapKey] = useState('');
  const [busy, setBusy] = useState(false);
  const act = async (path: string, body: Record<string, unknown>) => {
    // DEC-203 (D4), DEC-301/305: read synchronously at call time; accept, map and dismiss may be voice-run.
    const voice = voiceBody(getVoiceRun());
    setBusy(true);
    const r = await cmd('POST', `/api/cases/${caseId}/findings/${path}`, { finding_id: f.finding_id, ...body, ...voice });
    setBusy(false);
    onError(r.ok ? null : r.message);
  };
  const price = f.key ? card.find((c) => c.key === f.key) : undefined;
  const words = ownWords(transcript, f.start, f.end);
  return (
    <li className={`finding ws-finding finding-${f.kind}`} data-finding={f.finding_id} data-guide-target="finding">
      <div className="ws-finding-head">
        {f.kind === 'match' ? (
          <strong className="ws-finding-name">
            <ItemName ta={f.label_ta} en={f.label_en} hi={f.label_hi} />
          </strong>
        ) : (
          <strong className="status-pending ws-finding-name">
            <Icon name="alert" size={18} /> <GT k="needsAttention" />
          </strong>
        )}
        <div className="ws-finding-meta">
          {f.kind === 'match' && <UrgencyLabel u={urgency} />}
          {price && (
            <span className="ws-price">
              <strong className="num">{price.price_display}</strong>
              {qty > 1 && <span className="muted"> ×{qty}</span>}
              <Chip kind="rate">
                <GT k="fromRateCard" inline />
              </Chip>
            </span>
          )}
          <StatusPill tone="pending" icon="edit">
            <GT k="proposed" inline />
          </StatusPill>
        </div>
      </div>
      <div className="ws-own-words">
        <span className="ws-own-label">
          <GT k="youSaid" inline />
        </span>
        <p lang={mechLang} className="transcript">
          {words.before}
          <mark>{words.hit}</mark>
          {words.after}
        </p>
      </div>
      {f.kind === 'match' && (
        <>
          {editing && (
            <div className="ws-edit">
              <div className="field">
                <span>
                  <GT k="urgency" inline />
                  {f.urgency !== 'unspecified' && f.urgency_phrase ? <span lang={mechLang}> ({f.urgency_phrase})</span> : null}
                </span>
                <UrgencyPicker value={urgency} onChange={setUrgency} />
              </div>
              <div className="field">
                <span>
                  <GT k="quantity" inline />
                </span>
                <QtyStepper value={qty} onChange={setQty} />
              </div>
            </div>
          )}
          <div className="actions">
            <button type="button" className="primary" disabled={busy} onClick={() => void act('accept', { qty, urgency })} data-action="accept-finding" data-guide-target="accept-finding">
              {busy ? <span className="spinner" aria-hidden="true" /> : <Icon name="check" />}
              <GT k={busy ? 'saving' : 'accept'} inline />
            </button>
            <button type="button" className="secondary" disabled={busy} aria-expanded={editing} onClick={() => setEditing((x) => !x)} data-action="edit-finding">
              <Icon name="edit" size={18} />
              <GT k="edit" inline />
            </button>
            <button type="button" className="secondary" disabled={busy} onClick={() => void act('dismiss', {})} data-action="dismiss-finding" data-guide-target="dismiss-finding">
              <GT k="dismiss" inline />
            </button>
          </div>
        </>
      )}
      {f.kind === 'unmatched' && (
        <div className="actions">
          <select value={mapKey} onChange={(e) => setMapKey(e.target.value)} aria-label={s('mapTo')}>
            <option value="">{s('mapTo')}</option>
            {card.map((c) => (
              <option key={c.key} value={c.key}>
                {mechLang === 'en' ? `${c.label_en} · ${c.price_display}` : `${mechLang === 'hi' ? (c.label_hi ?? c.label_en) : c.label_ta} · ${c.label_en} · ${c.price_display}`}
              </option>
            ))}
          </select>
          <button type="button" className="primary" disabled={!mapKey || busy} onClick={() => void act('map', { key: mapKey })} data-action="map-finding">
            <GT k="map" inline />
          </button>
          <button type="button" className="secondary" disabled={busy} onClick={() => void act('dismiss', {})} data-action="dismiss-finding" data-guide-target="dismiss-finding">
            <GT k="dismiss" inline />
          </button>
        </div>
      )}
    </li>
  );
}
type RateCard = RateCardEntry[];

/** B9: common repairs first as one-tap chips (the rest by search or "All items"); prices from the rate card. */
const COMMON = ['brake_pad_set', 'chain_set', 'horn', 'clutch_cable', 'spark_plug'];
function AddFinding({ caseId, card, onError }: { caseId: string; card: RateCard; onError: (s: string | null) => void }) {
  const cmd = useCmd();
  const { s } = useG();
  const [query, setQuery] = useState('');
  const [all, setAll] = useState(false);
  const [key, setKey] = useState<string | null>(null);
  const [qty, setQty] = useState(1);
  const [urgency, setUrgency] = useState<Urgency>('unspecified');
  const [busy, setBusy] = useState(false);
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q) return card.filter((c) => c.label_en.toLowerCase().includes(q) || c.label_ta.includes(query.trim()) || (c.label_hi ?? '').includes(query.trim()) || c.aliases.some((a) => a.toLowerCase().includes(q)) || (c.aliases_hi ?? []).some((a) => a.toLowerCase().includes(q)));
    const common = card.filter((c) => COMMON.includes(c.key));
    return all ? [...common, ...card.filter((c) => !COMMON.includes(c.key))] : common;
  }, [query, card, all]);
  const chosen = card.find((c) => c.key === key);
  return (
    <div className="ws-add" data-guide-target="add-item">
      <input className="search" placeholder={s('searchCard')} value={query} onChange={(e) => setQuery(e.target.value)} aria-label={s('searchLabel')} />
      <ul className="picker picker-chips">
        {matches.map((c) => (
          <li key={c.key}>
            <button type="button" className={`pick${key === c.key ? ' on' : ''}`} aria-pressed={key === c.key} onClick={() => setKey(c.key)}>
              <ItemName ta={c.label_ta} en={c.label_en} hi={c.label_hi} />
              <span className="num">{c.price_display}</span>
            </button>
          </li>
        ))}
        {!query && !all && card.length > COMMON.length && (
          <li>
            <button type="button" className="ghost small" onClick={() => setAll(true)} data-action="all-items">
              <Icon name="plus" size={16} /> <GT k="allItems" vars={{ n: card.length }} inline />
            </button>
          </li>
        )}
      </ul>
      {chosen && (
        <div className="ws-add-row">
          <div className="field">
            <span>
              <GT k="quantity" inline />
            </span>
            <QtyStepper value={qty} onChange={setQty} />
          </div>
          <div className="field">
            <span>
              <GT k="urgencyYouDecide" inline />
            </span>
            <UrgencyPicker value={urgency} onChange={setUrgency} />
          </div>
        </div>
      )}
      <Button
        variant="primary"
        icon="plus"
        loading={busy}
        loadingText={<GT k="adding" inline />}
        disabled={!chosen}
        data-action="add-item"
        onClick={async () => {
          const run = getVoiceRun();
          const voice = voiceBody(run);
          if (!chosen) {
            if (run) reportVoiceResult(run.commandId, { ok: false, code: 'NO_ITEM', message: 'Pick an item first' });
            return;
          }
          setBusy(true);
          const r = await cmd('POST', `/api/cases/${caseId}/items`, { key: chosen.key, qty, urgency, ...voice });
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
        {chosen ? <GT k="addItem" vars={{ item: chosen.label_en }} /> : <GT k="chooseItem" />}
      </Button>
    </div>
  );
}

// ---------------- B9: modules, info tips and voice notes ----------------
type Accent = 'amber' | 'blue' | 'violet' | 'teal' | 'green' | 'neutral';
/** A workspace module: accent edge + icon + title + one-line caption; open by default; the collapse choice is
 * remembered on this device (try/catch storage). Colour is never the only cue: each has an icon and a title. */
function Module({ id, accent, icon, title, caption, children, guide, anchor }: { id: string; accent: Accent; icon: IconName; title: ReactNode; caption?: ReactNode; children: ReactNode; guide?: string; anchor?: string }) {
  const { s } = useG();
  const KEY = `gl-ws-collapsed-${id}`;
  const [open, setOpen] = useState(() => {
    try {
      return window.localStorage.getItem(KEY) !== '1';
    } catch {
      return true;
    }
  });
  const toggle = () => {
    setOpen((o) => {
      try {
        window.localStorage.setItem(KEY, o ? '1' : '0');
      } catch {
        /* this page only */
      }
      return !o;
    });
  };
  const hid = `ws-mod-${id}`;
  return (
    <section className={`ws-module ws-mod accent-${accent}`} aria-labelledby={hid} data-module={id} {...(guide ? { 'data-guide-target': guide } : {})} {...(anchor ? { id: anchor } : {})}>
      <header className="ws-mod-head">
        <span className="ws-mod-icon" aria-hidden="true">
          <Icon name={icon} size={18} />
        </span>
        <h2 id={hid}>{title}</h2>
        {/* Phase 4 D7: the section caption is a helpful instruction, so it lives in the (i), not in the flow */}
        {caption && (
          <InfoTip label={s('aboutThis')}>
            <span className="ws-caption">{caption}</span>
          </InfoTip>
        )}
        <button type="button" className="ghost small ws-mod-toggle" data-action="module-toggle" aria-expanded={open} aria-controls={`${hid}-body`} onClick={toggle} aria-label={s(open ? 'collapse' : 'expand')}>
          <span className={`ws-chev${open ? ' open' : ''}`} aria-hidden="true" />
        </button>
      </header>
      {open && (
        <div className="ws-mod-body" id={`${hid}-body`}>
          {children}
        </div>
      )}
    </section>
  );
}

/** Phase 4 D7: a reviewed sentence moved out of the flow into an (i). */
function NoteTip({ k }: { k: GKey }) {
  const { s } = useG();
  return (
    <InfoTip label={s('aboutThis')}>
      <GT k={k} />
    </InfoTip>
  );
}

const secs = (ms: number | null) => (ms ? Math.max(1, Math.round(ms / 1000)) : null);

/** B9 3.4: every voice in this case, who speaks, how long, play where an actual audio file exists (A9), and the
 * action it feeds. "Send this voice note" asks the composer to run its own normal path (the same code as its button). */
function VoiceNotes({ scenario, canReply }: { scenario: ScenarioSummary; canReply: boolean }) {
  const { s } = useG();
  const display = useDisplay();
  const feed = (purpose: 'findings' | 'answer') => window.dispatchEvent(new CustomEvent('gl-voice-note', { detail: purpose }));
  const rows: Array<{ id: string; who: GKey; clip: ClipStatus | null; action: (() => void) | null; actionNote: GKey | null }> = [];
  if (scenario.findings.recorded) rows.push({ id: 'findings', who: 'vnFindings', clip: scenario.findings, action: () => feed('findings'), actionNote: null });
  if (scenario.answer?.kind === 'clip' && scenario.answer.recorded) rows.push({ id: 'answer', who: 'vnReply', clip: scenario.answer, action: canReply ? () => feed('answer') : null, actionNote: canReply ? null : 'vnAfterQuestion' });
  const lineKey: Record<string, GKey> = { question: 'vnCustomerQuestion', budget: 'vnCustomerBudget', selection: 'vnCustomerSelection' };
  return (
    <ul className="plain-list voice-notes">
      {rows.map((r) => (
        <li key={r.id} className="vn" data-voice-note={r.id}>
          <span className="vn-icon" aria-hidden="true">
            <Icon name="mic" size={18} />
          </span>
          <span className="vn-main">
            <GT k={r.who} />
            <span className="vn-meta">
              {secs(r.clip?.duration_ms ?? null) && <GT k="clipSecs" vars={{ secs: secs(r.clip?.duration_ms ?? null)! }} inline />}
              <InfoTip label={s('provInfo')}>
                <GT k="maintainerVoice" />
              </InfoTip>
            </span>
            {display.pref !== 'native' && (r.clip as (ClipStatus & { text_en?: string | null }) | null)?.text_en && (
              <span lang="en" className="vn-text-en" data-voice-note-gloss>
                {(r.clip as ClipStatus & { text_en?: string | null }).text_en}
              </span>
            )}
          </span>
          <span className="vn-actions">
            {r.clip?.audio_available && <ClipPlayback clip={r.clip} compact />}
            {r.action ? (
              <button type="button" className="secondary small" onClick={r.action} data-action="voice-note-send" data-voice-note-send={r.id}>
                <Icon name="arrow-right" size={16} />
                <GT k="vnSend" inline />
              </button>
            ) : (
              r.actionNote && (
                <span className="hint">
                  <GT k={r.actionNote} inline />
                </span>
              )
            )}
          </span>
        </li>
      ))}
      {scenario.customer_lines.map((l) => (
        <li key={l.line_id} className="vn vn-text" data-voice-note={`customer-${l.line_id}`}>
          <span className="vn-icon vn-icon-customer" aria-hidden="true">
            <Icon name="phone" size={18} />
          </span>
          <span className="vn-main">
            <GT k={lineKey[l.line_id] ?? 'vnCustomerQuestion'} />
            <span lang="hi" className="vn-text-hi">
              {l.text_hi}
            </span>
            {l.text_en && (
              <span lang="en" className="vn-text-en">
                {l.text_en}
              </span>
            )}
          </span>
          <span className="vn-actions">
            <InfoTip label={s('provInfo')}>
              <GT k="vnCustomer" />
            </InfoTip>
          </span>
        </li>
      ))}
    </ul>
  );
}

// ---------------- reasons: Tamil check and Translate again ----------------
interface CheckView {
  ok: boolean;
  issues: readonly { kind: string; detail: string }[];
  notices?: readonly { kind: string; detail: string }[] | undefined;
}
/** Finale Phase 2 (A3): the deterministic screens get a bilingual line; the older meaning checks name what changed in English. */
function riskKey(i: { kind: string; detail: string }, mech: 'ta' | 'hi' | 'en' = 'ta'): GKey | null {
  // DEC-386: a Hindi case's script screen names its own problem in the detail (Telugu with Hindi letters).
  // DEC-397: so does an English case's (the Hindi or Telugu not in its own script).
  if (mech !== 'ta' && i.kind === 'script_leak') return null;
  if (i.kind === 'sensitive_added') return 'riskSensitiveAdded';
  if (i.kind === 'source_mismatch') return 'riskSource';
  if (i.kind === 'added_content') return i.detail.startsWith('Read back') ? 'riskAddedBack' : 'riskAddedHindi';
  if (i.kind === 'script_leak') return i.detail.includes('Tamil letters') ? 'riskLeakTamil' : 'riskLeakTanglish';
  return null;
}
function Issues({ issues }: { issues: CheckView['issues'] }) {
  const mech = useMechLang();
  // The check's details are English (they name what changed); the heading above them is bilingual.
  return (
    <ul lang="en">
      {issues.map((i) => {
        const k = riskKey(i, mech);
        return (
          <li key={i.kind + i.detail} data-issue={i.kind}>
            {k ? <GT k={k} /> : i.detail}
          </li>
        );
      })}
    </ul>
  );
}
/** Never blocking: sensitive wording that Selvam said himself will be shown to the customer as said; and, with
 * GL_SECOND_TRANSLATOR=1, the "Cross-check" warning that a second translation differs on an anchor (shown only, not
 * recorded; the Hindi the customer gets is unchanged). */
function Notices({ check }: { check: CheckView | null | undefined }) {
  if (!check?.notices?.length) return null;
  const said = check.notices.some((n) => n.kind === 'sensitive_as_said');
  const cross = check.notices.filter((n) => n.kind === 'anchor_cross_check');
  return (
    <>
      {said && (
        <p className="status status-neutral" data-gate-notice="sensitive_as_said">
          <Icon name="info" size={18} className="status-icon" />
          <GT k="riskSensitiveSaid" />
        </p>
      )}
      {cross.map((n) => (
        <div key={n.detail} className="status status-neutral" data-gate-notice="anchor_cross_check" role="note">
          <Icon name="alert" size={18} className="status-icon" />
          <div>
            <strong>
              <GT k="crossCheck" inline />
            </strong>
            <GT k="crossCheckHint" />
            <p lang="en">{n.detail}</p>
          </div>
        </div>
      ))}
    </>
  );
}

/** Batch E (E3, DEC-190): `foldCheck` (Live cases) puts a passing Tamil check inside the (i) of "Machine-translated ·
 * Deepak sees"; it stays inline when a detector warns, when the check did not run or failed, or when there is no (i). */
export function ReasonBlock({ caseId, item, foldCheck = false }: { caseId: string; item: MechanicItemView; customer?: string; foldCheck?: boolean }) {
  const mechLang = useMechLang();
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
    // DEC-303: applying a previewed reason translation may be voice-run (read synchronously, before the first await).
    const voice = voiceBody(getVoiceRun());
    setPhase({ kind: 'busy', what: 'apply' });
    const res = await cmd('POST', `/api/cases/${caseId}/items/${item.item_id}/reason/apply`, { preview_id: previewId, ...voice });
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
  // A cross-check notice asks him to read the Tamil read-back, so it keeps the read-back inline (not folded).
  const crossNote = r.check?.status === 'ok' && !!r.check.notices?.some((n) => n.kind === 'anchor_cross_check');
  const folded = foldCheck && r.check?.status === 'ok' && !warn && !crossNote && !!r.provenance;
  return (
    <div className="reason-pair">
      <div className="said">
        <Chip kind="said">
          <GT k="selvamSaid" inline />
        </Chip>
        <GlossBlock text={r.source} lang={mechLang} gloss={r.gloss} retryUrl={`/api/cases/${caseId}/gloss/retry`} />
      </div>
      {r.status === 'ok' && (
        <div className={`seen${warn ? ' warn' : ''}`}>
          <span className="chips">
            <Chip kind="machine">
              <GT k="machineSees" inline />
            </Chip>
            <ProvChip
              p={r.provenance}
              details={
                folded && r.check?.status === 'ok' ? (
                  <>
                    <dt>
                      <GT k="tamilCheck" inline />
                    </dt>
                    <dd lang={mechLang} data-reason-check="in-info">
                      {r.check.back}
                    </dd>
                  </>
                ) : undefined
              }
            />
          </span>
          <span lang="hi">{r.translated}</span>
          {r.provenance?.match_label && <span className="hint">{EXACT_MATCH_NOTE}</span>}
          {r.check?.status === 'ok' && !folded && (
            <span className="hint">
              <strong>
                <GT k="tamilCheck" inline />:
              </strong>{' '}
              <span lang={mechLang}>{r.check.back}</span>
            </span>
          )}
          {r.check?.status === 'ok' && <Notices check={{ ok: r.check.ok ?? true, issues: r.check.issues, ...(r.check.notices ? { notices: r.check.notices } : {}) }} />}
          {warn && (
            <span className="status status-stale">
              <Icon name="alert" size={18} className="status-icon" />
              <span>
                <GT k="mayChange" />
                <Issues issues={r.check!.issues} />
              </span>
            </span>
          )}
          {r.check && r.check.status !== 'ok' && (
            // Phase 4 D6: one calm line for a check that did not run or failed; Retry runs it now (never blocks Send)
            <span className="hint" data-reason-check="unavailable">
              <GT k="tamilCheckUnavailable" inline /> ·{' '}
              <button type="button" className="link-inline" disabled={busy} data-action="reason-check-retry" onClick={() => void checkTamil()}>
                <GT k={phase.kind === 'busy' && phase.what === 'check' ? 'checking' : 'retry'} inline />
              </button>
            </span>
          )}
        </div>
      )}
      {r.status === 'not_sent' && (
        <p className="hint">
          <GT k="translatedOnSend" />
        </p>
      )}
      {(r.status === 'failed' || r.status === 'rejected') && (
        <div className="failed" role="status">
          <span>
            <strong>
              <GT k="reasonNotShown" />
            </strong>{' '}
            {r.message ?? 'Not translated.'} <GT k="seesItemOnly" />
          </span>
          {DEBUG && (
            <code className="hint" data-debug="reason">
              category={r.category ?? '-'} http={r.http_status ?? '-'}
            </code>
          )}
        </div>
      )}
      {showAgain && phase.kind !== 'preview' && (
        <Button variant="secondary" small icon="refresh" loading={busy && phase.kind === 'busy' && phase.what === 'preview'} loadingText={<GT k="translating" inline />} onClick={() => void again()} data-action="translate-again">
          <GT k="translateAgain" inline />
        </Button>
      )}
      {phase.kind === 'preview' && (
        <div className={`preview${phase.check.ok ? '' : ' warn'}`} data-reason-preview>
          <span className="label">
            <Icon name="swap" size={16} /> <GT k="newWouldSee" inline />
          </span>
          <span lang="hi">{phase.translated}</span>
          <div className="tamil-check">
            <span className="label">
              <GT k="tamilCheck" inline />
            </span>
            {phase.back ? <span lang={mechLang}>{phase.back}</span> : <GT k="noTamilCheck" />}
          </div>
          <Notices check={phase.check} />
          {!phase.check.ok && (
            <div className="gate">
              <strong>
                <GT k="mayChange" />
              </strong>
              <Issues issues={phase.check.issues} />
            </div>
          )}
          <div className="actions">
            <Button variant="primary" icon="check" onClick={() => void apply(phase.preview_id)} data-action="apply-reason">
              <GT k="useThisTranslation" inline />
            </Button>
            <Button variant="secondary" onClick={() => setPhase({ kind: 'idle' })} data-action="keep-reason">
              <GT k="keepCurrent" inline />
            </Button>
          </div>
        </div>
      )}
      {phase.kind === 'busy' && phase.what === 'apply' && (
        <p className="hint">
          <span className="spinner" aria-hidden="true" /> <GT k="saving" inline />
        </p>
      )}
      {phase.kind === 'error' && <ErrorLine text={phase.message} onRetry={phase.retry} />}
    </div>
  );
}

/** DEC-350: the price-sanity note (mechanic only, computed at render time, never stored, never blocks). */
export function PriceSanityNote({ item }: { item: Pick<MechanicItemView, 'unit_price_paise' | 'card_unit_price_paise'> }) {
  const n = priceSanity(item.unit_price_paise, item.card_unit_price_paise);
  if (!n) return null;
  return (
    <p className="status status-pending price-sanity" data-price-sanity="">
      <Icon name="alert" size={18} className="status-icon" />
      <span>
        <GT k="priceSanity" vars={{ card: formatRupees(n.card_paise), set: formatRupees(n.set_paise) }} />
      </span>
    </p>
  );
}

export function ItemCard({ caseId, item, inSelection, onError, foldCheck = false }: { caseId: string; item: MechanicItemView; inSelection: boolean; customer?: string; onError: (s: string | null) => void; foldCheck?: boolean }) {
  const cmd = useCmd();
  const { s } = useG();
  const [editing, setEditing] = useState(false);
  const [price, setPrice] = useState(String(item.unit_price_paise / 100));
  const [qty, setQty] = useState(item.qty);
  const [busy, setBusy] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const sensitive = item.state === 'APPROVED' || inSelection;
  const save = async () => {
    const voice = getVoiceRun();
    const rupees = Number(price);
    if (!Number.isFinite(rupees) || rupees < 0) {
      if (voice) reportVoiceResult(voice.commandId, { ok: false, code: 'INVALID_MONEY', message: s('enterPrice') });
      return onError(s('enterPrice'));
    }
    const paise = Math.round(rupees * 100);
    const body: Record<string, unknown> = { expected_version: item.version };
    if (paise !== item.unit_price_paise) body['unit_price_paise'] = paise;
    if (qty !== item.qty) body['qty'] = qty;
    if (Object.keys(body).length === 1) {
      if (voice) reportVoiceResult(voice.commandId, { ok: false, code: 'NO_CHANGE', message: 'Nothing changed' });
      return setEditing(false);
    }
    // GL-6, DEC-302: a voice-run save may change the quantity only. A changed price is committed by a tap (or Enter),
    // never by voice: the voice save is refused here and nothing is sent.
    if (voice && body['unit_price_paise'] !== undefined) {
      reportVoiceResult(voice.commandId, { ok: false, code: 'VOICE_QTY_ONLY', message: 'A price is typed.' });
      return;
    }
    if (voice) Object.assign(body, voiceBody(voice));
    setBusy(true);
    const r = await cmd('PATCH', `/api/cases/${caseId}/items/${item.item_id}`, body);
    setBusy(false);
    onError(r.ok ? null : r.message);
    if (r.ok) setEditing(false);
  };
  return (
    <li className="item-card" data-item-state={item.state} data-item-id={item.item_id}>
      <div className="item-head">
        <div className="item-main">
          <strong>
            <ItemName ta={item.label_ta} en={item.label_en} hi={item.label_hi} />
          </strong>
          <div className="chips">
            <StatusPill tone={STATE_TONE[item.state]}>
              <GT k={`st${item.state}` as GKey} inline />
            </StatusPill>
            <Chip kind="rate">
              <GT k={item.price_source === 'rate_card' ? 'fromRateCard' : 'yourPrice'} inline />
            </Chip>
            {item.urgency === 'urgent' && <UrgencyLabel u="urgent" />}
            {item.urgency === 'can_wait' && <UrgencyLabel u="can_wait" />}
            {item.version > 1 && <Chip>v{item.version}</Chip>}
          </div>
        </div>
        <div className="item-price" data-item-key={item.key}>
          <strong>{item.price_display}</strong>
          {item.qty > 1 && <span className="muted">×{item.qty}</span>}
        </div>
      </div>
      <PriceSanityNote item={item} />
      <ReasonBlock caseId={caseId} item={item} foldCheck={foldCheck} />
      {editing ? (
        <div className="edit">
          {sensitive && (
            <p className="status status-pending" role="alert">
              <Icon name="alert" size={18} className="status-icon" />
              <span>
                <GT k="changeWarn" />
                {inSelection && <GT k="changeWarnSel" />}
              </span>
            </p>
          )}
          <label className="field" data-guide-target="price-input">
            <span>
              <GT k="unitPrice" inline />
            </span>
            <input
              inputMode="decimal"
              value={price}
              onChange={(e) => setPrice(e.target.value.replace(/[^0-9.]/g, ''))}
              onKeyDown={(e) => {
                // DEC-302: Enter commits like the Set tap (a voice-filled price is committed only by the person).
                if (e.key === 'Enter' && !busy) void save();
              }}
              data-field="price"
              data-initial={String(item.unit_price_paise / 100)}
            />
          </label>
          <div className="field">
            <span>
              <GT k="quantity" inline />
            </span>
            <QtyStepper value={qty} onChange={setQty} />
          </div>
          <div className="actions">
            <button type="button" className="primary" disabled={busy} onClick={() => void save()} data-action="apply-change" data-guide-target="apply-change">
              {busy ? <span className="spinner" aria-hidden="true" /> : null}
              <GT k={busy ? 'saving' : 'applyChange'} inline />
            </button>
            <button type="button" className="secondary" onClick={() => setEditing(false)}>
              <GT k="cancel" inline />
            </button>
          </div>
        </div>
      ) : (
        <div className="actions">
          <button type="button" className="secondary small" onClick={() => setEditing(true)} data-action="edit-item" data-key={item.key} data-guide-target={`edit-item-${item.key}`}>
            <Icon name="edit" size={18} />
            <GT k="edit" inline />
          </button>
          {confirmRemove ? (
            <button
              type="button"
              className="danger small"
              disabled={busy}
              data-action="confirm-remove-item"
              onClick={async () => {
                // DEC-301: removal may be spoken (read synchronously, before the first await).
                const voice = voiceBody(getVoiceRun());
                setBusy(true);
                const r = await cmd('DELETE', `/api/cases/${caseId}/items/${item.item_id}`, voice);
                setBusy(false);
                onError(r.ok ? null : r.message);
              }}
            >
              <GT k={sensitive ? 'removeVoids' : 'yesRemove'} inline />
            </button>
          ) : (
            <button type="button" className="secondary small" onClick={() => setConfirmRemove(true)} data-action="remove-item">
              <GT k="remove" inline />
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
  /** Finale Phase 1: restored from this tab's storage after a refresh. */
  restored?: boolean;
}

export function QuestionCard({ caseId, q, onError, sample = null, primary = false, persist = false }: { caseId: string; q: MechanicQuestionView; customer?: string; onError: (s: string | null) => void; sample?: SampleSource | null; primary?: boolean; persist?: boolean }) {
  const mechLang = useMechLang();
  const display = useDisplay();
  const cmd = useCmd();
  // Finale Phase 1 (fix 6): the unsent answer preview survives a refresh (text, ids and the check; the server keeps the
  // preview itself for 5 minutes, and Send says so if it has expired). sendCmd is stored before Send goes out.
  const slot = `preview:${q.question_id}`;
  const [preview, setPreviewState] = useState<AnswerPreview | null>(() => {
    const r = persist ? loadDraft('garage', caseId, slot) : null;
    return r?.preview ? { text: r.text, draftId: r.draft_id ?? null, preview_id: r.preview.preview_id, translated: r.preview.translated, back: r.preview.back, check: r.preview.check, provenance: null, restored: true } : null;
  });
  const sendCmd = useRef<string | null>(persist ? (loadDraft('garage', caseId, slot)?.send_cmd ?? null) : null);
  const setPreview = (p: AnswerPreview | null) => {
    setPreviewState(p);
    if (!p) sendCmd.current = null; // a new answer always gets a new command id
    if (!persist) return;
    if (!p) clearDraft('garage', caseId, slot);
    else saveDraft('garage', caseId, slot, { text: p.text, draft_id: p.draftId, send_cmd: sendCmd.current, preview: { preview_id: p.preview_id, translated: p.translated, back: p.back, check: { ok: p.check.ok, issues: p.check.issues.map((i) => ({ kind: i.kind, detail: i.detail })), ...(p.check.notices?.length ? { notices: p.check.notices.map((n) => ({ kind: n.kind, detail: n.detail })) } : {}) } } });
  };
  // B11 1.4: the scenario's English gloss of the reply (the recorded voice reply, or the typed scenario text)
  const previewGloss = preview ? ((sample?.clip as (ClipStatus & { text_en?: string | null }) | null)?.text_en ?? sample?.texts.find((t) => t.text_ta.trim() === preview.text.trim())?.text_en ?? null) : null;
  const [override, setOverride] = useState(false);
  const [sending, setSending] = useState(false);
  const [again, setAgain] = useState(false);
  const [edit, setEdit] = useState<{ text: string; hint: GKey | null } | null>(null);
  const [composerKey, setComposerKey] = useState(0);
  const runPreview = async (text: string, draftId: string | null): Promise<boolean> => {
    // FR-M10 + B5: translate, read it back into Tamil and check the meaning before anything can be sent.
    const r = await api<{ preview_id: string; translated: string; back_translation: string | null; check: CheckView; provenance?: Provenance | null }>('POST', `/api/cases/${caseId}/answers/preview`, { text, question_id: q.question_id });
    onError(r.ok ? null : r.message);
    if (r.ok) {
      // Phase 4 D1: the words now live in the preview slot only; the composer's slot must not bring them back later
      if (persist) clearDraft('garage', caseId, `answer:${q.question_id}`);
      setPreview({ text, draftId, preview_id: r.data.preview_id, translated: r.data.translated, back: r.data.back_translation, check: r.data.check, provenance: r.data.provenance ? provenanceView(r.data.provenance) : null });
      setOverride(false);
      setEdit(null);
    }
    return r.ok;
  };
  const canSend = !!preview && (preview.check.ok || override);
  const unanswered = q.answers.length === 0;
  return (
    <li className="qa ws-question" data-question={q.question_id} data-answered={unanswered ? 'no' : 'yes'} data-guide-target={unanswered ? 'question-open' : 'question'}>
      <span className="chips">
        <Chip kind="machine">
          <GT k="fromHindi" inline />
        </Chip>
        {q.provenance.map((p, i) => (
          <ProvChip key={i} p={p} />
        ))}
      </span>
      {q.translated ? (
        <GlossBlock text={q.translated} lang={mechLang} gloss={q.gloss} retryUrl={`/api/cases/${caseId}/gloss/retry`} className="q-text" />
      ) : (
        <p className="q-text">
          <GT k="qNotTranslated" />
        </p>
      )}
      <p className="hint dir-line" data-dir="in">
        <Icon name="arrow-right" size={14} /> <GT k="questionDir" inline />
      </p>
      <p className="hint">
        <GT k="customerSaid" inline />: <span lang="hi">{q.original}</span>
      </p>
      {q.answers.map((a) => (
        <div key={a.answer_id} className="answer">
          <p className="hint dir-line" data-dir="out">
            <Icon name="arrow-left" size={14} /> <GT k="answerDir" inline />
          </p>
          <Chip kind="said">
            <GT k="youAnswered" inline />
          </Chip>
          <GlossBlock text={a.text} lang={mechLang} gloss={a.gloss} retryUrl={`/api/cases/${caseId}/gloss/retry`} />
          <span className="chips">
            <Chip kind="machine">
              <GT k="customerHears" inline />
            </Chip>
            <ProvChip p={a.provenance} />
          </span>
          <span lang="hi">{a.translated}</span>
        </div>
      ))}
      {!preview && <TamilComposer key={composerKey} caseId={caseId} purpose="answer" persist={persist ? `answer:${q.question_id}` : null} useLabel="checkTranslation" initialText={edit?.text ?? null} hint={edit?.hint ?? null} onUse={runPreview} sample={sample} listen={primary} />}
      {preview && (
        <div className={`preview${preview.check.ok ? '' : ' warn'}`} data-guide-target="answer-preview">
          <div>
            <span className="label">
              <GT k="yourAnswer" inline />
            </span>
            {/* B9: Selvam's own words under review (like the transcript field); the English gloss comes with the sent answer. */}
            <p lang={mechLang} data-bilingual-exempt="own-words">
              {preview.text}
            </p>
            {previewGloss && display.pref !== 'native' && <TranscriptGloss text={previewGloss} />}
            {preview.restored && (
              <p className="hint" data-draft-restored="preview">
                <Icon name="history" size={16} /> <GT k="draftRestored" inline />
              </p>
            )}
          </div>
          <div className="tamil-check">
            <span className="label">
              <Icon name="swap" size={16} /> <GT k="tamilCheckBack" inline />
            </span>
            {preview.back ? <p lang={mechLang}>{preview.back}</p> : <GT k="noTamilCheck" />}
          </div>
          <div>
            <span className="label">
              <Icon name="swap" size={16} /> <GT k="willSee" inline /> <ProvChip p={preview.provenance} />
            </span>
            <p lang="hi">{preview.translated}</p>
            {preview.provenance?.match_label && <p className="hint">{EXACT_MATCH_NOTE}</p>}
          </div>
          <Notices check={preview.check} />
          {preview.check.ok ? (
            <p className="status status-neutral" data-gate="pass">
              <Icon name="check" size={18} className="status-icon" />
              <GT k="gatePass" />
            </p>
          ) : (
            <div className="gate" data-gate="warn" role="alert">
              <strong>
                <Icon name="alert" size={18} /> <GT k="mayChange" />
              </strong>
              <Issues issues={preview.check.issues} />
              <div className="actions">
                <Button
                  variant="secondary"
                  small
                  icon="refresh"
                  loading={again}
                  loadingText={<GT k="translating" inline />}
                  data-action="translate-again"
                  onClick={async () => {
                    setAgain(true);
                    await runPreview(preview.text, preview.draftId);
                    setAgain(false);
                  }}
                >
                  <GT k="translateAgain" inline />
                </Button>
                <Button
                  variant="secondary"
                  small
                  icon="edit"
                  data-action="simpler-words"
                  onClick={() => {
                    setEdit({ text: preview.text, hint: 'simplerHint' });
                    setComposerKey((k) => k + 1);
                    setPreview(null);
                  }}
                >
                  <GT k="simpler" inline />
                </Button>
              </div>
              <label className="status status-stale override-row" data-guide-target="override">
                <input type="checkbox" checked={override} onChange={(e) => setOverride(e.target.checked)} data-action="override" />
                <GT k="override" />
              </label>
            </div>
          )}
          <div className="actions">
            <button
              type="button"
              className="primary"
              data-action="send-answer"
              data-guide-target="send-answer"
              disabled={sending || !canSend}
              aria-disabled={!canSend}
              onClick={async () => {
                setSending(true);
                const done = startTiming('answer');
                const c = sendCmd.current ?? newCommandId();
                sendCmd.current = c;
                setPreview(preview);
                const r = await cmd('POST', `/api/cases/${caseId}/answers`, { text: preview.text, question_id: q.question_id, preview_id: preview.preview_id, ...(preview.draftId ? { draft_id: preview.draftId } : {}), ...(override ? { override: true } : {}) }, c);
                done();
                setSending(false);
                onError(r.ok ? null : r.message);
                if (r.ok) setPreview(null);
                else if (r.code === 'PREVIEW_EXPIRED' || r.code === 'PREVIEW_REQUIRED') {
                  // keep his words: back in the composer to check again (finale Phase 1)
                  setEdit({ text: preview.text, hint: null });
                  setComposerKey((k) => k + 1);
                  setPreview(null);
                }
              }}
            >
              {sending ? <span className="spinner" aria-hidden="true" /> : <Icon name="arrow-right" />}
              <GT k={sending ? 'sendingShort' : 'sendAnswer'} inline />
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
              <GT k="changeWords" inline />
            </button>
          </div>
        </div>
      )}
    </li>
  );
}

// ---------------- Customer & session ----------------
/** Finale Phase 1 (fix 8): where Deepak's link points (server/link-base.ts). */
export type LinkBaseView = { base: string; source: 'GL_PUBLIC_URL' | 'request'; kind: 'loopback' | 'private_lan' | 'https' | 'public_http'; secure: boolean; host: string; public_url_ignored?: string | null };
/** Batch E (E1, DEC-188): a line only when the link would NOT open on Deepak's phone (a localhost address, or plain http
 * on a public address); an https or private-network address shows nothing (the tunnel host changes every restart). */
export function LinkBaseStatus({ lb }: { lb: LinkBaseView }) {
  if (lb.kind !== 'loopback' && lb.kind !== 'public_http') return null;
  return (
    <div className="link-base" data-link-base={lb.kind}>
      <p className="status status-stale" role="alert">
        <Icon name="alert" size={18} className="status-icon" />
        <span>{lb.kind === 'loopback' ? <GT k="linkBaseLoopback" /> : <GT k="linkBasePublicHttp" vars={{ host: lb.host }} />}</span>
      </p>
      {lb.public_url_ignored && (
        <p className="hint">
          <GT k="linkBaseIgnored" vars={{ reason: lb.public_url_ignored }} />
        </p>
      )}
    </div>
  );
}

/** taps-and-stats Task C: wa.me with a short English message and the customer link (opened by the browser only). */
export function whatsAppShareUrl(link: string, garageName: string | null): string {
  const from = garageName && garageName.trim() ? garageName.trim() : 'the garage';
  return `https://wa.me/?text=${encodeURIComponent(`Your repair details from ${from}: ${link}`)}`;
}

function LinkModule({ view, onError, toast }: { view: MechanicView; onError: (s: string | null) => void; toast: (s: string) => void }) {
  // One primary action per screen: the link becomes the primary action only once something has been sent.
  const ready = view.items.some((i) => i.state !== 'PROPOSED' && i.state !== 'REMOVED');
  const cmd = useCmd();
  const { s } = useG();
  const [url, setUrl] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const active = view.link.status === 'active';
  // Finale Phase 1 (fix 8): before a link is made, say whether a phone can open it (Live cases only).
  const [lb, setLb] = useState<LinkBaseView | null>(null);
  useEffect(() => {
    if (view.mode === 'sample') return;
    let on = true;
    void api<LinkBaseView>('GET', '/api/garage/link-base').then((r) => on && r.ok && setLb(r.data));
    return () => {
      on = false;
    };
  }, [view.mode]);
  useEffect(() => {
    if (!url) return setQr(null);
    void QRCode.toDataURL(url, { margin: 1, width: 240 }).then(setQr);
  }, [url]);
  // taps-and-stats Task C: the garage name for the WhatsApp message, from the case record (read-only stats route).
  const [garageName, setGarageName] = useState<string | null>(null);
  useEffect(() => {
    if (!url) return;
    let on = true;
    void api<{ stats: { garage_name: string | null } }>('GET', `/api/cases/${encodeURIComponent(view.case_id)}/stats`).then((r) => on && r.ok && setGarageName(r.data.stats.garage_name));
    return () => {
      on = false;
    };
  }, [url, view.case_id]);
  const create = async () => {
    setBusy(true);
    const r = await cmd<{ link_url: string | null; link_base?: LinkBaseView }>('POST', `/api/cases/${view.case_id}/link`);
    setBusy(false);
    onError(r.ok ? null : r.message);
    if (r.ok) setUrl(r.data.link_url);
    if (r.ok && r.data.link_base && view.mode !== 'sample') setLb((old) => ({ ...r.data.link_base!, public_url_ignored: old?.public_url_ignored ?? null }));
  };
  const revoke = async () => {
    setBusy(true);
    const r = await cmd('DELETE', `/api/cases/${view.case_id}/link`);
    setBusy(false);
    onError(r.ok ? null : r.message);
    if (r.ok) setUrl(null);
  };
  return (
    <div className="ws-link" data-link-status={view.link.status}>
      <StatusPill tone={active ? 'neutral' : 'muted'} icon={active ? 'link' : 'minus'}>
        <GT k={active ? 'linkActive' : view.link.status === 'revoked' ? 'linkRevoked' : 'linkNone'} inline />
      </StatusPill>
      {view.mode === 'sample' && EMBEDDED && (
        <p className="hint">
          <GT k="linkSample" />
        </p>
      )}
      {url && (
        <div className="link-once">
          <p className="hint">
            <GT k="shownOnce" />
          </p>
          {qr && <img src={qr} alt="QR code for the customer link" width={200} height={200} />}
          <input readOnly value={url} aria-label={s('customerLink')} onFocus={(e) => e.currentTarget.select()} />
          <div className="actions">
            <button
              type="button"
              className="secondary small"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(url);
                  toast(s('linkCopied'));
                } catch {
                  onError(s('copyFailed'));
                }
              }}
            >
              <Icon name="copy" size={18} />
              <GT k="copyLink" inline />
            </button>
            <a className="button secondary small" href={whatsAppShareUrl(url, garageName)} target="_blank" rel="noreferrer noopener" data-action="share-whatsapp">
              <Icon name="share" size={18} />
              <GT k="shareWa" inline />
            </a>
          </div>
        </div>
      )}
      {active && !url && (
        <p className="hint">
          <GT k="linkShownBefore" />
        </p>
      )}
      {lb && view.mode !== 'sample' && <LinkBaseStatus lb={lb} />}
      <div className="actions">
        <Button variant={active || !ready ? 'secondary' : 'primary'} icon="link" loading={busy} loadingText={<GT k="working" inline />} onClick={() => void create()} data-action="create-link">
          <GT k={active ? 'newLink' : 'createLink'} inline />
        </Button>
        {active && (
          <Button variant="secondary" disabled={busy} onClick={() => void revoke()} data-action="revoke-link">
            <GT k="revokeLink" inline />
          </Button>
        )}
      </div>
      <dl className="ws-facts">
        {view.link_ttl_hours !== null && (
          <div>
            <dt>
              <Icon name="clock" size={16} />
            </dt>
            <dd>
              <GT k="linkLifetime" vars={{ hours: view.link_ttl_hours }} />
            </dd>
          </div>
        )}
        {view.retention_days !== null && (
          <div>
            <dt>
              <Icon name="history" size={16} />
            </dt>
            <dd>
              <GT k="retention" vars={{ days: view.retention_days }} />
            </dd>
          </div>
        )}
        <div>
          <dt>
            <Icon name="mic" size={16} />
          </dt>
          <dd>
            <GT k="audioMemory" />
          </dd>
        </div>
      </dl>
    </div>
  );
}

function AuthorisedBody({ view, caseId }: { view: MechanicView; caseId: string }) {
  return (
    <div className="ws-auth">
      {view.summary.lines.length === 0 ? (
        <p className="hint">
          <GT k="nothingConfirmed" />
        </p>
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
        <GT k="totalAuthorised" inline />
        <strong>{view.summary.total_display}</strong>
      </p>
      {view.summary.pending_reauth.length > 0 && (
        <>
          <h3>
            <GT k="waitingReconfirm" />
          </h3>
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
          <h3>
            <GT k="later" />
          </h3>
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
      {view.has_receipt && <ReceiptLink caseId={caseId} />}
    </div>
  );
}

// ---------------- the case workspace ----------------
type Tab = 'findings' | 'conversation' | 'session';
/** B9: the element's own width (ResizeObserver), so the workspace adapts to its pane, not to the window. */
function useElementWidth(ref: React.RefObject<HTMLElement | null>): number {
  const [w, setW] = useState(() => (typeof window === 'undefined' ? 1200 : window.innerWidth));
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  });
  return w;
}

function stageOf(view: MechanicView): GKey {
  const pending = view.findings.some((f) => f.status === 'pending');
  const drafts = view.items.some((i) => i.state === 'PROPOSED');
  const reauth = view.items.some((i) => i.state === 'REAUTH_REQUIRED');
  if (reauth) return 'stageReauth';
  if (view.selection?.status === 'CONFIRMED' && view.confirmed) return 'stageConfirmed';
  if (view.selection?.status === 'ACTIVE') return 'stageReviewing';
  if (pending) return 'stageDecide';
  if (drafts) return 'stageSend';
  if (view.items.length > 0) return 'stageWaiting';
  return 'stageRecord';
}

function DecisionSummary({ view, caseId }: { view: MechanicView; caseId: string }) {
  const { s: gs } = useG();
  const sent = view.items.filter((i) => i.state !== 'PROPOSED' && i.state !== 'REMOVED').length;
  const sel = view.selection;
  const selKey: GKey = !sel ? 'selNone' : sel.status === 'ACTIVE' ? 'selActive' : sel.status === 'CONFIRMED' ? 'selConfirmed' : 'selStale';
  return (
    <dl className="ws-summary" aria-label="Decision summary" data-guide-target="decision-summary">
      <div>
        <dt>
          <GT k="sumSent" inline />
        </dt>
        <dd className="num">{sent}</dd>
      </div>
      <div>
        <dt>
          <GT k="sumSelection" inline />
        </dt>
        <dd title={txs(G[selKey], 'en', 'ta')} data-selection-status={sel?.status ?? 'none'}>
          {/* B9: compact value (status icon + total); the status words are the accessible name. */}
          {sel ? (
            <>
              <Icon name={sel.status === 'CONFIRMED' ? 'check' : sel.status === 'ACTIVE' ? 'clock' : 'alert'} size={14} />
              <span className="num">{sel.total_display}</span>
            </>
          ) : (
            <span aria-hidden="true">—</span>
          )}
          <span className="sr-only">{gs(selKey)}</span>
        </dd>
      </div>
      <div>
        <dt>
          <GT k="sumAuthorised" inline />
        </dt>
        <dd className="num">{view.summary.total_display}</dd>
      </div>
      {view.has_receipt && (
        <div>
          <dt className="sr-only">
            <GT k="receipt" inline />
          </dt>
          <dd>
            <ReceiptLink caseId={caseId} compact />
          </dd>
        </div>
      )}
    </dl>
  );
}

function CaseScreen({ caseId, onMechLang }: { caseId: string; onMechLang?: (l: 'ta' | 'hi' | 'en') => void }) {
  const { view, connection, accept, transport, updatedAt, refetch } = useLiveView<MechanicView>(`/api/cases/${caseId}`, `/api/cases/${caseId}/stream`);
  // DEC-387: the case's mechanic language drives the workspace language (Hindi case: हिंदी + English | हिंदी | English).
  // DEC-397: an English case shows English only (no display switch).
  const mechNative: 'ta' | 'hi' | 'en' = view?.mechanic_language ?? 'ta';
  useEffect(() => onMechLang?.(mechNative), [mechNative]);
  // Finale Phase 1 (fix 6): opening a case clears unsent drafts of any other case in this tab.
  useEffect(() => clearDrafts('garage', caseId), [caseId]);
  const flags = useGarageFlags();
  const config = useConfig();
  const scenario = useScenario(view?.scenario_id ?? null);
  const [whatsReal, setWhatsReal] = useState(false);
  // B7: தமிழ் + English (default) | தமிழ் | English. Display only: nothing reaches the server.
  const [storedPref, setPref] = useDisplayPref('mechanic');
  const pref = mechNative === 'en' ? 'en' : storedPref;
  /** The display's native script ('en' shows English only, so its native side is never rendered). */
  const dispNative: 'ta' | 'hi' = mechNative === 'hi' ? 'hi' : 'ta';
  const cmd = useCmd(accept);
  const [card, setCard] = useState<RateCard>([]);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [tab, setTab] = useState<Tab>('findings');
  const [jumpToLink, setJumpToLink] = useState(0);
  const wsRef = useRef<HTMLElement | null>(null);
  const wsWidth = useElementWidth(wsRef);
  const [toastMsg, toast] = useToast();
  const errRef = useRef<HTMLDivElement>(null);
  // taps-and-stats Task B: what the workspace shows (an open transcript or answer preview) for the next-step bar.
  const pageFacts = usePageFacts<GaragePageFacts>(readGaragePage);
  const voiceOn = useVoiceOn();
  useEffect(() => {
    // DEC-230: an RO case asks for its own card; a garage case makes the same request as before.
    // DEC-387: a Hindi-speaking mechanic's case asks for its own card too (it carries the Hindi labels).
    void api<{ items: RateCardEntry[] }>('GET', domainOfCase(caseId) === 'ro' || mechNative === 'hi' ? `/api/rate-card?case_id=${encodeURIComponent(caseId)}` : '/api/rate-card').then((r) => r.ok && setCard(r.data.items));
  }, [caseId, mechNative]);
  useEffect(() => {
    if (error) errRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [error]);
  useEffect(() => {
    if (jumpToLink === 0) return;
    let tries = 0;
    let id = 0;
    const go = () => {
      const pick = (sel: string) => Array.from(document.querySelectorAll<HTMLElement>(sel)).find((x) => !x.closest('[hidden]'));
      const el = pick('[data-guide-target="link-module"]') ?? pick('[data-action="create-link"]');
      if (el) return revealEl(el, { force: true });
      if (++tries < 20) id = window.setTimeout(go, 100);
    };
    id = window.setTimeout(go, 30);
    return () => window.clearTimeout(id);
  }, [jumpToLink]);
  const shell = (body: ReactNode) => (
    <DisplayProvider side="mechanic" pref={pref} mechanicNative={dispNative}>
      <AppBar role={<Tx p={G.garage} inline />}>{mechNative !== 'en' && <DisplayToggle side="mechanic" pref={pref} onChange={setPref} mechanicNative={mechNative} />}</AppBar>
      <main className="page">{body}</main>
    </DisplayProvider>
  );
  if (connection === 'unauthorized') {
    return shell(
      <Banner tone="pending" title={<Tx p={G.signInAgain} />}>
        <Tx p={G.sessionEnded} /> <a href="/garage">{G.goSignIn.en}</a>
      </Banner>,
    );
  }
  if (connection === 'gone') {
    return shell(
      <EmptyState icon="wrench" title={<Tx p={G.caseGone} />}>
        <button type="button" className="secondary" onClick={() => navigate('/garage')}>
          <Tx p={G.backToCases} inline />
        </button>
      </EmptyState>,
    );
  }
  if (!view) return shell(<Skeleton lines={5} label={G.loadingCase.en} />);

  const caseDomain = domainOfCase(view.case_id);
  const names: Names = { name: view.customer_name, nameTa: view.customer_name_ta ?? view.customer_name, ...(caseDomain === 'ro' ? { domain: caseDomain } : {}), ...(view.customer_language === 'te' ? { te: true } : {}), ...(view.mechanic_language === 'hi' ? { mech: 'hi' as const, cust: (view.customer_language === 'te' ? 'te' : 'en') as HiCustomer, nameHi: view.customer_name_hi ?? view.customer_name } : {}), ...(view.mechanic_language === 'en' ? { mech: 'en' as const, cust: (view.customer_language === 'te' ? 'te' : 'hi') as EnCustomer } : {}) };
  /** A workspace string for this case (DEC-387: Hindi in a Hindi case), for the places outside the GT helper. */
  const gp = (k: GKey): Pair => garagePair(k, names);
  const drafts = view.items.filter((i) => i.state === 'PROPOSED');
  const activeSel = view.selection?.status === 'ACTIVE' ? view.selection : null;
  const inSel = (id: string) => !!activeSel && (activeSel.items.some((i) => i.item_id === id) || activeSel.deferred.some((d) => d.item_id === id));
  const readOnly = view.integrity === 'BROKEN';
  const pending = view.findings.filter((f) => f.status === 'pending');
  const open = view.questions.filter((q) => q.answers.length === 0).length;
  const transcriptOf = (turnId: string) => view.turns.find((t) => t.turn_id === turnId)?.corrected_transcript ?? '';
  const stage = stageOf(view);
  const send = async () => {
    setSending(true);
    const done = startTiming('send');
    const r = await cmd('POST', `/api/cases/${caseId}/send`, { item_ids: drafts.map((d) => d.item_id) });
    done();
    setSending(false);
    setError(r.ok ? null : r.message);
    // DEC-402: flow, not guidance (independent of the Guide switch): after the items are sent, the workspace moves to
    // the customer-link section (link, QR, Send on WhatsApp). Not in the Guided demo, whose own walkthrough leads.
    if (r.ok && view.mode !== 'sample') {
      setTab('session');
      setJumpToLink((n) => n + 1);
    }
  };
  // B9: two columns when the workspace itself is at least 860 px wide (container width, not the window: the guided
  // demo's pane is narrower than the window). Each column scrolls inside the workspace; narrower, three tabs.
  const wide = wsWidth >= 860;

  const findingsModule = (
    <Module id="findings" accent="amber" icon="flag" title={<GT k="findTitle" />} caption={<GT k="findHint" />} guide="findings-module">
      {!readOnly && (
        <TamilComposer
          caseId={caseId}
          purpose="findings"
          sample={scenario ? { clip: scenario.findings, texts: [] } : null}
          listen
          persist={view.mode === 'sample' ? null : 'findings'}
          liveClip={view.mode !== 'sample' && flags.live_clip && view.mechanic_language === undefined}
          useLabel="useTranscript"
          onUse={async (text, draftId, commandId) => {
            const run = getVoiceRun();
            const voice = draftId ? voiceBody(run) : {};
            const r = await cmd('POST', `/api/cases/${caseId}/turns`, { text, ...(draftId ? { draft_id: draftId } : {}), ...voice }, commandId);
            // DEC-305: without a draft the turn is sent as a tap would be; the voice queue still learns the outcome.
            if (run && !draftId) reportVoiceResult(run.commandId, r.ok ? { ok: true } : { ok: false, code: r.code, message: r.message });
            setError(r.ok ? null : r.message);
            return r.ok;
          }}
        />
      )}
      {view.turns.length > 0 && (
        <ul className="plain-list turns said-card" aria-label={txs(gp('savedTranscripts'), pref, dispNative)} data-card="said">
          {view.turns.map((t) => (
            <li key={t.turn_id} data-guide-target="saved-transcript">
              <span className="chips">
                <Chip kind="said">
                  <Tx p={gp(t.input === 'stt' ? 'saidTranscript' : 'typedChip')} inline />
                </Chip>
                {t.provenance.some((pv) => pv.stage === 'stt' && pv.source === 'live' && pv.voice === 'maintainer') && (
                  <Chip kind="machine" data-input="recorded-clip">
                    <Tx p={gp('liveClipChip')} inline />
                  </Chip>
                )}
                {t.provenance
                  .filter((pv) => pv.stage === 'stt')
                  .map((pv, i) => (
                    <ProvChip key={i} p={pv} />
                  ))}
              </span>
              <p lang={view.mechanic_language ?? 'ta'} className="transcript-saved">
                {t.corrected_transcript}
              </p>
            </li>
          ))}
        </ul>
      )}
      {pending.length > 0 && (
        <div className="ws-sub attention" data-guide-target="findings-list">
          <h3 className="ws-sub-title">
            <GT k="decideTitle" />{' '}
            <StatusPill tone="pending">
              <GT k="toDecide" vars={{ n: pending.length }} inline />
            </StatusPill>
          </h3>
          <ul className="plain-list ws-finding-list">
            {pending.map((f) => (
              <FindingCard key={f.finding_id} caseId={caseId} f={f} transcript={transcriptOf(f.turn_id)} card={card} onError={setError} />
            ))}
          </ul>
        </div>
      )}
    </Module>
  );

  // Phase 2 (B3): the repair items are their own card, like the other sections.
  const itemsModule = (
    <Module id="items" accent="neutral" icon="wrench" title={<GT k="itemsFor" />} guide="items-module">
      {/* provenance (class A), so it stays in the flow, not in an (i) (Phase 4 D7) */}
      <p className="ws-caption">
        <ComputedChip />
      </p>
      <div className="ws-items" data-guide-target="items">
        {view.items.length === 0 ? (
          <p className="hint">
            <GT k="noItemsHint" />
          </p>
        ) : (
          <ul className="plain-list">
            {view.items.map((i) => (
              <ItemCard key={`${i.item_id}-${i.version}`} caseId={caseId} item={i} inSelection={inSel(i.item_id)} onError={setError} foldCheck={view.mode !== 'sample'} />
            ))}
          </ul>
        )}
        {view.unresolved > 0 && (
          <p className="status status-pending">
            <Icon name="alert" size={18} className="status-icon" />
            <GT k="decideFirst" vars={{ n: view.unresolved }} />
          </p>
        )}
        {drafts.length > 0 && (
          <div className="sticky-bar" data-gl-bottom-bar>
            <button type="button" className="primary" disabled={sending || readOnly || view.unresolved > 0} onClick={() => void send()} data-action="send" data-guide-target="send">
              {sending ? <span className="spinner" aria-hidden="true" /> : <Icon name="arrow-right" />}
              <GT k={sending ? 'sendingAll' : 'sendN'} vars={{ n: drafts.length }} />
            </button>
          </div>
        )}
      </div>
    </Module>
  );

  const addModule = !readOnly && (
    <Module id="add" accent="violet" icon="plus" title={<GT k="addByTap" />} caption={<GT k="addCaption" />} guide="add-module">
      <AddFinding caseId={caseId} card={card} onError={setError} />
    </Module>
  );

  const voiceModule = scenario && (
    <Module id="voice" accent="violet" icon="volume" title={<GT k="voiceNotes" />} caption={<GT k="voiceNotesCaption" />} guide="voice-notes">
      <VoiceNotes scenario={scenario} canReply={open > 0} />
    </Module>
  );

  const conversationModule = (
    <Module id="conversation" accent="blue" icon="chat" title={<GT k="questionsFrom" />} caption={<GT k="convCaption" />} guide="questions" anchor="questions">
      {view.questions.length === 0 ? (
        <p className="hint">
          <GT k="noQuestions" />
        </p>
      ) : (
        <ul className="plain-list">
          {view.questions.map((q) => (
            <QuestionCard key={q.question_id} caseId={caseId} q={q} onError={setError} persist={view.mode !== 'sample'} primary={q.question_id === view.questions.find((x) => x.answers.length === 0)?.question_id} sample={scenario ? { clip: scenario.answer?.kind === 'clip' ? scenario.answer : null, texts: scenario.texts } : null} />
          ))}
        </ul>
      )}
      <div className="ws-sub">
        <h3 className="ws-sub-title">
          <GT k="whatSees" />
        </h3>
        {view.customer_sees.text && (
          <p lang={view.customer_language} className="template">
            {view.customer_sees.text}
          </p>
        )}
        <p className="twin" lang="en">
          {view.customer_sees.en}
        </p>
      </div>
    </Module>
  );

  const decisionModule = (
    <Module id="decision" accent={view.confirmed ? 'green' : 'neutral'} icon="check" title={<GT k="authorised" />} caption={<GT k="decisionCaption" />} guide="authorised">
      <AuthorisedBody view={view} caseId={caseId} />
      <JobNumbers caseId={caseId} revision={view.revision} sample={view.mode === 'sample'} />
    </Module>
  );

  const sessionModule = (
    // Batch E (E2, DEC-189): the customer link is back in this card for Live cases too (its place before Phase 2).
    <Module id="session" accent="teal" icon="link" title={<GT k="customerLink" />} caption={<GT k="sessionCaption" />} guide="link-module">
      {!readOnly && <LinkModule view={view} onError={setError} toast={toast} />}
      {view.speech === 'paused' && (
        <p className="status status-pending" data-speech="paused">
          <Icon name="alert" size={18} className="status-icon" />
          <GT k="speechPaused" />
        </p>
      )}
      <div className="ws-sub ws-danger">
        <p className="hint">
          <GT k="deleteHint" />
        </p>
        <button
          type="button"
          className="danger small"
          data-action="delete-case"
          onClick={async () => {
            if (!deleting) return setDeleting(true);
            const r = await cmd('DELETE', `/api/cases/${caseId}`);
            if (r.ok) navigate('/garage');
            else setError(r.message);
          }}
        >
          <GT k={deleting ? 'deleteAgain' : 'deleteCase'} inline />
        </button>
      </div>
    </Module>
  );

  const logModule = (
    <Module id="log" accent="blue" icon="history" title={<GT k="recordTitle" />} caption={<GT k="logCaption" />} guide="log">
      <ol className="feed" reversed lang="en" tabIndex={0} aria-label="Conversation log entries">
        {[...view.feed].reverse().map((f) => (
          <li key={f.seq}>
            <span className="chips">
              {f.chips.map((c) => (
                <Chip key={c} kind={c.startsWith('Machine') ? 'machine' : 'neutral'}>
                  {feedChip(c, domainOfCase(caseId))}
                </Chip>
              ))}
            </span>{' '}
            {f.text} <time className="muted">{new Date(f.at).toLocaleTimeString()}</time>
            {f.detail && <span className="twin">{f.detail}</span>}
          </li>
        ))}
      </ol>
    </Module>
  );

  // Left: the primary workflow. Right: adding by tap, the voices, the conversation, the decision and the session.
  // B9: every module stays MOUNTED in both layouts (inactive tab panels are hidden, not removed), so an answer
  // preview or a draft is never lost by switching tabs or by the window crossing the two-column width.
  const body = (
    <>
      <div className="ws-col ws-col-left" data-panel="findings" {...(wide ? {} : { role: 'tabpanel', id: 'ws-panel-findings', 'aria-labelledby': 'ws-tab-findings' })} hidden={!wide && tab !== 'findings'}>
        {findingsModule}
        {itemsModule}
        {!wide && addModule}
      </div>
      <div className="ws-col ws-col-right" data-panel="context" hidden={!wide && tab === 'findings'}>
        <div className="ws-panel" data-panel="conversation" {...(wide ? {} : { role: 'tabpanel', id: 'ws-panel-conversation', 'aria-labelledby': 'ws-tab-conversation' })} hidden={!wide && tab !== 'conversation'}>
          {wide && addModule}
          {voiceModule}
          {conversationModule}
          {logModule}
        </div>
        <div className="ws-panel" data-panel="session" {...(wide ? {} : { role: 'tabpanel', id: 'ws-panel-session', 'aria-labelledby': 'ws-tab-session' })} hidden={!wide && tab !== 'session'}>
          {decisionModule}
          {sessionModule}
        </div>
      </div>
    </>
  );

  const tabs: ReadonlyArray<{ id: Tab; k: GKey; icon: IconName; badge?: number }> = [
    { id: 'findings', k: 'tabFindings', icon: 'flag', badge: pending.length },
    { id: 'conversation', k: 'tabConversation', icon: 'chat', badge: open },
    { id: 'session', k: 'tabSession', icon: 'link' },
  ];
  const tabBar = (
    <div className="ws-tabs" role="tablist" aria-label={txs(gp('workspaceTabs'), pref, dispNative)}>
      {tabs.map((t) => (
        <button key={t.id} type="button" role="tab" id={`ws-tab-${t.id}`} aria-selected={tab === t.id} aria-controls={`ws-panel-${t.id}`} onClick={() => setTab(t.id)} data-guide-target={`tab-${t.id}`} data-tab={t.id} data-action={`tab-${t.id}`}>
          <Icon name={t.icon} size={16} />
          <GT k={t.k} inline />
          {(t.badge ?? 0) > 0 && (
            <span className="ws-badge" aria-label={`${t.badge} open`}>
              {t.badge}
            </span>
          )}
        </button>
      ))}
    </div>
  );

  const liveHead = view.mode !== 'sample' && !EMBEDDED;
  return (
    <NamesCtx.Provider value={names}>
      <AcceptCtx.Provider value={accept}>
        <DisplayProvider side="mechanic" pref={pref} mechanicNative={dispNative}>
          {/* In the guided demo the pane is the workspace itself: no second app bar; the display toggle sits in the pinned bar. */}
          {!EMBEDDED && (
            <AppBar role={<Tx p={gp('garage')} inline />} wide={liveHead}>
              <UpdatedAgo transport={transport} updatedAt={updatedAt} />
              {mechNative !== 'en' && <DisplayToggle side="mechanic" pref={pref} onChange={setPref} mechanicNative={dispNative} />}
              <GarageBarExtras mode={view.mode} />
            </AppBar>
          )}
          {/* Batch E (E7, DEC-194): a Live case uses the available width (ws-live); the Guided demo pane is unchanged. */}
          <main className={`page wide ws ws-full${liveHead ? ' ws-live' : ''}`} data-wide={wide ? 'yes' : 'no'} ref={wsRef}>
            {EMBEDDED && <h1 className="sr-only">{view.vehicle_label ?? G.caseWord.en}: Selvam's garage workspace</h1>}
            {!EMBEDDED && (
              <header className={`ws-head${liveHead ? ' ws-head-live' : ''}`} data-guide-target="case-header">
                <div className="ws-head-main">
                  <p className="crumb">
                    <a
                      href="/garage"
                      onClick={(e) => {
                        e.preventDefault();
                        navigate('/garage');
                      }}
                    >
                      <Tx p={gp('cases')} inline />
                    </a>{' '}
                    › {view.case_id.slice(0, 7)}
                  </p>
                  <h1>{view.vehicle_label ?? G.caseWord.en}</h1>
                  <div className="case-meta">
                    <Chip>
                      {names.mech === 'en' ? (
                        <>
                          <Icon name="user" size={16} /> <span lang="en">{names.name}</span>
                        </>
                      ) : names.mech === 'hi' ? (
                        <>
                          <Icon name="user" size={16} /> <span lang="hi">{names.nameHi}</span>
                          {names.nameHi !== names.name && <span lang="en"> · {names.name}</span>}
                        </>
                      ) : (
                        <>
                          <Icon name="user" size={16} /> <span lang="ta">{names.nameTa}</span>
                          {names.nameTa !== names.name && <span lang="en"> · {names.name}</span>}
                        </>
                      )}
                    </Chip>
                    <Chip>
                      <Icon name="chat" size={16} /> {view.customer_language === 'hi' ? <span lang="hi">हिन्दी</span> : view.customer_language === 'te' ? <span lang="te">తెలుగు</span> : 'English'}
                    </Chip>
                    {(caseDomain === 'ro' || roOffered(config)) && (
                      <Chip>
                        <Icon name="wrench" size={16} /> <span data-case-domain={caseDomain}>
                          <Tx p={DOMAIN_LABEL[caseDomain]} inline />
                        </span>
                      </Chip>
                    )}
                    {!readOnly && (
                      <StatusPill tone={stage === 'stageConfirmed' ? 'confirmed' : stage === 'stageReauth' ? 'stale' : 'pending'} icon={stage === 'stageConfirmed' ? 'check' : stage === 'stageReauth' ? 'alert' : 'clock'}>
                        <span data-stage={stage}>
                          <GT k={stage} inline />
                        </span>
                      </StatusPill>
                    )}
                    {connection !== 'live' && (
                      <StatusPill tone="pending" icon="refresh">
                        <GT k="reconnecting" inline />
                      </StatusPill>
                    )}
                  </div>
                </div>
                {/* Batch E (E6, DEC-193): Live cases: line 2 is the Guided-demo shortcut and, right-aligned, the decision
                    summary (Sent / Selection / Authorised / Receipt), so the header is two lines when wide. */}
                {liveHead && (
                  <div className="ws-head-row2">
                    {/* DEC-401: the Guided-demo shortcut moved to the app bar as a same-origin link. */}
                    <DecisionSummary view={view} caseId={caseId} />
                  </div>
                )}
              </header>
            )}
            {/* Persistent context: the decision summary (and the tabs when narrow) stay pinned while the work scrolls. */}
            {(!liveHead || !wide) && (
              <div className="ws-bar">
                {!liveHead && <DecisionSummary view={view} caseId={caseId} />}
                {EMBEDDED && (
                  <div className="ws-head-display">
                    {mechNative !== 'en' && <DisplayToggle side="mechanic" pref={pref} onChange={setPref} mechanicNative={dispNative} />}
                  </div>
                )}
                {!wide && tabBar}
              </div>
            )}

            <GarageNextBar view={view} facts={pageFacts} voiceOn={voiceOn} onTab={wide ? undefined : (t) => setTab(t as Tab)} />
            {!EMBEDDED && <GuideTour side="garage" mode={view.mode} display={mechNative !== 'en'} />}
            {view.mode === 'sample' && !EMBEDDED && <SampleBanner onWhatsReal={() => setWhatsReal((x) => !x)} />}
            {whatsReal && <WhatsReal onClose={() => setWhatsReal(false)} />}
            {readOnly && <MsgLine msg={{ k: 'readOnly' }} />}
            {view.confirmed && (
              <Banner tone="confirmed" title={view.confirmed.en}>
                {view.confirmed.hi !== undefined ? <p lang="hi">{view.confirmed.hi}</p> : <p lang="ta">{view.confirmed.ta}</p>}
                <ReceiptLink caseId={caseId} />
              </Banner>
            )}
            {!view.confirmed && view.has_receipt && view.items.some((i) => i.state === 'REAUTH_REQUIRED') && (
              <Banner tone="pending" title={<GT k="waitingNewPrice" />}>
                <p data-reauth-status="waiting">
                  <GT k="reconfirmBody" />
                </p>
                {demoIsSinglePane() && (
                  <button type="button" className="secondary small" onClick={requestShowPhone} data-action="show-phone">
                    <Icon name="phone" size={16} /> <GT k="showOnPhone" inline />
                  </button>
                )}
                <ReceiptLink caseId={caseId} />
              </Banner>
            )}
            {!view.confirmed && view.has_receipt && !view.items.some((i) => i.state === 'REAUTH_REQUIRED') && (
              <Banner tone="pending" title={<GT k="reconfirmBanner" />}>
                <p>
                  <GT k="reconfirmBody" />
                </p>
                <ReceiptLink caseId={caseId} />
              </Banner>
            )}
            <div ref={errRef}>
              <ErrorLine text={error} />
            </div>
            {open > 0 && !wide && tab !== 'conversation' && (
              <Banner tone="pending" icon="chat" title={<GT k="askedQuestion" />}>
                <button type="button" className="secondary small" onClick={() => setTab('conversation')} data-action="go-questions" data-guide-target="go-questions">
                  <Icon name="chat" size={16} /> <GT k="answerInTamil" inline />
                </button>
              </Banner>
            )}

            <div className="ws-body">{body}</div>
            {connection === 'reconnecting' && (
              <p className="hint">
                <button type="button" className="link-inline" onClick={() => void refetch()}>
                  <GT k="refreshNow" inline />
                </button>
              </p>
            )}
            <Toast message={toastMsg} />
            <DebugOverlay />
          </main>
        </DisplayProvider>
      </AcceptCtx.Provider>
    </NamesCtx.Provider>
  );
}

/** taps-and-stats Task B: read from this workspace's DOM only (no state change). */
function readGaragePage(): GaragePageFacts {
  const gate = document.querySelector('[data-gate]')?.getAttribute('data-gate');
  return {
    transcript: document.querySelector('[data-composer="findings"] [data-action="use-transcript"]') ? 'findings' : document.querySelector('[data-composer="answer"] [data-action="use-transcript"]') ? 'answer' : null,
    answerPreview: gate === 'pass' || gate === 'warn' ? gate : null,
    goQuestionsVisible: !!document.querySelector('[data-action="go-questions"]'),
  };
}

/** The bar's words: the control's existing workspace label and the grammar's command phrase. */
function GarageNextBar({ view, facts, voiceOn, onTab }: { view: MechanicView; facts: GaragePageFacts; voiceOn: boolean; onTab?: ((tab: string) => void) | undefined }) {
  const next = garageNextStep(view, facts);
  return <NextStepBar side="garage" mode={view.mode} {...(onTab ? { onTab } : {})} target={next?.target ?? null} label={next ? <GT k={next.label} {...(next.vars ? { vars: next.vars } : {})} inline /> : null} say={voiceOn ? (next?.say ?? []) : []} />;
}

function ReceiptLink({ caseId, compact = false }: { caseId: string; compact?: boolean }) {
  const { p } = useG();
  const href = `/garage/case/${caseId}/receipt`;
  const link = (
    <a
      href={href}
      data-action="garage-receipt"
      className={compact ? 'button secondary small' : undefined}
      onClick={(e) => {
        e.preventDefault();
        navigate(href);
      }}
    >
      <Icon name="receipt" size={18} /> <Tx p={p(compact ? 'receipt' : 'openReceipt')} inline />
    </a>
  );
  return compact ? link : <p>{link}</p>;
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
          <>
            <ReceiptLoader url={`/api/cases/${caseId}/receipt`} downloadUrl={`/api/cases/${caseId}/receipt.json`} primary="en" extraName={view.mechanic_language === 'hi' ? 'hi' : view.mechanic_language === 'en' ? null : 'ta'} revision={view.revision} onBack={back} />
            <div className="no-print">
              <JobNumbers caseId={caseId} revision={view.revision} sample={view.mode === 'sample'} />
            </div>
          </>
        )}
      </main>
    </>
  );
}

export function GarageApp({ path }: { path: string }) {
  const [status, setStatus] = useState<Status | null>(null);
  // DEC-387: the language of the mechanic's own words in the voice panel (Hindi in a Hindi-speaking mechanic's case).
  const [heardLang, setHeardLang] = useState<'ta' | 'hi' | 'en'>('ta');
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
          <Banner tone="pending" title="This browser is in the guided demo">
            <p>The garage list is not open to a guided-demo session. Go back to the demo, or leave it to open the garage.</p>
            <div className="actions">
              <button type="button" className="secondary" onClick={() => navigate(`/sample/run/${sampleCase}`)}>
                Back to the guided demo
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
                Leave the guided demo
              </button>
            </div>
          </Banner>
        </main>
      </>
    );
  }
  return (
    <>
      {m ? <CaseScreen key={m[1]!} caseId={m[1]!} onMechLang={setHeardLang} /> : <CaseList />}
      <VoiceLayer side="mechanic" heardLang={m ? heardLang : 'ta'} />
    </>
  );
}
