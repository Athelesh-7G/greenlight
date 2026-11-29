// B6 Sample mode ("Interactive Replay with provenance"): a scenario picker (/sample) and the split screen
// (/sample/run/:case): Selvam's garage workspace on the left and Deepak's phone on the right, both the REAL apps in
// same-origin iframes on the same case (both session cookies live in this one browser; DEC-115). The step strip only
// presses the apps' own buttons (or calls the same endpoints they use); it never shortcuts a rule.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CustomerView, MechanicView } from '../../../server/view-types.ts';
import { api, navigate, newCommandId } from '../lib/api.ts';
import { leaveSample, useConfig, useScenario, type ScenarioSummary } from '../lib/sample.ts';
import { loadScenarios } from '../lib/sample.ts';
import { Icon } from '../ui/Icon.tsx';
import { ProgressRail } from '../ui/ds.tsx';
import { Wordmark } from '../ui/Wordmark.tsx';
import { AppBar, Banner, Button, ErrorLine, Skeleton } from '../ui/components.tsx';
import { RunItLive, SampleBanner, WhatsReal } from '../ui/Provenance.tsx';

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
        <AppBar role="Sample" />
        <main className="page">
          <Banner tone="pending" title="Sample mode is not enabled on this server">
            This server runs Live. <a href="/">Back to the start</a>
          </Banner>
        </main>
      </>
    );
  }
  return (
    <>
      <AppBar role="Sample" />
      <main className="page sample-page">
        <header className="masthead sample-head">
          <Wordmark size={18} />
          <h1>Try Greenlight with a recorded conversation</h1>
          <p className="muted">No key needed. Pick a scenario: you play Selvam, the mechanic (left), and Deepak, the customer (right), on the same case. S1 is the full story in about two minutes.</p>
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
                  Start {s.id === 'GATE' ? 'the meaning-check demo' : `sample ${s.id}`}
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

// ---------------- the split screen and its guided step strip ----------------
type Pane = 'garage' | 'customer';
interface Action {
  readonly label: string;
  readonly pane: Pane | null;
  run(): Promise<void> | void;
  /** B6b: the meaning check warned. The strip stops here; only the judge's own press sends anyway. */
  readonly override?: true;
}
interface StepDef {
  readonly id: string;
  readonly title: string;
  readonly hint: string;
}
const STEPS: readonly StepDef[] = [
  { id: 'record', title: 'Selvam records', hint: "Feed Selvam's recorded clip through the app, check the Tamil transcript, decide each finding, then send." },
  { id: 'hear', title: 'Deepak hears', hint: "Deepak's phone shows each item with Selvam's reason in Hindi (recorded Mayura translation) and a price from the rate card." },
  { id: 'ask', title: 'Deepak asks', hint: 'Use the recorded Hindi question (synthetic customer voice) or type one. Deepak reviews what was heard before sending.' },
  { id: 'answer', title: 'Selvam answers', hint: "Selvam's Tamil answer is translated and read back into Tamil; the meaning check runs live on the recorded translation." },
  { id: 'choose', title: 'Deepak chooses', hint: 'Set a budget (recorded line or tap) and choose items. The options and totals are computed here.' },
  { id: 'confirm', title: 'Deepak confirms', hint: 'Only the green Confirm tap authorises work. If Selvam changes a price afterwards, Deepak must confirm again.' },
  { id: 'receipt', title: 'Receipt', hint: 'The Decision Receipt is recomputed from the hash-chained record.' },
  { id: 'verify', title: 'Verify', hint: 'Check the record in /verify (in this browser only), then try tampering and watch it fail.' },
];

function useEvery(ms: number, fn: () => void) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    ref.current();
    const t = window.setInterval(() => ref.current(), ms);
    return () => window.clearInterval(t);
  }, [ms]);
}

export function SampleRun({ caseId }: { caseId: string }) {
  const [mv, setMv] = useState<MechanicView | null>(null);
  const [cv, setCv] = useState<CustomerView | null>(null);
  const [gone, setGone] = useState(false);
  const [tab, setTab] = useState<Pane>('garage');
  const [flags, setFlags] = useState<{ heard: boolean; receipt: boolean; verify: boolean }>({ heard: false, receipt: false, verify: false });
  const [next, setNext] = useState<Action | null>(null);
  const [running, setRunning] = useState(false);
  const [whatsReal, setWhatsReal] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const garage = useRef<HTMLIFrameElement>(null);
  const customer = useRef<HTMLIFrameElement>(null);
  const scenario = useScenario(mv?.scenario_id ?? null);

  useEvery(1500, () => {
    void api<{ view: MechanicView }>('GET', `/api/cases/${caseId}`).then((r) => (r.ok ? setMv(r.data.view) : r.status === 404 || r.status === 401 || r.status === 403 ? setGone(true) : null));
    void api<{ view: CustomerView }>('GET', '/api/me').then((r) => r.ok && setCv(r.data.view));
  });

  const doc = (p: Pane) => (p === 'garage' ? garage : customer).current?.contentDocument ?? null;
  const visible = (el: Element | null): el is HTMLElement => !!el && el instanceof (el.ownerDocument.defaultView?.HTMLElement ?? HTMLElement) && !(el as HTMLButtonElement).disabled && el.getClientRects().length > 0;
  const find = (p: Pane, sel: string): HTMLElement | null => {
    const all = doc(p)?.querySelectorAll(sel) ?? [];
    for (const el of Array.from(all)) if (visible(el)) return el;
    return null;
  };
  const press = (p: Pane, el: HTMLElement) => {
    setTab(p);
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.classList.add('sample-flash');
    window.setTimeout(() => el.classList.remove('sample-flash'), 1200);
    el.click();
  };
  const act = (p: Pane, sel: string, label: string): Action | null => {
    const el = find(p, sel);
    return el ? { label, pane: p, run: () => press(p, el) } : null;
  };
  const setInput = (p: Pane, el: HTMLInputElement, value: string) => {
    const win = doc(p)?.defaultView;
    const setter = win && Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'value')?.set;
    setter?.call(el, value);
    el.dispatchEvent(new (win?.Event ?? Event)('input', { bubbles: true }));
  };

  const status = useCallback(
    (i: number): boolean => {
      if (!mv) return false;
      const sent = mv.items.some((x) => x.state !== 'PROPOSED');
      const answered = mv.questions.some((q) => q.answers.length > 0);
      const confirmedOnce = mv.has_receipt;
      const reauth = mv.items.some((x) => x.state === 'REAUTH_REQUIRED');
      const edited = !scenario?.price_edit || mv.items.some((x) => x.key === scenario.price_edit!.key && x.unit_price_paise === scenario.price_edit!.to_paise);
      return [
        sent,
        sent && (flags.heard || mv.questions.length > 0),
        mv.questions.length > 0,
        answered || (scenario?.answer === null && mv.questions.length > 0),
        !!mv.selection,
        confirmedOnce && !reauth && mv.selection?.status === 'CONFIRMED' && edited,
        flags.receipt,
        flags.verify,
      ][i]!;
    },
    [mv, flags, scenario],
  );
  const current = STEPS.findIndex((_s, i) => !status(i));

  // What "Do this step" presses next, read from the panes' real controls.
  const plan = useCallback((): Action | null => {
    if (!mv || current < 0) return null;
    const sc = scenario;
    switch (STEPS[current]!.id) {
      case 'record':
        if (mv.turns.length === 0)
          return act('garage', '[data-composer="findings"] [data-action="use-transcript"]', 'Use this Tamil transcript') ?? act('garage', '[data-sample-sources="findings"] [data-sample="use-clip"]', "Feed Selvam's recorded clip");
        return (
          act('garage', '[data-action="accept-finding"]', 'Accept the next finding') ??
          act('garage', '[data-action="dismiss-finding"]', 'Dismiss the Needs attention finding (it stays in the record)') ??
          act('garage', '[data-action="send"]', 'Send the items to Deepak')
        );
      case 'hear': {
        const listen = act('customer', '[data-action="browser-voice"], .item-row .audio-control button', 'Listen to the first item');
        const seen = () => setFlags((f) => ({ ...f, heard: true }));
        return listen ? { ...listen, run: () => (listen.run(), seen()) } : { label: "Look at Deepak's phone", pane: 'customer', run: () => (setTab('customer'), seen()) };
      }
      case 'ask':
        return act('customer', '[data-action="send-question"]', 'Send the question') ?? act('customer', '[data-sample-line="question"]', 'Use the recorded question');
      case 'answer': {
        if (sc?.answer === null) return null;
        const gateWarn = find('garage', '[data-gate="warn"]');
        if (gateWarn) {
          // B6b: never tick the override automatically. Highlight the warning and wait for the judge's decision.
          if (!gateWarn.classList.contains('sample-highlight')) {
            gateWarn.classList.add('sample-highlight');
            setTab('garage');
            gateWarn.scrollIntoView({ block: 'center', behavior: 'smooth' });
          }
          return {
            label: 'Selvam checks it and sends anyway (recorded as an override)',
            pane: 'garage',
            override: true,
            run: () => {
              const box = find('garage', '[data-action="override"]') as HTMLInputElement | null;
              if (box && !box.checked) press('garage', box);
              window.setTimeout(() => {
                const send = find('garage', '[data-action="send-answer"]');
                if (send) press('garage', send);
              }, 250);
            },
          };
        }
        return (
          act('garage', '[data-action="send-answer"]', 'Send the answer') ??
          act('garage', '[data-composer="answer"] [data-action="use-transcript"]', 'Translate and check the answer') ??
          act('garage', '[data-composer="answer"] [data-sample="use-clip"]', "Use Selvam's recorded answer") ??
          act('garage', `[data-composer="answer"] [data-sample-text="${sc?.answer?.kind === 'typed' ? sc.answer.text_id : ''}"]`, "Use Selvam's typed answer")
        );
      }
      case 'choose':
        return (
          act('customer', '[data-action="review"]', 'Review the selection') ??
          act('customer', '[data-action="review-these"]', 'Review what was heard') ??
          act('customer', '[data-action="set-budget"]', 'Set the budget') ??
          (cv?.budget_paise == null ? act('customer', '[data-sample-line="budget"]', 'Use the recorded budget line') : null) ??
          act('customer', '[data-sample-line="selection"]', 'Use the recorded selection line') ??
          act('customer', '[data-action="choose"]', 'Go to "choose work"')
        );
      case 'confirm': {
        const confirmBtn = act('customer', 'button.confirm[data-selection]', 'Tap Confirm (the only thing that authorises work)');
        if (confirmBtn) return confirmBtn;
        if (mv.has_receipt && sc?.price_edit && !mv.items.some((x) => x.key === sc.price_edit!.key && x.unit_price_paise === sc.price_edit!.to_paise)) {
          const apply = find('garage', '[data-action="apply-change"]');
          const input = find('garage', '[data-field="price"]') as HTMLInputElement | null;
          if (apply && input)
            return {
              label: `Selvam changes the price to ₹${sc.price_edit.to_paise / 100}`,
              pane: 'garage',
              run: () => {
                setInput('garage', input, String(sc.price_edit!.to_paise / 100));
                window.setTimeout(() => press('garage', apply), 150);
              },
            };
          return act('garage', `[data-action="edit-item"][data-key="${sc.price_edit.key}"]`, `Selvam edits the ${sc.price_edit.key.replace(/_/g, ' ')} price`);
        }
        return act('customer', '[data-action="review"]', 'Review the selection again') ?? act('customer', '[data-action="choose"]', 'Choose the item to confirm again');
      }
      case 'receipt':
        return act('customer', '[data-action="open-receipt"], [data-action="topbar-receipt"]', 'Open the receipt') && {
          label: 'Open the receipt',
          pane: 'customer' as Pane,
          run: () => {
            const el = find('customer', '[data-action="open-receipt"], [data-action="topbar-receipt"]');
            if (el) press('customer', el);
            setFlags((f) => ({ ...f, receipt: true }));
          },
        };
      case 'verify':
        return {
          label: 'Open /verify with this record',
          pane: null,
          run: async () => {
            const res = await fetch(`/api/cases/${caseId}/receipt.json`, { credentials: 'same-origin', cache: 'no-store' });
            if (!res.ok) return setNote('The record is not available yet: it appears after the first confirmation.');
            localStorage.setItem('gl-sample-record', await res.text());
            setFlags((f) => ({ ...f, verify: true }));
            window.open('/verify?from=sample', '_blank', 'noopener');
          },
        };
    }
    return null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mv, cv, current, scenario]);
  useEvery(700, () => setNext(plan()));

  if (gone) {
    return (
      <>
        <AppBar role="Sample" />
        <main className="page">
          <Banner tone="pending" title="This sample has ended">
            <a href="/sample">Start a new sample</a>
          </Banner>
        </main>
      </>
    );
  }
  return (
    <>
      <AppBar role={`Sample ${mv?.scenario_id ?? ''}`}>
        <button type="button" className="secondary small" onClick={() => setWhatsReal((x) => !x)} data-action="whats-real">
          <Icon name="info" size={16} />
          <span className="appbar-label">What's real here</span>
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
          <span className="appbar-label">Leave sample</span>
        </button>
      </AppBar>
      <main className="sample-run">
        <h1 className="sr-only">Sample {mv?.scenario_id ?? ''}: Selvam's garage and Deepak's phone on one case</h1>
        <SampleBanner />
        {whatsReal && <WhatsReal onClose={() => setWhatsReal(false)} />}
        {scenario?.id === 'GATE' && <p className="hint gate-note">{scenario.summary}</p>}
        <div className="sample-strip">
          <ProgressRail label="Sample steps" current={current} steps={STEPS.map((s, i) => ({ key: s.id, label: s.title, done: status(i) }))} />
          <div className="strip-now">
            {current >= 0 ? (
              <>
                <p>
                  <strong>{STEPS[current]!.title}.</strong> {STEPS[current]!.hint}
                  {STEPS[current]!.id === 'answer' && scenario?.answer === null && ` ${scenario.note ?? ''}`}
                </p>
                {next?.override && (
                  <div className="strip-pause" role="alert" data-strip="override-pause">
                    <p>
                      <strong>Greenlight's check warns that the Hindi may not match the Tamil.</strong> Selvam compares the Tamil back-translation and decides: reword it (press "Change my words" in his screen), or send it anyway.
                    </p>
                    <Button
                      variant="secondary"
                      icon="alert"
                      disabled={running}
                      data-action="strip-override"
                      onClick={async () => {
                        setRunning(true);
                        await next.run();
                        window.setTimeout(() => setRunning(false), 800);
                      }}
                    >
                      Selvam checks it and sends anyway (recorded as an override)
                    </Button>
                  </div>
                )}
                {!next?.override && (
                <Button
                  variant="primary"
                  icon="arrow-right"
                  disabled={!next || running}
                  data-action="do-step"
                  onClick={async () => {
                    if (!next) return;
                    setRunning(true);
                    setNote(null);
                    await next.run();
                    window.setTimeout(() => setRunning(false), 600);
                  }}
                >
                  {next ? next.label : STEPS[current]!.id === 'answer' && scenario?.answer === null ? 'No recorded answer: skip by choosing' : 'Waiting for the app…'}
                </Button>
                )}
              </>
            ) : (
              <p>
                <strong>All steps done.</strong> Everything above ran in this container: only the Sarvam results were replayed. <a href="/sample">Try another scenario</a>
              </p>
            )}
            {note && <p className="hint">{note}</p>}
          </div>
        </div>
        <div className="pane-tabs" role="tablist" aria-label="Which screen">
          <button type="button" role="tab" aria-selected={tab === 'garage'} onClick={() => setTab('garage')}>
            <Icon name="laptop" size={16} /> Selvam (garage)
          </button>
          <button type="button" role="tab" aria-selected={tab === 'customer'} onClick={() => setTab('customer')}>
            <Icon name="phone" size={16} /> Deepak (phone)
          </button>
        </div>
        <div className="panes" data-tab={tab}>
          <section className="pane pane-garage" aria-label="Selvam's garage workspace">
            <div className="laptop-frame">
              <div className="laptop-bar" aria-hidden="true">
                <span />
                <span />
                <span />
                <em>Selvam · garage workspace</em>
              </div>
              <iframe ref={garage} src={`/sample/garage/${caseId}`} title="Selvam's garage workspace (the real garage app)" />
            </div>
          </section>
          <section className="pane pane-customer" aria-label="Deepak's phone">
            <div className="phone-frame">
              <div className="phone-notch" aria-hidden="true" />
              <iframe ref={customer} src="/sample/customer" title="Deepak's phone (the real customer app)" />
            </div>
            <p className="phone-caption">Deepak · customer phone</p>
          </section>
        </div>
      </main>
    </>
  );
}
