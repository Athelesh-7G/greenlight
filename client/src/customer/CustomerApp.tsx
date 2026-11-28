// Deepak's experience (FR-C1..C3, C6, C7, C9..C12). One screen at a time; Hindi-first with an English UI toggle.
// Nothing here can approve except the Confirm control; no state change is shown before the server confirms it.
import { useEffect, useMemo, useRef, useState } from 'react';
import { formatRupees } from '../../../src/render/numbers.ts';
import type { CustomerItemView, CustomerView } from '../../../server/view-types.ts';
import { command } from '../lib/api.ts';
import { useLiveView, type Connection } from '../lib/live.ts';
import { useUiLocale, type UiLocale } from '../lib/locale.ts';
import { Banners } from './Banners.tsx';
import { ConfirmButton } from './ConfirmButton.tsx';
import { both, t } from './strings.ts';

type Step = 'items' | 'budget' | 'choose' | 'review' | 'done';

function Bi({ hi, en, locale, className }: { hi: string; en: string; locale: UiLocale; className?: string }) {
  return (
    <span className={className}>
      <span lang="hi">{hi}</span>
      {locale === 'en' && <span className="twin">{en}</span>}
    </span>
  );
}

function L({ k, locale }: { k: Parameters<typeof both>[0]; locale: UiLocale }) {
  // Buttons and labels follow the UI locale only.
  return <span lang={locale}>{t(k, locale)}</span>;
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
  const map: Partial<Record<CustomerItemView['state'], Parameters<typeof both>[0]>> = { APPROVED: 'approved', DEFERRED: 'deferred', DECLINED: 'declined', REAUTH_REQUIRED: 'needsReconfirm' };
  const k = map[item.state];
  if (!k) return null;
  const icon = item.state === 'APPROVED' ? '✓' : item.state === 'REAUTH_REQUIRED' ? '!' : '…';
  return (
    <span className={`badge badge-${item.state.toLowerCase()}`}>
      <span aria-hidden="true">{icon} </span>
      {t(k, locale)}
    </span>
  );
}

function ItemRow({ item, locale, children }: { item: CustomerItemView; locale: UiLocale; children?: React.ReactNode }) {
  return (
    <li className="item-row" data-item={item.item_id}>
      {children}
      <div className="item-main">
        <Bi hi={item.label} en={item.label_en} locale={locale} className="item-label" />
        <span className="chips">
          <span className="chip">{t('chipSelvam', locale)}</span>
          <span className="chip">{t('chipRateCard', locale)}</span>
          {item.urgency_chip && (
            <span className="chip chip-urgent">
              <span aria-hidden="true">⚑ </span>
              {locale === 'en' ? item.urgency_chip.en : item.urgency_chip.text}
            </span>
          )}
          <StateBadge item={item} locale={locale} />
        </span>
      </div>
      <div className="item-price">
        <strong>{item.price_display}</strong>
        {item.previous_price_display && (
          <span className="was">
            {t('wasPrice', locale)} <s>{item.previous_price_display}</s>
          </span>
        )}
      </div>
    </li>
  );
}

function ItemsScreen({ view, locale, go }: { view: CustomerView; locale: UiLocale; go: (s: Step) => void }) {
  const visible = view.items;
  if (visible.length === 0) return <p className="hint">{t('waiting', locale)}</p>;
  return (
    <section className="screen">
      <h2>
        <L k="fromSelvam" locale={locale} />
      </h2>
      <ul className="item-list">
        {visible.map((i) => (
          <ItemRow key={i.item_id} item={i} locale={locale} />
        ))}
      </ul>
      <div className="actions">
        <button type="button" className="primary" onClick={() => go('choose')}>
          <L k="chooseWork" locale={locale} />
        </button>
        <button type="button" className="secondary" onClick={() => go('budget')}>
          <L k="setBudget" locale={locale} />
        </button>
      </div>
    </section>
  );
}

function BudgetScreen({ view, locale, go, onPreset }: { view: CustomerView; locale: UiLocale; go: (s: Step) => void; onPreset: (ids: readonly string[]) => void }) {
  const [rupees, setRupees] = useState(view.budget_paise !== null ? String(view.budget_paise / 100) : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async (value: number) => {
    setBusy(true);
    setError(null);
    const r = await command<{ view: CustomerView }>('POST', '/api/me/budget', { amount_paise: Math.round(value * 100) });
    setBusy(false);
    if (!r.ok) setError(r.code === 'INVALID_REQUEST' || r.code === 'INVALID_MONEY' ? t('budgetHelp', locale) : t('error', locale));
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
          <button key={v} type="button" className="chip-button" onClick={() => {
            setRupees(String(v));
            void save(v);
          }}>
            {formatRupees(v * 100)}
          </button>
        ))}
      </div>
      <button type="button" className="primary" disabled={!valid || busy} onClick={() => void save(parsed)}>
        <L k="saveBudget" locale={locale} />
      </button>
      {error && <p className="status status-stale">{error}</p>}
      {view.budget && (
        <p className="template">
          <Bi hi={view.budget.text} en={view.budget.en} locale={locale} />
        </p>
      )}
      {view.options.kind === 'options' && (
        <>
          <h3>
            <L k="options" locale={locale} />
          </h3>
          {view.options.options.length === 0 && <p className="hint">{t('noOptions', locale)}</p>}
          <ul className="option-list">
            {view.options.options.map((o) => (
              <li key={o.item_ids.join('+')}>
                <button type="button" className="option-card" onClick={() => onPreset(o.item_ids)}>
                  <Bi hi={o.labels.join(' + ')} en={o.labels_en.join(' + ')} locale={locale} />
                  <strong>{o.total_display}</strong>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {view.options.kind === 'narrow_first' && <p className="hint">{t('narrow', locale)}</p>}
      <button type="button" className="secondary" onClick={() => go('choose')}>
        <L k="chooseWork" locale={locale} />
      </button>
    </section>
  );
}

function ChooseScreen({ view, locale, preset, go }: { view: CustomerView; locale: UiLocale; preset: readonly string[] | null; go: (s: Step) => void }) {
  const selectable = view.items.filter((i) => i.selectable);
  const others = view.items.filter((i) => !i.selectable);
  const [picked, setPicked] = useState<Set<string>>(() => new Set(preset ?? selectable.map((i) => i.item_id).filter((id) => view.selection?.items.some((s) => s.item_id === id))));
  const [later, setLater] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const total = selectable.filter((i) => picked.has(i.item_id)).reduce((s, i) => s + i.price_paise, 0);
  const over = view.budget_paise !== null && total > view.budget_paise;
  const toggle = (set: Set<string>, id: string) => {
    const n = new Set(set);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  };
  const submit = async () => {
    setBusy(true);
    setError(null);
    const r = await command<{ view: CustomerView }>('POST', '/api/me/selection', {
      item_ids: selectable.filter((i) => picked.has(i.item_id)).map((i) => i.item_id),
      deferred_item_ids: selectable.filter((i) => !picked.has(i.item_id) && later.has(i.item_id)).map((i) => i.item_id),
    });
    setBusy(false);
    if (!r.ok) setError(t('error', locale));
    else go('review');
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
      <p className="running-total">
        <L k="runningTotal" locale={locale} />: <strong>{formatRupees(total)}</strong>
      </p>
      {over && <p className="status status-pending">{t('overBudget', locale)}</p>}
      <button type="button" className="primary" disabled={picked.size === 0 || busy} onClick={() => void submit()}>
        <L k="review" locale={locale} />
      </button>
      {error && <p className="status status-stale">{error}</p>}
    </section>
  );
}

export function ReviewScreen({ view, locale, connection, onConfirm, busy, onChange }: { view: CustomerView; locale: UiLocale; connection: Connection; onConfirm: (id: string, total: number) => void; busy: boolean; onChange: () => void }) {
  const sel = view.selection;
  const audio = useRef<HTMLAudioElement | null>(null);
  const [audioFailed, setAudioFailed] = useState(false);
  if (!sel) return null;
  const play = () => {
    // Set the source and play inside the tap handler, so iOS treats it as a user gesture.
    const el = audio.current;
    if (!el) return;
    setAudioFailed(false);
    el.src = `/api/me/selection/${encodeURIComponent(sel.selection_id)}/audio`;
    el.play().catch(() => setAudioFailed(true));
  };
  return (
    <section className="screen">
      <h2>
        <L k="reviewTitle" locale={locale} />
      </h2>
      <p className="template readback">
        <Bi hi={sel.readback.text} en={sel.readback.en} locale={locale} />
      </p>
      <span className="chip">{t('chipRateCard', locale)}</span>
      {sel.has_audio ? (
        <button type="button" className="secondary" onClick={play}>
          {t('play', locale)}
        </button>
      ) : (
        <p className="hint">{view.speech === 'paused' ? t('speechPaused', locale) : t('audioUnavailable', locale)}</p>
      )}
      <audio ref={audio} onError={() => setAudioFailed(true)} preload="none" />
      {audioFailed && <p className="hint">{t('audioUnavailable', locale)}</p>}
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
      <p className="running-total">
        {t('total', locale)}: <strong>{sel.total_display}</strong>
      </p>
      {sel.over_budget && <p className="status status-pending">{t('overBudget', locale)}</p>}
      <p className="neutral-line">
        <span lang="hi">{view.texts.review_prompt.text}</span>
        {locale === 'en' && <span className="twin">{view.texts.review_prompt.en}</span>}
      </p>
      <ConfirmButton selection={sel} connection={connection} busy={busy} onConfirm={onConfirm} />
      <button type="button" className="secondary" onClick={onChange}>
        <L k="change" locale={locale} />
      </button>
    </section>
  );
}

function DoneScreen({ view, locale, go }: { view: CustomerView; locale: UiLocale; go: (s: Step) => void }) {
  return (
    <section className="screen">
      <h2>
        <L k="doneTitle" locale={locale} />
      </h2>
      <span className="chip chip-confirmed">
        <span aria-hidden="true">✓ </span>
        {t('chipConfirmed', locale)}
      </span>
      {view.confirmed_notice && (
        <p className="template">
          <Bi hi={view.confirmed_notice.text} en={view.confirmed_notice.en} locale={locale} />
        </p>
      )}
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
      <button type="button" className="secondary" onClick={() => go('items')}>
        <L k="fromSelvam" locale={locale} />
      </button>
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
  const [locale, setLocale] = useUiLocale('hi');
  const { view, connection, refetch, accept } = useLiveView<CustomerView>('/api/me', '/api/me/stream');
  const [step, setStep] = useState<Step>('items');
  const [preset, setPreset] = useState<readonly string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  // Drop the token from the address bar if the browser kept it (GET /c/<token> redirects to /c).
  useEffect(() => {
    if (window.location.pathname !== '/c') window.history.replaceState({}, '', '/c');
  }, []);

  const signature = useMemo(() => (view ? `${view.selection?.selection_id ?? ''}:${view.selection?.status ?? ''}:${view.items.filter((i) => i.state === 'REAUTH_REQUIRED').length}` : ''), [view]);
  useEffect(() => {
    if (!view) return;
    const forced = autoStep(view);
    if (forced) setStep(forced);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  if (connection === 'unauthorized' || connection === 'gone') {
    return (
      <main className="page customer">
        <p className="banner banner-stale" role="alert" data-neutral="link">
          <Bi {...both('invalidLink')} locale={locale} />
        </p>
      </main>
    );
  }
  if (!view) return <main className="page customer" aria-busy="true" />;

  const confirm = async (selectionId: string, total: number) => {
    setBusy(true);
    setConfirmError(null);
    const r = await command<{ view: CustomerView }>('POST', '/api/me/confirm', { selection_id: selectionId, expected_total_paise: total });
    setBusy(false);
    if (r.ok) accept(r.data.view);
    else {
      setConfirmError(r.code === 'STALE_VIEW' || r.status === 409 ? view.texts.stale.text : t('error', locale));
      await refetch();
    }
  };

  return (
    <main className="page customer">
      <header className="topbar">
        <h1 lang="hi">
          {t('title', 'hi')}
          {view.vehicle_label && <span className="muted">{view.vehicle_label}</span>}
        </h1>
        <LocaleToggle locale={locale} setLocale={setLocale} />
      </header>
      <Banners view={view} connection={connection} locale={locale} />
      {confirmError && <p className="banner banner-stale">{confirmError}</p>}
      {step === 'items' && <ItemsScreen view={view} locale={locale} go={setStep} />}
      {step === 'budget' && (
        <BudgetScreen
          view={view}
          locale={locale}
          go={setStep}
          onPreset={(ids) => {
            setPreset(ids);
            setStep('choose');
          }}
        />
      )}
      {step === 'choose' && <ChooseScreen key={`${view.revision}-${preset?.join() ?? ''}`} view={view} locale={locale} preset={preset} go={setStep} />}
      {step === 'review' && view.selection && <ReviewScreen view={view} locale={locale} connection={connection} onConfirm={(id, total) => void confirm(id, total)} busy={busy} onChange={() => setStep('choose')} />}
      {step === 'review' && !view.selection && <ItemsScreen view={view} locale={locale} go={setStep} />}
      {step === 'done' && <DoneScreen view={view} locale={locale} go={setStep} />}
    </main>
  );
}
