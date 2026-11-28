// Role-specific views built from ledger state only. All money and quantity text comes from src/render
// (templates and numbers.ts) applied to ledger values (GL-9). Customer views carry no hashes, provider names,
// other cases or mechanic-only data.
import { budgetOptions } from '../src/engine/budget.ts';
import type { EngineEvent } from '../src/engine/events.ts';
import { lineTotal } from '../src/engine/money.ts';
import { labelFor, type RateCard } from '../src/engine/rate-card.ts';
import type { CaseState, Item, Selection } from '../src/engine/state.ts';
import { summary } from '../src/engine/summary.ts';
import type { LedgerLine } from '../src/ledger/chain.ts';
import { formatRupees } from '../src/render/numbers.ts';
import { budgetSet, confirmedNotice, FIXED_TEMPLATES, itemLine, readback } from '../src/render/templates.ts';
import type { SpendTotals } from './spend.ts';
import type {
  Banner,
  CustomerItemView,
  CustomerSelectionView,
  CustomerView,
  FeedEntry,
  MechanicView,
  OptionsView,
  SelectionLineView,
  SpeechStatus,
  SummaryView,
  Twin,
} from './view-types.ts';

const twinFixed = (name: keyof typeof FIXED_TEMPLATES, lang: CaseState['customer_language']): Twin => ({ text: FIXED_TEMPLATES[name][lang], en: FIXED_TEMPLATES[name].en });

function items(state: CaseState): Item[] {
  return state.item_order.map((id) => state.items[id]).filter((i): i is Item => i !== undefined);
}

function latestSelection(state: CaseState): Selection | null {
  const id = state.selection_order.at(-1);
  return id ? (state.selections[id] ?? null) : null;
}

function line(card: RateCard, lang: CaseState['customer_language'], key: string, itemId: string, qty: number, unit: number): SelectionLineView {
  const total = lineTotal(qty, unit);
  return { item_id: itemId, label: labelFor(card, key, lang), label_en: labelFor(card, key, 'en'), qty, price_paise: total, price_display: formatRupees(total) };
}

function selectionView(sel: Selection, state: CaseState, card: RateCard, speech: SpeechStatus): CustomerSelectionView {
  const lang = state.customer_language;
  return {
    selection_id: sel.selection_id,
    status: sel.status,
    total_paise: sel.total_paise,
    total_display: formatRupees(sel.total_paise),
    over_budget: sel.over_budget,
    items: sel.items.map((s) => line(card, lang, s.key, s.item_id, s.qty, s.unit_price_paise)),
    deferred: sel.deferred_item_ids.map((id) => {
      const it = state.items[id]!;
      return { item_id: id, label: labelFor(card, it.key, lang), label_en: labelFor(card, it.key, 'en') };
    }),
    readback: { text: readback(lang, sel, card).display, en: readback('en', sel, card).display },
    has_audio: sel.status === 'ACTIVE' && speech === 'available',
  };
}

function summaryView(state: CaseState, card: RateCard): SummaryView {
  const s = summary(state);
  const lang = state.customer_language;
  const map = (l: (typeof s.approved)[number]) => line(card, lang, l.key, l.item_id, l.qty, l.unit_price_paise);
  return { lines: s.approved.map(map), total_paise: s.total_paise, total_display: formatRupees(s.total_paise), pending_reauth: s.pending_reauth.map(map), later: s.deferred.map(map) };
}

function banners(state: CaseState): Banner[] {
  const latest = latestSelection(state);
  const reauth = items(state).some((i) => i.state === 'REAUTH_REQUIRED');
  const out: Banner[] = [];
  if (reauth || (latest?.status === 'STALE' && (latest.stale_reason ?? '').startsWith('item '))) out.push('price_changed');
  if (latest?.status === 'STALE') out.push('stale_selection');
  if (latest?.status === 'CONFIRMED' && !reauth) out.push('confirmed');
  return out;
}

export interface ViewContext {
  readonly rateCard: RateCard;
  readonly speech: SpeechStatus;
  readonly integrity: 'OK' | 'BROKEN';
}

export function customerView(state: CaseState, ctx: ViewContext): CustomerView {
  const lang = state.customer_language;
  const card = ctx.rateCard;
  const latest = latestSelection(state);
  const visible = items(state).filter((i) => i.state !== 'PROPOSED' && i.state !== 'REMOVED');
  const itemViews: CustomerItemView[] = visible.map((i) => {
    const total = lineTotal(i.qty, i.unit_price_paise);
    const snap = latest?.items.find((s) => s.item_id === i.item_id);
    const prev = snap && snap.version !== i.version ? lineTotal(snap.qty, snap.unit_price_paise) : null;
    return {
      item_id: i.item_id,
      version: i.version,
      key: i.key,
      label: labelFor(card, i.key, lang),
      label_en: labelFor(card, i.key, 'en'),
      qty: i.qty,
      unit_price_paise: i.unit_price_paise,
      price_paise: total,
      price_display: formatRupees(total),
      urgency_chip: i.urgency === 'urgent' ? twinFixed('urgent_chip', lang) : null,
      state: i.state,
      selectable: i.state === 'SENT' || i.state === 'REAUTH_REQUIRED',
      previous_price_paise: prev !== null && prev !== total ? prev : null,
      previous_price_display: prev !== null && prev !== total ? formatRupees(prev) : null,
    };
  });

  let options: OptionsView = { kind: 'no_budget' };
  if (state.budget_paise !== null) {
    const r = budgetOptions(visible, state.budget_paise);
    options =
      r.kind === 'narrow_first'
        ? { kind: 'narrow_first', max: r.max }
        : {
            kind: 'options',
            options: r.options.map((o) => ({
              item_ids: o.item_ids,
              labels: o.keys.map((k) => labelFor(card, k, lang)),
              labels_en: o.keys.map((k) => labelFor(card, k, 'en')),
              total_paise: o.total_paise,
              total_display: formatRupees(o.total_paise),
            })),
          };
  }

  const sum = summaryView(state, card);
  const b = banners(state);
  return {
    role: 'customer',
    revision: state.event_count,
    vehicle_label: state.vehicle_label,
    language: lang,
    budget_paise: state.budget_paise,
    budget: state.budget_paise === null ? null : { text: budgetSet(lang, state.budget_paise).display, en: budgetSet('en', state.budget_paise).display },
    items: itemViews,
    options,
    selection: latest ? selectionView(latest, state, card, ctx.speech) : null,
    summary: sum,
    banners: b,
    confirmed_notice: sum.total_paise > 0 && b.includes('confirmed') ? { text: confirmedNotice(lang, sum.total_paise).display, en: confirmedNotice('en', sum.total_paise).display } : null,
    texts: { review_prompt: twinFixed('review_prompt', lang), stale: twinFixed('stale', lang), machine_label: twinFixed('machine_label', lang), greeting: twinFixed('greeting', lang) },
    speech: ctx.speech,
    integrity: ctx.integrity,
  };
}

// ---------------- mechanic ----------------

function labelOf(state: CaseState, card: RateCard, itemId: string): string {
  const it = state.items[itemId];
  return it ? labelFor(card, it.key, 'en') : 'item';
}

function chipFor(e: EngineEvent): string {
  if (e.actor === 'mechanic') return 'You';
  if (e.actor === 'system') return 'System';
  if (e.type === 'SPOKEN_HINT' || (e.type === 'SELECTION_PROPOSED' && e.source !== 'tap')) return 'Heard (evidence only)';
  return e.type === 'CUSTOMER_CONFIRM' ? 'Customer confirmed (tap)' : 'Customer tap';
}

function describe(e: EngineEvent, state: CaseState, card: RateCard): string {
  switch (e.type) {
    case 'CASE_OPENED':
      return `Case opened${e.payload.vehicle_label ? ` for ${e.payload.vehicle_label}` : ''} (customer language: ${e.payload.customer_language})`;
    case 'ITEM_PROPOSED': {
      const it = e.payload.item;
      return `Added ${labelFor(card, it.key, 'en')} x${it.qty} at ${formatRupees(it.unit_price_paise)}${it.price_source === 'rate_card' ? ' (rate card)' : ' (your price)'}${it.urgency === 'urgent' ? ', marked urgent' : it.urgency === 'can_wait' ? ', can wait' : ''}`;
    }
    case 'ITEM_EDITED': {
      const c = e.payload.changes;
      const parts: string[] = [];
      if (c.unit_price_paise !== undefined) parts.push(`price ${formatRupees(c.unit_price_paise)}`);
      if (c.qty !== undefined) parts.push(`qty ${c.qty}`);
      if (c.key !== undefined) parts.push(`item ${labelFor(card, c.key, 'en')}`);
      if (c.urgency !== undefined) parts.push(`urgency ${c.urgency.replace('_', ' ')}`);
      return `Changed ${labelOf(state, card, e.payload.item_id)}: ${parts.join(', ') || 'details'} (version ${e.payload.to_version})`;
    }
    case 'ITEM_REMOVED':
      return `Removed ${labelOf(state, card, e.payload.item_id)}`;
    case 'ITEMS_SENT':
      return `Sent ${e.payload.item_ids.length} item${e.payload.item_ids.length === 1 ? '' : 's'} to the customer`;
    case 'BUDGET_SET':
      return `Customer set a budget of ${formatRupees(e.payload.budget_paise)}`;
    case 'SELECTION_PROPOSED':
      return e.payload.origin === 'customer_tap'
        ? `Customer is reviewing ${e.payload.items.map((i) => labelFor(card, i.key, 'en')).join(' + ')}: ${formatRupees(e.payload.total_paise)}`
        : 'A spoken suggestion was shown to the customer (not a decision)';
    case 'CUSTOMER_CONFIRM':
      return `Customer confirmed ${e.payload.items.map((i) => labelFor(card, i.key, 'en')).join(' + ')}: ${formatRupees(e.payload.total_paise)}`;
    case 'CUSTOMER_DECLINE':
      return `Customer declined ${e.payload.item_ids.map((id) => labelOf(state, card, id)).join(', ')}`;
    case 'SPOKEN_HINT':
      return 'Customer reply heard (evidence only)';
    case 'PROVIDER_FAULT':
      return `Speech service problem during ${e.payload.stage}; nothing changed`;
    case 'QUESTION_ASKED':
      return 'Customer asked a question';
    case 'ANSWER_SENT':
      return 'You answered the customer';
    case 'RECOVERY_NOTE':
      return 'The record set aside an incomplete final line after a restart';
    case 'LINK_ISSUED':
      return e.payload.replaces ? 'New customer link created (the old one no longer works)' : 'Customer link created';
    case 'LINK_REVOKED':
      return 'Customer link revoked';
  }
}

function customerSees(state: CaseState, card: RateCard, integrity: 'OK' | 'BROKEN'): Twin {
  const lang = state.customer_language;
  if (integrity === 'BROKEN') return { text: '', en: 'This case cannot be changed; its record failed verification.' };
  const latest = latestSelection(state);
  const reauth = items(state).some((i) => i.state === 'REAUTH_REQUIRED');
  if (latest?.status === 'ACTIVE') return { text: readback(lang, latest, card).display, en: readback('en', latest, card).display };
  if (latest && (latest.status === 'STALE' || reauth)) return twinFixed('stale', lang);
  if (latest?.status === 'CONFIRMED') {
    const t = summary(state).total_paise;
    return { text: confirmedNotice(lang, t).display, en: confirmedNotice('en', t).display };
  }
  const sent = items(state).filter((i) => i.state === 'SENT');
  if (sent.length > 0) {
    return { text: sent.map((i) => itemLine(lang, i, card).display).join(' · '), en: sent.map((i) => itemLine('en', i, card).display).join(' · ') };
  }
  return { text: '', en: 'Nothing has been sent to the customer yet.' };
}

export interface MechanicContext extends ViewContext {
  readonly caseId: string;
  readonly lines: readonly LedgerLine[];
  readonly integrityReason: string | null;
  readonly spend: SpendTotals;
}

export function mechanicView(state: CaseState, ctx: MechanicContext): MechanicView {
  const card = ctx.rateCard;
  const lang = state.customer_language;
  const latest = latestSelection(state);
  const reauth = items(state).some((i) => i.state === 'REAUTH_REQUIRED');
  const sum = summaryView(state, card);
  const feed: FeedEntry[] = ctx.lines.map((l) => ({ seq: l.seq, at: l.event.at, type: l.event.type, actor: l.event.actor, source: l.event.source, chip: chipFor(l.event), text: describe(l.event, state, card) }));
  return {
    role: 'mechanic',
    revision: state.event_count,
    case_id: ctx.caseId,
    vehicle_label: state.vehicle_label,
    customer_language: lang,
    opened_at: state.opened_at,
    integrity: ctx.integrity,
    integrity_reason: ctx.integrityReason,
    items: items(state)
      .filter((i) => i.state !== 'REMOVED')
      .map((i) => ({
        item_id: i.item_id,
        version: i.version,
        key: i.key,
        label_en: labelFor(card, i.key, 'en'),
        label_ta: labelFor(card, i.key, 'ta'),
        label_customer: labelFor(card, i.key, lang),
        qty: i.qty,
        unit_price_paise: i.unit_price_paise,
        price_paise: lineTotal(i.qty, i.unit_price_paise),
        price_display: formatRupees(lineTotal(i.qty, i.unit_price_paise)),
        price_source: i.price_source,
        urgency: i.urgency,
        urgency_source: i.urgency_source,
        state: i.state,
      })),
    budget_paise: state.budget_paise,
    selection: latest ? selectionView(latest, state, card, ctx.speech) : null,
    summary: sum,
    feed,
    link: state.customer_link ? { status: state.customer_link.status, at: state.customer_link.at } : { status: 'none', at: null },
    customer_sees: customerSees(state, card, ctx.integrity),
    confirmed:
      latest?.status === 'CONFIRMED' && !reauth && sum.total_paise > 0
        ? { total_paise: sum.total_paise, en: confirmedNotice('en', sum.total_paise).display, ta: confirmedNotice('ta', sum.total_paise).display, customer: confirmedNotice(lang, sum.total_paise).display }
        : null,
    spend: ctx.spend,
    speech: ctx.speech,
  };
}
