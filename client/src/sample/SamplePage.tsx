// B6/B8 Guided demo (Sample mode, "Interactive Replay with provenance"): the scenario picker (/sample) and the
// walkthrough (/sample/run/:case): Selvam's REAL garage workspace on the left and Deepak's REAL phone app on the
// right, in same-origin iframes on the same case (both session cookies live in this one browser; DEC-115).
// B8: an event-driven walkthrough. The coach bar shows the current real next action, derived from the two server
// views and what the panes show (./walkthrough.ts), spotlights the actual control (data-guide-target), and never
// presses anything except the whitelisted "Do this step for me" actions (A1), one action per press.
import { formatRupees } from '../../../src/render/numbers.ts';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CustomerView, MechanicView } from '../../../server/view-types.ts';
import { api, navigate, newCommandId } from '../lib/api.ts';
import { leaveSample, loadScenarios, useConfig, useScenario, type ScenarioSummary } from '../lib/sample.ts';
import { Icon, type IconName } from '../ui/Icon.tsx';
import { Segmented } from '../ui/ds.tsx';
import { Wordmark } from '../ui/Wordmark.tsx';
import { OPEN_VERIFY, SHOW_PHONE } from '../lib/demo-bridge.ts';
import { AppBar, Banner, Button, ErrorLine, Skeleton } from '../ui/components.tsx';
import { RunItLive, SampleBanner, WhatsReal } from '../ui/Provenance.tsx';
import { DO_FOR_ME_PRESS, guide, completion, SCENE_PEOPLE, stepsFor, type DoForMeId, type Facts, type Guide, type PaneFacts, type PaneId } from './walkthrough.ts';

export function SamplePicker() {
  const config = useConfig();
  const [scenarios, setScenarios] = useState<ScenarioSummary[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [whatsReal, setWhatsReal] = useState(false);
  useEffect(() => void loadScenarios().then(setScenarios), []);
  const start = async (id: string) => {
    setBusy(id);
    setError(null);
    const r = await api<{ case_id: string }>('POST', '/api/sample/start', { scenario_id: id, command_id: newCommandId() });
    setBusy(null);
    if (r.ok) navigate(`/sample/run/${r.data.case_id}`);
    else setError(r.message);
  };
  if (config && !config.sampleEnabled) {
    return (
      <>
        <AppBar role="Guided demo" />
        <main className="page">
          <Banner tone="pending" title="The guided demo is not enabled on this server">
            This server runs Live. <a href="/">Back to the start</a>
          </Banner>
        </main>
      </>
    );
  }
  return (
    <>
      <AppBar role="Guided demo" />
      <main className="page sample-page">
        <header className="masthead sample-head">
          <Wordmark size={18} />
          <h1>Explore Greenlight with a guided demo</h1>
          <p className="muted">No key needed. You play both people on one real case: Selvam, the mechanic, on the left and Deepak, the customer, on the right. A coach points at the next real control at every step. S1 is the full story in about two minutes.</p>
        </header>
        <SampleBanner onWhatsReal={() => setWhatsReal((x) => !x)} />
        {whatsReal && <WhatsReal onClose={() => setWhatsReal(false)} />}
        <ErrorLine text={error} />
        {!scenarios ? (
          <Skeleton lines={4} label="Loading the scenarios" />
        ) : scenarios.length === 0 ? (
          <Banner tone="pending" title="No recorded scenarios were found">
            samples/recorded/manifest.json or samples/scenarios/ is missing from this copy.
          </Banner>
        ) : (
          <ul className="scenario-list plain-list">
            {scenarios.map((s) => (
              <li key={s.id} className="scenario-card" data-scenario={s.id}>
                <span className="scenario-id">{s.id === 'GATE' ? 'Meaning check' : `Scenario ${s.id}`}</span>
                <h2>{s.title}</h2>
                <p>{s.oneline}</p>
                {s.parts.length > 0 && (
                  <ul className="scenario-parts" aria-label="Parts involved">
                    {s.parts.map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                )}
                {s.id === 'GATE' && <p className="hint">{s.summary}</p>}
                <Button variant={s.id === 'S1' ? 'primary' : 'secondary'} icon="play" loading={busy === s.id} loadingText="Starting…" onClick={() => void start(s.id)} data-action="start-sample">
                  Start {s.id === 'GATE' ? 'the meaning-check demo' : `scenario ${s.id}`}
                </Button>
              </li>
            ))}
          </ul>
        )}
        <section className="card">
          <RunItLive />
        </section>
      </main>
    </>
  );
}

// ---------------- the walkthrough ----------------
type Mode = 'guided' | 'explore';
type People = (typeof SCENE_PEOPLE)[keyof typeof SCENE_PEOPLE];
const paneLabel = (who: People): Record<PaneId, { text: string; icon: IconName; side: 'left' | 'right' }> => ({
  garage: { text: `${who.tech}'s workspace`, icon: 'laptop', side: 'left' },
  customer: { text: `${who.customer}'s phone`, icon: 'phone', side: 'right' },
  verify: { text: '/verify', icon: 'shield', side: 'right' },
});

function useEvery(ms: number, fn: () => void) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    ref.current();
    const t = window.setInterval(() => ref.current(), ms);
    return () => window.clearInterval(t);
  }, [ms]);
}

/** Facts from the mechanic and customer views (the same views the panes render). */
function viewFacts(mv: MechanicView, cv: CustomerView | null, scenario: ScenarioSummary | null): Pick<Facts, 'm' | 'c' | 's'> {
  const pe = scenario?.price_edit ?? null;
  return {
    m: {
      turns: mv.turns.length,
      pendingFindings: mv.findings.filter((f) => f.status === 'pending').length,
      drafts: mv.items.filter((i) => i.state === 'PROPOSED').length,
      sent: mv.items.filter((i) => i.state !== 'PROPOSED' && i.state !== 'REMOVED').length,
      questions: mv.questions.length,
      unanswered: mv.questions.filter((q) => q.answers.length === 0).length,
      hasReceipt: mv.has_receipt,
      selection: mv.selection?.status ?? null,
      reauth: mv.items.some((i) => i.state === 'REAUTH_REQUIRED'),
      priceEditDone: !pe || mv.items.some((i) => i.key === pe.key && i.unit_price_paise === pe.to_paise),
      editKey: pe?.key ?? mv.items.find((i) => i.state === 'APPROVED')?.key ?? null,
    },
    c: { items: cv?.items.length ?? 0, budgetSet: cv?.budget_paise != null, selection: cv?.selection?.status ?? null, selectionTotal: cv?.selection ? cv.selection.total_display : null },
    s: { ...(scenario?.domain === 'ro' ? { domain: 'ro' as const } : {}), hasAnswer: scenario?.answer != null, answerIsClip: scenario?.answer?.kind === 'clip', priceEdit: pe ? { key: pe.key, rupees: pe.to_paise / 100 } : null },
  };
}

const isVisible = (el: Element | null): el is HTMLElement => !!el && (el as HTMLElement).getClientRects().length > 0;
function firstVisible(doc: Document | null | undefined, sel: string): HTMLElement | null {
  for (const el of Array.from(doc?.querySelectorAll(sel) ?? [])) if (isVisible(el)) return el as HTMLElement;
  return null;
}
/** B10 Phase 3: a spotlight target must be visible and usable: never a disabled control (or a wrapper whose only
 * control is disabled), never inside a closed <details>. */
function isUsable(el: HTMLElement): boolean {
  if (!isVisible(el)) return false;
  if (el.matches(':disabled, [aria-disabled="true"]')) return false;
  const controls = el.matches('button, input, select, textarea, a[href]') ? [] : Array.from(el.querySelectorAll<HTMLElement>('button, input, select, textarea, a[href]'));
  if (controls.length > 0 && controls.every((c) => c.matches(':disabled, [aria-disabled="true"]'))) return false;
  const det = el.closest('details');
  return !det || det.open || !!el.closest('summary');
}
/** The findings voice note's player state (AudioButton exposes data-audio-state). */
function clipAudioOf(doc: Document | null | undefined): 'none' | 'playing' | 'stopped' {
  const st = doc?.querySelector('[data-composer="findings"] [data-guide-target="play-clip"] [data-audio-state]')?.getAttribute('data-audio-state');
  if (st === 'starting' || st === 'playing') return 'playing';
  if (st === 'paused' || st === 'ended') return 'stopped';
  return 'none';
}
/** Height of the nearest scrolling ancestor's visible area (a workspace column, or the pane's own viewport). */
function scrollParentHeight(el: HTMLElement): number {
  const w = el.ownerDocument.defaultView;
  for (let a = el.parentElement; a && w; a = a.parentElement) {
    const oy = w.getComputedStyle(a).overflowY;
    if ((oy === 'auto' || oy === 'scroll') && a.clientHeight > 0) return a.clientHeight;
  }
  return w?.innerHeight ?? 800;
}
function firstUsable(doc: Document | null | undefined, sel: string): HTMLElement | null {
  for (const el of Array.from(doc?.querySelectorAll<HTMLElement>(sel) ?? [])) if (isUsable(el)) return el;
  return null;
}

export function SampleRun({ caseId }: { caseId: string }) {
  const [mv, setMv] = useState<MechanicView | null>(null);
  const [cv, setCv] = useState<CustomerView | null>(null);
  const [gone, setGone] = useState(false);
  // (mvRef, read by the pane reader, is kept current below)
  const [mode, setMode] = useState<Mode>('guided');
  const [tab, setTab] = useState<'garage' | 'customer'>('garage');
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [verifySrc, setVerifySrc] = useState<string | null>(null);
  const mvRef = useRef<MechanicView | null>(null);
  const priceSkipRef = useRef(false);
  const [pane, setPane] = useState<PaneFacts>({ customerScreen: null, customerHeard: null, customerPicked: 0, garageDraft: null, answerPreview: null, verifyOpen: false, receiptSeen: false, verifyValidSeen: false, verifyInvalidSeen: false });
  const [whatsReal, setWhatsReal] = useState(false);
  const [running, setRunning] = useState(false);
  const [ready, setReady] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [restarting, setRestarting] = useState(false);
  const garage = useRef<HTMLIFrameElement>(null);
  const customer = useRef<HTMLIFrameElement>(null);
  const verify = useRef<HTMLIFrameElement>(null);
  const spotted = useRef<string>('');
  const scenario = useScenario(mv?.scenario_id ?? null);
  // DEC-375: R1 is the Murugan / Priya RO story; the garage scenes keep Selvam / Deepak exactly as before.
  const who = SCENE_PEOPLE[scenario?.domain ?? 'garage'];
  const STEPS = stepsFor(scenario?.domain);

  // The page itself never scrolls: each pane scrolls inside itself.
  useEffect(() => {
    document.documentElement.dataset['route'] = 'guided';
    return () => {
      delete document.documentElement.dataset['route'];
    };
  }, []);

  useEvery(1500, () => {
    void api<{ view: MechanicView }>('GET', `/api/cases/${caseId}`).then((r) => (r.ok ? setMv(r.data.view) : r.status === 404 || r.status === 401 || r.status === 403 ? setGone(true) : null));
    void api<{ view: CustomerView }>('GET', '/api/me').then((r) => r.ok && setCv(r.data.view));
  });

  const docOf = useCallback((p: PaneId): Document | null => ((p === 'garage' ? garage : p === 'customer' ? customer : verify).current?.contentDocument ?? null), []);

  // What the panes show right now (read from their DOM). Observations of the receipt and /verify verdicts stick.
  // B10 Phase 3: read on a timer AND immediately on every audio event, click, disclosure toggle and resize in a pane,
  // so the spotlight follows the real next action without waiting for the next tick.
  const readPanes = () => {
    const g = docOf('garage');
    const c = docOf('customer');
    const v = verifyOpen ? docOf('verify') : null;
    const screen = c?.querySelector('main[data-customer-step]')?.getAttribute('data-customer-step') as PaneFacts['customerScreen'] | null;
    const heard = c?.querySelector('.heard[data-intent]')?.getAttribute('data-intent') ?? null;
    const valid = !!v?.querySelector('[data-verdict="VALID"]');
    const invalid = !!v?.querySelector('[data-verdict="INVALID"]') && !!v?.querySelector('[data-tamper="on"]');
    setPane((prev) => {
      const next: PaneFacts = {
        customerScreen: screen ?? null,
        customerHeard: heard === null ? null : heard === 'question' || heard === 'budget' || heard === 'selection' ? heard : 'other',
        customerPicked: c?.querySelectorAll('[data-guide-target="choose-items"] input[type="checkbox"]:checked').length ?? 0,
        customerTotal: (() => { const t = c?.querySelector('button.confirm[data-confirm-total]')?.getAttribute('data-confirm-total'); return t ? formatRupees(Number(t)) : null; })(),
        garageDraft: g?.querySelector('[data-composer="findings"] .review-transcript') ? 'findings' : g?.querySelector('[data-composer="answer"] .review-transcript') ? 'answer' : null,
        answerPreview: g?.querySelector('[data-gate="warn"]') ? 'warn' : g?.querySelector('[data-gate="pass"]') ? 'pass' : null,
        clipAudio: clipAudioOf(g),
        voidSeen: !!prev.voidSeen || !!mvRef.current?.items.some((i) => i.state === 'REAUTH_REQUIRED'),
        priceSkip: priceSkipRef.current,
        priceEditorOpen: !!g?.querySelector('[data-field="price"]'),
        priceDirty: (() => { const inp = g?.querySelector<HTMLInputElement>('[data-field="price"]'); return !!inp && inp.value.trim() !== '' && inp.value !== inp.getAttribute('data-initial'); })(),
        verifyOpen,
        receiptSeen: prev.receiptSeen || screen === 'receipt',
        verifyValidSeen: prev.verifyValidSeen || valid,
        verifyInvalidSeen: prev.verifyInvalidSeen || invalid,
      };
      return JSON.stringify(next) === JSON.stringify(prev) ? prev : next;
    });
  };
  useEvery(600, readPanes);
  mvRef.current = mv;
  const readRef = useRef(readPanes);
  readRef.current = readPanes;
  const rescroll = useRef(false);
  useEvery(1000, () => {
    for (const p of ['garage', 'customer', 'verify'] as const) {
      const d = docOf(p) as (Document & { __glWired?: boolean }) | null;
      if (!d || d.__glWired) continue;
      d.__glWired = true;
      const now = () => window.setTimeout(() => readRef.current(), 0);
      for (const ev of ['play', 'playing', 'pause', 'ended', 'seeked', 'click', 'toggle', 'input', 'change']) d.addEventListener(ev, now, true);
    }
  });
  useEffect(() => {
    const onResize = () => {
      rescroll.current = true;
      readRef.current();
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const facts: Facts | null = mv ? { ...viewFacts(mv, cv, scenario), p: pane } : null;
  const g: Guide | null = facts ? guide(facts) : null;
  const done = facts ? completion(facts) : null;
  const stepIndex = g?.step ? STEPS.findIndex((s) => s.id === g.step) : STEPS.length;
  const guideKey = g ? `${g.step}|${g.pane}|${g.targets.join(',')}|${g.tag ?? ''}` : '';

  /** Spotlight the first visible target in the guide's pane (or the tab that holds it); focus and scroll it. */
  const spotlight = useCallback(
    (gd: Guide, focus: boolean): boolean => {
      for (const p of ['garage', 'customer', 'verify'] as const) {
        const d = docOf(p);
        d?.querySelectorAll('.guide-spot').forEach((el) => {
          el.classList.remove('guide-spot', 'guide-arrow');
          el.removeAttribute('data-guide-tag');
        });
        if (d?.documentElement) delete d.documentElement.dataset['coachActive'];
      }
      if (!gd.pane) return false;
      const doc = docOf(gd.pane);
      let el: HTMLElement | null = null;
      // B10 Phase 3: the first USABLE target (visible, enabled, not inside a closed disclosure), most specific first.
      for (const t of gd.targets) if ((el = firstUsable(doc, `[data-guide-target="${t}"]`))) break;
      if (!el && gd.tab) {
        // the step's module may be collapsed (remembered per device): open it; the target renders on the next pass
        const toggle = doc?.querySelector<HTMLButtonElement>(`[data-module="${gd.tab}"] .ws-mod-toggle[aria-expanded="false"]`);
        if (toggle) {
          toggle.click();
          return false;
        }
        el = firstUsable(doc, `[data-guide-target="tab-${gd.tab}"]`);
      }
      if (!el) return false;
      el.classList.add('guide-spot');
      // B11 1.2/1.3: one dedicated coach style; the arrow only on confirmation-stage targets; a tag says what to do;
      // the pane's other primary buttons step back while a target is lit (look only: behaviour and tab order unchanged)
      if (gd.arrow) el.classList.add('guide-arrow');
      el.setAttribute('data-guide-tag', gd.tag ?? 'Next: tap here');
      if (el.ownerDocument.documentElement) el.ownerDocument.documentElement.dataset['coachActive'] = 'yes';
      // B10 Phase 3: a target taller than most of its scroll area is aligned to its top (centring would hide its
      // heading and first control); anything smaller is centred
      const view = scrollParentHeight(el);
      el.scrollIntoView({ block: el.getBoundingClientRect().height > view * 0.7 ? 'start' : 'center', behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      if (focus) {
        const f = el.matches('button, input, select, textarea, a[href], summary') ? el : el.querySelector<HTMLElement>('button:not([disabled]), input, select, textarea, a[href]');
        f?.focus({ preventScroll: true });
      }
      return true;
    },
    [docOf],
  );

  useEffect(() => {
    if (mode !== 'guided' || !g || spotted.current === guideKey) return;
    if (g.pane === 'garage' || g.pane === 'customer') setTab(g.pane);
    if (spotlight(g, true)) spotted.current = guideKey;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guideKey, mode]);

  // B11 1.2 d: on the confirmation-stage sub-steps the instruction stands out for about 4 s, then the compact bar
  const [prominent, setProminent] = useState(false);
  useEffect(() => {
    if (!g?.arrow || mode !== 'guided') return setProminent(false);
    setProminent(true);
    const t = window.setTimeout(() => setProminent(false), 4000);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guideKey, mode]);

  // Guided mode: when the real next action changes, move attention to it (once per change), and switch the visible
  // pane on narrow screens. Explore mode clears every spotlight.
  useEvery(700, () => {
    if (!g) return;
    if (mode === 'explore') {
      // Always clear: switching mode resets spotted.current before this runs, so a spotlight could otherwise stay.
      for (const p of ['garage', 'customer', 'verify'] as const) {
        const d = docOf(p);
        d?.querySelectorAll('.guide-spot').forEach((el) => {
          el.classList.remove('guide-spot', 'guide-arrow');
          el.removeAttribute('data-guide-tag');
        });
        if (d?.documentElement) delete d.documentElement.dataset['coachActive'];
      }
      spotted.current = '';
      return;
    }
    if (spotted.current !== guideKey) {
      if (g.pane === 'garage' || g.pane === 'customer') setTab(g.pane);
      if (g.pane === 'customer' && verifyOpen && g.step !== 'verify') setVerifyOpen(false);
      if (spotlight(g, true)) spotted.current = guideKey;
    } else {
      // B10 Phase 3: the lit control must still be usable; after a resize it is brought back into view (no focus move)
      const lit = g.pane ? docOf(g.pane)?.querySelector<HTMLElement>('.guide-spot') : null;
      // a more specific target may have become usable since (e.g. "Hear Selvam" is busy for a moment while starting)
      let best: HTMLElement | null = null;
      for (const t of g.targets) if ((best = firstUsable(g.pane ? docOf(g.pane) : null, `[data-guide-target="${t}"]`))) break;
      if (!lit || !isUsable(lit) || (best && best !== lit) || rescroll.current) {
        rescroll.current = false;
        spotlight(g, false);
      }
    }
    // "Do this step for me" is enabled only when its exact control exists and is enabled (preconditions met).
    const press = g.doForMe ? DO_FOR_ME_PRESS[g.doForMe] : null;
    const el = press?.pane && press.selector ? firstVisible(docOf(press.pane), press.selector) : null;
    setReady(!!g.doForMe && (g.doForMe === 'open-verify' ? !!mv?.has_receipt : !!el && !(el as HTMLButtonElement).disabled));
  });

  /** One press, one whitelisted action, through the same code path as the manual control (A1). */
  const doForMe = async (id: DoForMeId) => {
    setRunning(true);
    setNote(null);
    try {
      if (id === 'open-verify') {
        const res = await fetch(`/api/cases/${caseId}/receipt.json`, { credentials: 'same-origin', cache: 'no-store' });
        if (!res.ok) return setNote('The record appears after the first confirmation.');
        localStorage.setItem('gl-sample-record', await res.text());
        setVerifySrc(`/sample/verify?from=sample&t=${Date.now()}`);
        setVerifyOpen(true);
        setTab('customer');
        return;
      }
      const press = DO_FOR_ME_PRESS[id];
      if (g) spotlight(g, false); // the same resolver as "Show me": switch pane, open the module, scroll into view
      const el = press.pane && press.selector ? firstUsable(docOf(press.pane), press.selector) : null;
      if (!el) return setNote('That control is not on screen yet.');
      el.click();
    } finally {
      window.setTimeout(() => setRunning(false), 700);
    }
  };

  const openVerifyManually = async (code: string | null = null) => {
    const res = await fetch(`/api/cases/${caseId}/receipt.json`, { credentials: 'same-origin', cache: 'no-store' });
    if (!res.ok) return setNote('The record appears after the first confirmation.');
    localStorage.setItem('gl-sample-record', await res.text());
    setVerifySrc(`/sample/verify?from=sample&t=${Date.now()}${code && /^[0-9a-f]{8}$/i.test(code) ? `&code=${code}` : ''}`);
    setVerifyOpen(true);
    setTab('customer');
  };

  // B10 Phase 4: a Verify link inside a pane (receipt on the phone or in the garage) opens THIS Verify module with
  // this case's record (the panes cannot frame /verify itself). Same origin only.
  const openVerifyRef = useRef(openVerifyManually);
  openVerifyRef.current = openVerifyManually;
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin) return;
      const d = e.data as { type?: unknown; code?: unknown } | null;
      if (d?.type === OPEN_VERIFY) void openVerifyRef.current(typeof d.code === 'string' ? d.code : null);
      if (d?.type === SHOW_PHONE) {
        setVerifyOpen(false);
        setTab('customer');
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);
  /** The standalone /verify in a new tab, handed this case's record in this browser (nothing is uploaded). */
  const openVerifyTab = async () => {
    const tab = window.open('about:blank', '_blank');
    const res = await fetch(`/api/cases/${caseId}/receipt.json`, { credentials: 'same-origin', cache: 'no-store' });
    if (!res.ok) {
      tab?.close();
      return setNote('The record appears after the first confirmation.');
    }
    localStorage.setItem('gl-sample-record', await res.text());
    if (tab) {
      tab.opener = null;
      tab.location.href = '/verify?from=sample';
    }
  };

  const restart = async () => {
    if (!mv?.scenario_id) return;
    setRestarting(true);
    const r = await api<{ case_id: string }>('POST', '/api/sample/start', { scenario_id: mv.scenario_id, command_id: newCommandId() });
    setRestarting(false);
    if (r.ok) window.location.assign(`/sample/run/${r.data.case_id}`);
    else setNote(r.message);
  };

  if (gone) {
    return (
      <>
        <AppBar role="Guided demo" />
        <main className="page">
          <Banner tone="pending" title="This guided demo has ended">
            <a href="/sample">Start a new one</a>
          </Banner>
        </main>
      </>
    );
  }
  const where = g?.pane ? paneLabel(who)[g.pane] : null;
  const rightPane: 'customer' | 'verify' = verifyOpen ? 'verify' : 'customer';
  // B10 Phase 5: after a price change the phone needs Deepak (re-confirm): its tab pulses in Guided and Explore alike.
  const reconfirm = !!mv?.items.some((i) => i.state === 'REAUTH_REQUIRED');
  const attention = reconfirm && tab !== 'customer' ? 'right' : mode === 'guided' && g?.pane ? (g.pane === 'garage' ? 'garage' : 'right') : null;
  const current = g?.step ? STEPS[stepIndex] : null;
  return (
    <div className="gd" data-mode={mode} data-tab={tab}>
      {/* B9: one slim top bar (no banner): scenario, How the demo works, Leave, theme. */}
      <AppBar role={<span className="gd-title">{mv?.vehicle_label ?? scenario?.title ?? ''}</span>}>
        <button type="button" className="secondary small" onClick={() => setWhatsReal((x) => !x)} data-action="whats-real" aria-expanded={whatsReal}>
          <Icon name="info" size={16} />
          <span className="appbar-label">How the demo works</span>
        </button>
        <button
          type="button"
          className="secondary small"
          onClick={async () => {
            await leaveSample();
            navigate('/sample');
          }}
          data-action="leave-sample"
        >
          <Icon name="arrow-left" size={16} />
          <span className="appbar-label">Leave</span>
        </button>
      </AppBar>
      <main className="gd-main">
        <h1 className="sr-only">Guided demo {mv?.scenario_id ?? ''}: {who.tech}'s {who.place} and {who.customer}'s phone on one case</h1>

        {/* B9: ONE merged progress + coach bar. */}
        <section className="coach" aria-label="Guided walkthrough" data-coach-step={g?.step ?? 'done'}>
          <ol className="coach-map" aria-label="Walkthrough progress">
            {STEPS.map((s, i) => {
              const d = !!done?.[s.id];
              const cur = s.id === g?.step;
              return (
                <li key={s.id} className={d ? 'done' : cur ? 'current' : ''} data-step={s.id} data-done={d ? 'yes' : 'no'} aria-current={cur ? 'step' : undefined} title={s.title}>
                  <span className="coach-dot" aria-hidden="true">
                    {d ? <Icon name="check" size={12} /> : i + 1}
                  </span>
                  <span className="coach-step-label">{s.short}</span>
                  <span className="sr-only">{d ? ' (done)' : cur ? ' (current)' : ''}</span>
                </li>
              );
            })}
          </ol>
          <div className="coach-now">
            {mode === 'guided' ? (
              <p className={`coach-instruction${prominent ? ' coach-prominent' : ''}`} aria-live="polite" data-coach-instruction data-prominent={prominent ? 'yes' : undefined}>
                {where && (
                  <span className={`coach-where coach-where-${where.side}`} data-pane={g?.pane}>
                    {where.side === 'left' && <Icon name="arrow-left" size={14} />}
                    <Icon name={where.icon} size={14} />
                    {where.text}
                    {where.side === 'right' && <Icon name="arrow-right" size={14} />}
                  </span>
                )}
                {current ? <strong>{current.title}. </strong> : <strong>All nine steps are done. </strong>}
                {g?.instruction ?? 'Loading the case…'}
                {g?.skip && (
                  <>
                    {' '}
                    <button
                      type="button"
                      className="link coach-skip"
                      data-action="skip-price-change"
                      onClick={() => {
                        priceSkipRef.current = true;
                        readRef.current();
                      }}
                    >
                      Skip to the receipt
                    </button>
                  </>
                )}
              </p>
            ) : (
              <p className="coach-instruction coach-explore" data-coach-instruction>
                <strong>Explore. </strong>Both screens are the real apps on one case; every section is open. Switch back to Guided at any time.
              </p>
            )}
          </div>
          <div className="coach-actions">
            {mode === 'guided' && g && g.targets.length + (g.tab ? 1 : 0) > 0 && (
              <button type="button" className="secondary small" onClick={() => g && spotlight(g, true)} data-action="show-me">
                <Icon name="info" size={16} />
                <span>Show me</span>
              </button>
            )}
            {mode === 'guided' && g?.doForMe && !g.realTapOnly && (
              <button type="button" className="secondary small" disabled={!ready || running} onClick={() => g.doForMe && void doForMe(g.doForMe)} data-action="do-for-me" data-do-for-me={g.doForMe} title={DO_FOR_ME_PRESS[g.doForMe].what}>
                <Icon name="play" size={16} />
                <span>Do this step for me</span>
              </button>
            )}
            {mode === 'guided' && g?.realTapOnly && (
              <span className="coach-realtap" data-coach="real-tap-only">
                <Icon name="lock" size={16} /> Only {who.customer}'s own tap confirms
              </span>
            )}
            {mode === 'guided' && !g?.step && (
              <a className="button secondary small" href="/sample">
                Try another scenario
              </a>
            )}
            <Segmented
              size="sm"
              label="Walkthrough mode"
              value={mode}
              onChange={(m) => {
                setMode(m);
                spotted.current = '';
              }}
              options={[
                { value: 'guided', label: 'Guided' },
                { value: 'explore', label: 'Explore' },
              ]}
            />
            <button type="button" className="ghost small coach-restart" onClick={() => void restart()} disabled={restarting} data-action="restart-walkthrough" aria-label="Restart the walkthrough" title="Restart the walkthrough">
              <Icon name="refresh" size={16} />
            </button>
          </div>
          {(note || scenario?.id === 'GATE') && (
            <p className="coach-note hint">
              {scenario?.id === 'GATE' && <span className="coach-gate">{scenario.summary} </span>}
              {note}
            </p>
          )}
        </section>

        {whatsReal && (
          <div className="gd-drawer" role="dialog" aria-label="How the demo works">
            <WhatsReal onClose={() => setWhatsReal(false)} />
          </div>
        )}

        <div className="pane-tabs gd-tabs" role="tablist" aria-label="Which screen">
          <button type="button" role="tab" aria-selected={tab === 'garage'} onClick={() => setTab('garage')} data-attention={attention === 'garage' ? 'yes' : undefined}>
            <Icon name="laptop" size={16} /> {who.tech} ({who.place})
          </button>
          <button type="button" role="tab" aria-selected={tab === 'customer'} onClick={() => setTab('customer')} data-attention={attention === 'right' ? 'yes' : undefined}>
            <Icon name={verifyOpen ? 'shield' : 'phone'} size={16} /> {verifyOpen ? 'Verify' : `${who.customer} (phone)`}
          </button>
        </div>

        <div className="gd-panes" data-tab={tab}>
          <section className="gd-pane gd-pane-garage" aria-label={`${who.tech}'s ${who.place} workspace`} data-attention={attention === 'garage' ? 'yes' : undefined}>
            <iframe ref={garage} src={`/sample/garage/${caseId}`} title={`${who.tech}'s ${who.place} workspace (the real ${who.place} app)`} />
          </section>
          <section className="gd-pane gd-pane-right" aria-label={rightPane === 'verify' ? 'Verify the record' : `${who.customer}'s phone`} data-attention={attention === 'right' ? 'yes' : undefined}>
            <div className="gd-right-switch" role="group" aria-label="Right-hand screen">
              <button type="button" aria-pressed={rightPane === 'customer'} onClick={() => setVerifyOpen(false)}>
                <Icon name="phone" size={14} /> {who.customer}'s phone
              </button>
              <button type="button" aria-pressed={rightPane === 'verify'} disabled={!mv?.has_receipt} onClick={() => (verifySrc ? setVerifyOpen(true) : void openVerifyManually(null))} data-action="open-verify-pane">
                <Icon name="shield" size={14} /> Verify the record
              </button>
              {rightPane === 'verify' && (
                <button type="button" onClick={() => void openVerifyTab()} data-action="open-verify-tab">
                  <Icon name="link" size={14} /> Open in a new tab
                </button>
              )}
            </div>
            <div className="gd-phone" hidden={rightPane !== 'customer'}>
              <iframe ref={customer} src="/sample/customer" title={`${who.customer}'s phone (the real customer app)`} />
            </div>
            {verifySrc && (
              <div className="gd-verify" hidden={rightPane !== 'verify'}>
                <iframe ref={verify} src={verifySrc} title="Verify the record (the real /verify page)" />
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
