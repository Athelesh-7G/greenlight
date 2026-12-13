// Role-specific views built from ledger state only. All money and quantity text comes from src/render
// (templates and numbers.ts) applied to ledger values (GL-9); translated text is shown only as Selvam's reason or
// answer, labelled machine-translated, and has passed the number guard (DEC-56). Customer views carry no hashes,
// provider names, other cases or mechanic-only data.
import { createHash } from 'node:crypto';
import { budgetOptions } from '../src/engine/budget.ts';
import type { EngineEvent } from '../src/engine/events.ts';
import { lineTotal } from '../src/engine/money.ts';
import { labelFor, rateItem, type RateCard } from '../src/engine/rate-card.ts';
import type { CaseState, Item, Selection } from '../src/engine/state.ts';
import { parseDetail, translationMessage } from '../src/render/translation-status.ts';
import type { ReasonCheck } from './speech.ts';
import { summary } from '../src/engine/summary.ts';
import type { LedgerLine } from '../src/ledger/chain.ts';
import { formatRupees } from '../src/render/numbers.ts';
import { scenarioIdOf } from './sample.ts';
import { budgetSet, confirmedByCustomer, confirmedNotice, FIXED_TEMPLATES, fixedTemplate, fixedTemplatesFor, itemLine, readback } from '../src/render/templates.ts';
import { labelIn, teluguReviewState } from '../src/render/telugu.ts';
import { extractFindingsIn, isMechLang, profileOf, type MechLang } from '../src/understand/mechanic-language.ts';
import type { Provenance } from '../src/engine/provenance.ts';
import { provenanceView } from '../src/render/provenance-label.ts';
import { itemSpeech, readbackSpeech } from './spoken.ts';
import type {
  Banner,
  CustomerItemView,
  CustomerQuestionView,
  CustomerSelectionView,
  CustomerView,
  FeedEntry,
  FindingView,
  MechanicQuestionView,
  MechanicView,
  OptionsView,
  SelectionLineView,
  SpeechStatus,
  SummaryView,
  Twin,
  ReasonCheckView,
  GlossView,
} from './view-types.ts';

type Lang = CaseState['customer_language'];
/** DEC-236: the fixed templates of the case's domain ("ro-" = RO names and purifier wording). */
const twinFixed = (name: keyof typeof FIXED_TEMPLATES, lang: Lang, caseId: string): Twin => ({ text: fixedTemplate(name, lang, caseId), en: fixedTemplatesFor(caseId)[name].en });

function items(state: CaseState): Item[] {
  return state.item_order.map((id) => state.items[id]).filter((i): i is Item => i !== undefined);
}

function latestSelection(state: CaseState): Selection | null {
  const id = state.selection_order.at(-1);
  return id ? (state.selections[id] ?? null) : null;
}

function line(card: RateCard, lang: Lang, key: string, itemId: string, qty: number, unit: number): SelectionLineView {
  const total = lineTotal(qty, unit);
  return { item_id: itemId, label: labelIn(card, key, lang), label_en: labelFor(card, key, 'en'), qty, price_paise: total, price_display: formatRupees(total) };
}

/** B6: provenance recorded on the speech events, indexed for the views (latest reason translation per item). */
interface ProvIndex {
  readonly reason: Map<string, Provenance[]>;
  readonly turn: Map<string, Provenance[]>;
  readonly qa: Map<string, Provenance[]>;
  /** The exact text sent to translation for each item's latest reason (keys the recorded English gloss). */
  readonly reasonSent: Map<string, string>;
}
function provenanceIndex(lines: readonly LedgerLine[] | undefined): ProvIndex {
  const idx: ProvIndex = { reason: new Map(), turn: new Map(), qa: new Map(), reasonSent: new Map() };
  for (const l of lines ?? []) {
    const e = l.event;
    if (e.type === 'REASON_TRANSLATED') {
      idx.reason.set(e.payload.item_id, e.payload.status === 'ok' ? [...(e.payload.provenance ?? [])] : []);
      idx.reasonSent.set(e.payload.item_id, e.payload.sent_text);
    }
    else if (e.type === 'MECHANIC_TURN') idx.turn.set(e.payload.turn_id, [...(e.payload.provenance ?? [])]);
    else if (e.type === 'QUESTION_ASKED' || e.type === 'ANSWER_SENT') idx.qa.set(e.event_id, [...(e.payload.provenance ?? [])]);
  }
  return idx;
}
const translationProv = (list: readonly Provenance[] | undefined) => {
  const p = list?.find((x) => x.stage === 'translation');
  return p ? provenanceView(p) : null;
};
const sttProv = (list: readonly Provenance[] | undefined) => (list ?? []).filter((x) => x.stage === 'stt').map(provenanceView);

function selectionView(sel: Selection, state: CaseState, card: RateCard, speech: SpeechStatus, hasAudio?: (text: string) => boolean): CustomerSelectionView {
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
      return { item_id: id, label: labelIn(card, it.key, lang), label_en: labelFor(card, it.key, 'en') };
    }),
    readback: { text: readback(lang, sel, card).display, en: readback('en', sel, card).display },
    has_audio: sel.status === 'ACTIVE' && speech === 'available' && (hasAudio ? hasAudio(readbackSpeech(state, sel, card)) : true),
    review_line: twinFixed(sel.basis === 'speech' ? 'review_prompt' : 'review_selection', lang, state.case_id ?? ''),
    basis: sel.basis,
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
  /** B6: the ledger lines (provenance of speech events). */
  readonly lines?: readonly LedgerLine[];
  /** B6: a sample case (recorded results) or a live one, and its scenario. */
  readonly sample?: boolean;
  readonly scenarioId?: string | null;
  /** B6: whether this exact text can be spoken here (a recorded file must exist in Sample mode). */
  readonly hasAudio?: (text: string) => boolean;
  /** B7: the English gloss of a Tamil or Hindi text (cache read; a miss is fetched in the background). */
  readonly glossFor?: ((text: string | null | undefined, source: 'ta' | 'hi') => GlossView | null) | undefined;
  /** DEC-386: the case's mechanic language (absent = Tamil). */
  readonly mechLang?: MechLang;
}

/** Questions (from QUESTION_ASKED) with the answers that reference them (ANSWER_SENT.question_id). */
function qa(state: CaseState) {
  const questions = state.evidence.qa.filter((q) => q.kind === 'question');
  const answers = state.evidence.qa.filter((q) => q.kind === 'answer');
  return questions.map((q) => ({ q, answers: answers.filter((a) => a.question_id === q.event_id) }));
}

/** B4: a receipt exists once at least one confirm tap was recorded. */
function hasConfirmation(state: CaseState): boolean {
  return Object.values(state.selections).some((x) => x.status === 'CONFIRMED');
}

/** Finale Phase 1 (fix 6): a short, non-secret label of the case for the phone's tab-local drafts (never the id). */
export const caseRef = (caseId: string): string => createHash('sha256').update(`case-ref:${caseId}`).digest('hex').slice(0, 16);

export function customerView(state: CaseState, ctx: ViewContext): CustomerView {
  const lang = state.customer_language;
  const mech: MechLang = ctx.mechLang ?? 'ta';
  const card = ctx.rateCard;
  const latest = latestSelection(state);
  const visible = items(state).filter((i) => i.state !== 'PROPOSED' && i.state !== 'REMOVED');
  const prov = provenanceIndex(ctx.lines);
  // English glosses only for a Hindi (non-English) customer: an English customer already reads English.
  // DEC-397: an English-speaking mechanic's words need no English gloss (the gloss service reads Tamil or Hindi).
  const gl = (text: string | null | undefined, src: MechLang) => (lang !== 'en' && src !== 'en' && ctx.glossFor ? ctx.glossFor(text, src) : null);
  const can = (text: string) => ctx.speech === 'available' && (ctx.hasAudio ? ctx.hasAudio(text) : true);
  const itemViews: CustomerItemView[] = visible.map((i) => {
    const total = lineTotal(i.qty, i.unit_price_paise);
    const snap = latest?.items.find((s) => s.item_id === i.item_id);
    const prev = snap && snap.version !== i.version ? lineTotal(snap.qty, snap.unit_price_paise) : null;
    const reason = state.reasons[i.item_id];
    const reasonOk = !!reason && reason.status === 'ok' && !!reason.translated_text && reason.target_language === lang;
    return {
      item_id: i.item_id,
      version: i.version,
      key: i.key,
      label: labelIn(card, i.key, lang),
      label_en: labelFor(card, i.key, 'en'),
      qty: i.qty,
      unit_price_paise: i.unit_price_paise,
      price_paise: total,
      price_display: formatRupees(total),
      urgency_chip: i.urgency === 'urgent' ? twinFixed('urgent_chip', lang, state.case_id ?? '') : null,
      state: i.state,
      selectable: i.state === 'SENT' || i.state === 'REAUTH_REQUIRED',
      previous_price_paise: prev !== null && prev !== total ? prev : null,
      previous_price_display: prev !== null && prev !== total ? formatRupees(prev) : null,
      reason: reasonOk && reason.translated_text ? { text: reason.translated_text, chip: twinFixed('reason_chip', lang, state.case_id ?? ''), provenance: translationProv(prov.reason.get(i.item_id)), gloss: gl(prov.reasonSent.get(i.item_id), mech) } : null,
      reason_pending: !reasonOk && !!i.source_phrase,
      line_en: itemLine('en', i, card).display,
      has_audio: can(itemSpeech(state, i, card)),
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
              labels: o.keys.map((k) => labelIn(card, k, lang)),
              labels_en: o.keys.map((k) => labelFor(card, k, 'en')),
              total_paise: o.total_paise,
              total_display: formatRupees(o.total_paise),
            })),
          };
  }

  const questions: CustomerQuestionView[] = qa(state).map(({ q, answers }) => ({
    question_id: q.event_id,
    at: q.at,
    text: q.text,
    status: answers.length > 0 ? 'answered' : 'waiting',
    answers: answers.map((a) => ({ answer_id: a.event_id, at: a.at, text: a.translated_text ?? '', label: twinFixed('answer_label', lang, state.case_id ?? ''), has_audio: !!a.translated_text && can(a.translated_text), provenance: translationProv(prov.qa.get(a.event_id)), gloss: gl(a.text, mech) })),
    provenance: sttProv(prov.qa.get(q.event_id)),
    // DEC-365: a Telugu question has no English gloss (the gloss service reads Tamil or Hindi only).
    gloss: lang === 'te' ? null : gl(q.text, 'hi'),
  }));

  const sum = summaryView(state, card);
  const b = banners(state);
  return {
    role: 'customer',
    case_ref: caseRef(state.case_id ?? ""),
    revision: state.event_count,
    vehicle_label: state.vehicle_label,
    language: lang,
    ...(mech !== 'ta' ? { mechanic_language: mech } : {}),
    budget_paise: state.budget_paise,
    budget: state.budget_paise === null ? null : { text: budgetSet(lang, state.budget_paise).display, en: budgetSet('en', state.budget_paise).display },
    items: itemViews,
    options,
    selection: latest ? selectionView(latest, state, card, ctx.speech, ctx.hasAudio) : null,
    summary: sum,
    banners: b,
    has_receipt: hasConfirmation(state) && ctx.integrity === 'OK',
    // DEC-322: the ledger hash of the latest confirm tap (the customer's fingerprint and QR); null before any confirm.
    confirm_hash: ctx.integrity === 'OK' ? ([...(ctx.lines ?? [])].reverse().find((l) => l.event.type === 'CUSTOMER_CONFIRM')?.hash ?? null) : null,
    confirmed_notice: sum.total_paise > 0 && b.includes('confirmed') ? { text: confirmedNotice(lang, sum.total_paise).display, en: confirmedNotice('en', sum.total_paise).display } : null,
    questions,
    ...(lang === 'te' && !teluguReviewState().complete ? { telugu_draft: true as const } : {}),
    texts: {
      review_prompt: twinFixed('review_prompt', lang, state.case_id ?? ''),
      review_selection: twinFixed('review_selection', lang, state.case_id ?? ''),
      stale: twinFixed('stale', lang, state.case_id ?? ''),
      machine_label: twinFixed('machine_label', lang, state.case_id ?? ''),
      greeting: twinFixed('greeting', lang, state.case_id ?? ''),
      answer_label: twinFixed('answer_label', lang, state.case_id ?? ''),
      reason_chip: twinFixed('reason_chip', lang, state.case_id ?? ''),
    },
    speech: ctx.speech,
    integrity: ctx.integrity,
    mode: ctx.sample ? 'sample' : 'live',
    scenario_id: ctx.scenarioId ?? null,
  };
}

// ---------------- mechanic ----------------

function labelOf(state: CaseState, card: RateCard, itemId: string): string {
  const it = state.items[itemId];
  return it ? labelFor(card, it.key, 'en') : 'item';
}

const customerName = (state: CaseState) => state.customer_name ?? 'Customer';
/** DEC-387: the customer's name for Hindi lines: the default names in Devanagari, any other name as typed. */
const HINDI_DEFAULT_NAMES: Readonly<Record<string, string>> = { Deepak: 'दीपक', Customer: 'ग्राहक' };
export const customerNameHi = (name: string): string => HINDI_DEFAULT_NAMES[name] ?? name;

function chipsFor(e: EngineEvent): string[] {
  switch (e.type) {
    case 'ITEM_PROPOSED':
      return [e.payload.item.item_origin === 'transcript' ? 'Selvam said' : 'You added', e.payload.item.price_source === 'rate_card' ? 'From rate card' : 'Your price'];
    case 'MECHANIC_TURN':
      return ['Selvam said', e.source === 'stt' ? 'Voice' : 'Typed'];
    case 'ANSWER_SENT':
      return ['Selvam said', 'Machine-translated'];
    case 'QUESTION_ASKED':
      return ['Customer asked', 'Machine-translated'];
    case 'REASON_TRANSLATED':
      return ['Machine-translated'];
    case 'CUSTOMER_CONFIRM':
      return ['Customer confirmed'];
    case 'BUDGET_SET':
    case 'SELECTION_PROPOSED':
    case 'CUSTOMER_DECLINE':
      return e.source === 'tap' ? ['Customer tapped'] : ['Heard (evidence only)'];
    case 'SPOKEN_HINT':
      return ['Heard (evidence only)'];
    default:
      return e.actor === 'system' ? ['System'] : e.actor === 'mechanic' ? ['You'] : ['Customer'];
  }
}

function describe(e: EngineEvent, state: CaseState, card: RateCard): { text: string; detail: string | null } {
  const name = customerName(state);
  const t = (text: string, detail: string | null = null) => ({ text, detail });
  switch (e.type) {
    case 'CASE_OPENED':
      return t(`Case opened${e.payload.vehicle_label ? ` for ${e.payload.vehicle_label}` : ''} (customer language: ${e.payload.customer_language})`);
    case 'ITEM_PROPOSED': {
      const it = e.payload.item;
      return t(
        `Added ${labelFor(card, it.key, 'en')} x${it.qty} at ${formatRupees(it.unit_price_paise)}${it.urgency === 'urgent' ? ', marked urgent' : it.urgency === 'can_wait' ? ', can wait' : ''}`,
        it.source_phrase,
      );
    }
    case 'ITEM_EDITED': {
      const c = e.payload.changes;
      const parts: string[] = [];
      if (c.unit_price_paise !== undefined) parts.push(`price ${formatRupees(c.unit_price_paise)}`);
      if (c.qty !== undefined) parts.push(`qty ${c.qty}`);
      if (c.key !== undefined) parts.push(`item ${labelFor(card, c.key, 'en')}`);
      if (c.urgency !== undefined) parts.push(`urgency ${c.urgency.replace('_', ' ')}`);
      return t(`Changed ${labelOf(state, card, e.payload.item_id)}: ${parts.join(', ') || 'details'} (version ${e.payload.to_version})`);
    }
    case 'ITEM_REMOVED':
      return t(`Removed ${labelOf(state, card, e.payload.item_id)}`);
    case 'ITEMS_SENT':
      return t(`Sent ${e.payload.item_ids.length} item${e.payload.item_ids.length === 1 ? '' : 's'} to ${name}`);
    case 'BUDGET_SET':
      return t(`${name} set a budget of ${formatRupees(e.payload.budget_paise)}`);
    case 'SELECTION_PROPOSED':
      return e.payload.origin === 'customer_tap'
        ? t(`${name} is reviewing ${e.payload.items.map((i) => labelFor(card, i.key, 'en')).join(' + ')}: ${formatRupees(e.payload.total_paise)}`)
        : t(`A spoken suggestion was shown to ${name} (not a decision)`);
    case 'CUSTOMER_CONFIRM':
      return t(`${name} confirmed ${e.payload.items.map((i) => labelFor(card, i.key, 'en')).join(' + ')}: ${formatRupees(e.payload.total_paise)}`);
    case 'CUSTOMER_DECLINE':
      return t(`${name} declined ${e.payload.item_ids.map((id) => labelOf(state, card, id)).join(', ')}`);
    case 'SPOKEN_HINT':
      return t(`${name}'s reply heard (evidence only)`);
    case 'PROVIDER_FAULT':
      return t(`Speech service problem during ${e.payload.stage}; nothing changed`);
    case 'QUESTION_ASKED':
      return t(e.payload.translated_text ?? `${name} asked a question (translation ${e.payload.translation_status ?? 'not available'})`, e.payload.text);
    case 'ANSWER_SENT':
      return t(e.payload.corrected_text, e.payload.translated_text);
    case 'MECHANIC_TURN':
      return t(e.payload.corrected_transcript, e.payload.original_transcript && e.payload.original_transcript !== e.payload.corrected_transcript ? `Heard: ${e.payload.original_transcript}` : null);
    case 'FINDING_DISMISSED':
      return t(`Dismissed a finding: ${e.payload.text}`);
    case 'REASON_TRANSLATED':
      return t(
        `${labelOf(state, card, e.payload.item_id)}: ${e.payload.status === 'ok' ? 'reason translated' : 'reason not translated'}`,
        e.payload.status === 'ok' ? e.payload.translated_text : e.payload.detail,
      );
    case 'RECOVERY_NOTE':
      return t('The record set aside an incomplete final line after a restart');
    case 'LINK_ISSUED':
      return t(e.payload.replaces ? 'New customer link created (the old one no longer works)' : 'Customer link created');
    case 'LINK_REVOKED':
      return t('Customer link revoked');
  }
}

function customerSees(state: CaseState, card: RateCard, integrity: 'OK' | 'BROKEN'): Twin {
  const lang = state.customer_language;
  if (integrity === 'BROKEN') return { text: '', en: 'This case cannot be changed; its record failed verification.' };
  const latest = latestSelection(state);
  const reauth = items(state).some((i) => i.state === 'REAUTH_REQUIRED');
  if (latest?.status === 'ACTIVE') return { text: readback(lang, latest, card).display, en: readback('en', latest, card).display };
  if (latest && (latest.status === 'STALE' || reauth)) return twinFixed('stale', lang, state.case_id ?? '');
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

/** DEC-300: turns the server records for a spoken command (turn_id vc-<commandId>); evidence only, never dictation. */
export const isCommandTurn = (turnId: string): boolean => turnId.startsWith('vc-');

/** Findings from every mechanic turn (recomputed from the corrected transcript; deterministic). */
export function findingsFor(state: CaseState, card: RateCard, lines: readonly LedgerLine[] = [], mech: MechLang = 'ta'): FindingView[] {
  // B8: a finding stays accepted once an item was proposed from it. An edited item's new version does not carry
  // finding_id (the engine's edit fold keeps the item, not the link), so the ledger's ITEM_PROPOSED entries are the
  // record of which findings were accepted; without them an edited item's finding showed as pending again.
  const accepted = new Set(items(state).map((i) => i.finding_id).filter((x): x is string => typeof x === 'string'));
  // DEC-386: a turn is read in the language its MECHANIC_TURN recorded (the ledger is the truth); without the ledger
  // lines, in the case's mechanic language. DEC-397: the engine records only 'ta' | 'hi' (an English turn carries the
  // default 'ta'), so every turn of an English case is read as English.
  const turnLang = new Map<string, MechLang>();
  for (const l of lines) {
    const e = l.event as { type?: string; payload?: { item?: { finding_id?: unknown }; turn_id?: unknown; language?: unknown } };
    if (e.type === 'ITEM_PROPOSED' && typeof e.payload?.item?.finding_id === 'string') accepted.add(e.payload.item.finding_id);
    if (e.type === 'MECHANIC_TURN' && typeof e.payload?.turn_id === 'string' && isMechLang(e.payload.language)) turnLang.set(e.payload.turn_id, e.payload.language);
  }
  const out: FindingView[] = [];
  for (const turnId of state.turn_order) {
    // DEC-300: a spoken command recorded as its own turn (urgency evidence) is not dictation: it yields no findings.
    if (isCommandTurn(turnId)) continue;
    const turn = state.turns[turnId]!;
    const ex = extractFindingsIn(turn.corrected_transcript, card, mech === 'en' ? 'en' : (turnLang.get(turnId) ?? mech));
    const status = (id: string): FindingView['status'] => (accepted.has(id) ? 'accepted' : state.dismissed_findings[id] ? 'dismissed' : 'pending');
    for (const f of ex.findings) {
      const id = `${turnId}:f${f.index}`;
      out.push({ finding_id: id, turn_id: turnId, kind: 'match', key: f.key, label_en: labelFor(card, f.key, 'en'), label_ta: labelFor(card, f.key, 'ta'), ...(mech === 'hi' ? { label_hi: labelFor(card, f.key, 'hi') } : {}), text: f.source_phrase, start: f.start, end: f.end, urgency: f.urgency, urgency_phrase: f.urgency_phrase, status: status(id) });
    }
    for (const u of ex.unmatched) {
      const id = `${turnId}:u${u.index}`;
      out.push({ finding_id: id, turn_id: turnId, kind: 'unmatched', key: null, label_en: null, label_ta: null, ...(mech === 'hi' ? { label_hi: null } : {}), text: u.text, start: u.start, end: u.end, urgency: 'unspecified', urgency_phrase: null, status: status(id) });
    }
  }
  return out;
}

export interface MechanicContext extends ViewContext {
  readonly caseId: string;
  readonly lines: readonly LedgerLine[];
  readonly integrityReason: string | null;
  /** B5: the Tamil check of a sent reason, if one was made (in memory; absent after a restart until re-run). */
  readonly reasonCheck?: (itemId: string, hindi: string) => ReasonCheck | null;
  /** B6: a recorded English gloss of exactly this text (Sample mode; debug view only). */
  readonly gloss?: ((text: string, source: 'ta' | 'hi') => string | null) | undefined;
  /** B8: shown in the workspace's Customer & session module (configuration facts, not secrets). */
  readonly retentionDays?: number;
  readonly linkTtlHours?: number;
}

function reasonCheckView(c: ReasonCheck | null | undefined, nameEn: 'Tamil' | 'Hindi' | 'English' = 'Tamil'): ReasonCheckView | null {
  if (!c) return null;
  if (c.status === 'ok') return { status: 'ok', back: c.back, ok: c.check.ok, issues: c.check.issues.map((i) => ({ kind: i.kind, detail: i.detail })), ...(c.check.notices ? { notices: c.check.notices.map((n) => ({ kind: n.kind, detail: n.detail })) } : {}) };
  if (c.status === 'skipped_cost') return { status: 'skipped_cost', back: null, ok: null, issues: [], message: `${nameEn} check unavailable.` };
  return { status: 'failed', back: null, ok: null, issues: [], message: c.message };
}

export function mechanicView(state: CaseState, ctx: MechanicContext): MechanicView {
  const card = ctx.rateCard;
  const lang = state.customer_language;
  const latest = latestSelection(state);
  const reauth = items(state).some((i) => i.state === 'REAUTH_REQUIRED');
  const sum = summaryView(state, card);
  const mech: MechLang = ctx.mechLang ?? 'ta';
  const findings = findingsFor(state, card, ctx.lines, mech);
  const prov = provenanceIndex(ctx.lines);
  const gloss = (text: string | null | undefined, source: MechLang) => (text && source !== 'en' && ctx.gloss ? ctx.gloss(text, source) : null);
  const gv = (text: string | null | undefined, source: MechLang) => (source !== 'en' && ctx.glossFor ? ctx.glossFor(text, source) : null);
  const feed: FeedEntry[] = ctx.lines.map((l) => {
    const chips = chipsFor(l.event);
    const d = describe(l.event, state, card);
    return { seq: l.seq, at: l.event.at, type: l.event.type, actor: l.event.actor, source: l.event.source, chip: chips[0] ?? '', chips, text: d.text, detail: d.detail };
  });
  const questions: MechanicQuestionView[] = qa(state).map(({ q, answers }) => ({
    question_id: q.event_id,
    at: q.at,
    original: q.text,
    original_language: q.language,
    translated: q.translated_text,
    translation_status: q.translation_status,
    answers: answers.map((a) => ({ answer_id: a.event_id, at: a.at, text: a.text, translated: a.translated_text ?? '', provenance: translationProv(prov.qa.get(a.event_id)), gloss_en: gloss(a.text, mech), gloss: gv(a.text, mech) })),
    provenance: (prov.qa.get(q.event_id) ?? []).map(provenanceView),
    // DEC-386: in a Hindi-speaking mechanic's case the customer writes English or Telugu: no Hindi-source gloss.
    // DEC-397: an English-speaking mechanic reads the question's English translation itself: no gloss either.
    gloss_en: mech !== 'ta' ? null : gloss(q.text, 'hi'),
    gloss: mech !== 'ta' ? null : gv(q.text, 'hi'),
  }));
  const name = customerName(state);
  const nameTa = state.customer_name_ta ?? name;
  return {
    role: 'mechanic',
    revision: state.event_count,
    case_id: ctx.caseId,
    vehicle_label: state.vehicle_label,
    customer_language: lang,
    ...(mech !== 'ta' ? { mechanic_language: mech } : {}),
    customer_name: name,
    customer_name_ta: state.customer_name_ta ?? null,
    ...(mech === 'hi' ? { customer_name_hi: customerNameHi(name) } : {}),
    retention_days: ctx.retentionDays ?? null,
    link_ttl_hours: ctx.linkTtlHours ?? null,
    opened_at: state.opened_at,
    integrity: ctx.integrity,
    integrity_reason: ctx.integrityReason,
    turns: state.turn_order.filter((id) => !isCommandTurn(id)).map((id) => {
      const t = state.turns[id]!;
      return { turn_id: id, at: t.at, input: t.input, original_transcript: t.original_transcript, corrected_transcript: t.corrected_transcript, provenance: (prov.turn.get(id) ?? []).map(provenanceView) };
    }),
    findings,
    unresolved: findings.filter((f) => f.status === 'pending').length,
    questions,
    items: items(state)
      .filter((i) => i.state !== 'REMOVED')
      .map((i) => {
        const r = state.reasons[i.item_id];
        return {
          item_id: i.item_id,
          version: i.version,
          key: i.key,
          label_en: labelFor(card, i.key, 'en'),
          label_ta: labelFor(card, i.key, 'ta'),
          ...(mech === 'hi' ? { label_hi: labelFor(card, i.key, 'hi') } : {}),
          label_customer: labelIn(card, i.key, lang),
          qty: i.qty,
          unit_price_paise: i.unit_price_paise,
          price_paise: lineTotal(i.qty, i.unit_price_paise),
          price_display: formatRupees(lineTotal(i.qty, i.unit_price_paise)),
          price_source: i.price_source,
          card_unit_price_paise: rateItem(card, i.key)?.unit_price_paise ?? null,
          urgency: i.urgency,
          urgency_source: i.urgency_source,
          urgency_phrase: i.urgency_source_phrase,
          state: i.state,
          source_phrase: i.source_phrase,
          turn_id: i.turn_id ?? null,
          reason: (() => {
            const status = r ? r.status : i.source_phrase ? 'not_sent' : 'none';
            const parsed = r ? parseDetail(r.status, r.detail) : null;
            return {
              source: i.source_phrase,
              translated: r?.translated_text ?? null,
              status,
              detail: r?.detail ?? null,
              category: parsed?.category ?? null,
              http_status: parsed?.http ?? null,
              message: parsed && r && r.status !== 'ok' ? translationMessage(parsed.category, parsed.info) : null,
              check: r?.status === 'ok' && r.translated_text ? reasonCheckView(ctx.reasonCheck?.(i.item_id, r.translated_text), profileOf(mech).nameEn) : null,
              provenance: r?.status === 'ok' ? translationProv(prov.reason.get(i.item_id)) : null,
              gloss_en: gloss(prov.reasonSent.get(i.item_id), mech),
              gloss: gv(prov.reasonSent.get(i.item_id), mech),
            };
          })(),
        };
      }),
    budget_paise: state.budget_paise,
    selection: latest ? selectionView(latest, state, card, ctx.speech, ctx.hasAudio) : null,
    summary: sum,
    feed,
    link: state.customer_link ? { status: state.customer_link.status, at: state.customer_link.at } : { status: 'none', at: null },
    customer_sees: customerSees(state, card, ctx.integrity),
    has_receipt: hasConfirmation(state) && ctx.integrity === 'OK',
    confirmed:
      latest?.status === 'CONFIRMED' && !reauth && sum.total_paise > 0
        ? { total_paise: sum.total_paise, en: confirmedByCustomer('en', name, sum.total_paise), ta: confirmedByCustomer('ta', nameTa, sum.total_paise), ...(mech === 'hi' ? { hi: confirmedByCustomer('hi', customerNameHi(name), sum.total_paise) } : {}), customer: confirmedNotice(lang, sum.total_paise).display }
        : null,
    speech: ctx.speech,
    mode: ctx.sample ? 'sample' : 'live',
    scenario_id: scenarioIdOf(ctx.caseId),
  };
}
