// taps-and-stats Task B: the mechanic's next useful action, derived from the mechanic view and what the workspace
// shows. Pure: no DOM, no clock. The bar composes EXISTING reviewed strings (garage string keys) and command phrases
// that the closed grammar (src/understand/commands.ts) already understands. Send, Send answer, Create link and
// Send anyway are tap-only: never a phrase.
import type { MechanicView } from '../../../server/view-types.ts';

export type GarageLabelKey = 'useTranscript' | 'checkTranslation' | 'accept' | 'sendN' | 'sendAnswer' | 'createLink' | 'answerInTamil' | 'openReceipt' | 'stageRecord';

export interface GaragePageFacts {
  /** A transcript draft is open for review in the findings or the answer composer. */
  readonly transcript: 'findings' | 'answer' | null;
  /** An answer preview with its meaning check is open. */
  readonly answerPreview: 'pass' | 'warn' | null;
  /** The "Answer it" shortcut to the Conversation tab is on screen (narrow layout, another tab open). */
  readonly goQuestionsVisible: boolean;
}

export interface GarageNext {
  /** data-action, else data-guide-target, of the control the bar points at. */
  readonly target: string;
  readonly label: GarageLabelKey;
  readonly vars?: Readonly<Record<string, number>>;
  /** Command phrases (shown only when voice commands are on). Empty for a tap-only control. */
  readonly say: readonly string[];
}

export function garageNextStep(view: MechanicView, f: GaragePageFacts): GarageNext | null {
  if (view.integrity !== 'OK') return null;
  if (f.transcript === 'findings') return { target: 'use-transcript', label: 'useTranscript', say: ['use transcript'] };
  // A meaning-check warning is the mechanic's own decision (reword, translate again, or send anyway): no nudge.
  if (f.answerPreview === 'warn') return null;
  if (f.answerPreview === 'pass') return { target: 'send-answer', label: 'sendAnswer', say: [] };
  if (f.transcript === 'answer') return { target: 'check-translation', label: 'checkTranslation', say: ['check translation'] };
  const pending = view.findings.filter((x) => x.status === 'pending').length;
  if (pending > 0) return { target: 'accept-finding', label: 'accept', say: ['accept all'] };
  const drafts = view.items.filter((i) => i.state === 'PROPOSED').length;
  if (drafts > 0 && view.unresolved === 0) return { target: 'send', label: 'sendN', vars: { n: drafts }, say: [] };
  const live = view.items.filter((i) => i.state !== 'REMOVED');
  if (live.length === 0 && view.turns.length === 0) return { target: 'record-findings', label: 'stageRecord', say: [] };
  const sent = live.some((i) => i.state !== 'PROPOSED');
  if (view.mode !== 'sample' && sent && view.link.status !== 'active' && !view.has_receipt) return { target: 'create-link', label: 'createLink', say: [] };
  if (view.questions.some((q) => q.answers.length === 0)) {
    return f.goQuestionsVisible ? { target: 'go-questions', label: 'answerInTamil', say: ['go to questions'] } : { target: 'question-open', label: 'answerInTamil', say: [] };
  }
  if (view.has_receipt && !view.items.some((i) => i.state === 'REAUTH_REQUIRED')) return { target: 'garage-receipt', label: 'openReceipt', say: ['open receipt'] };
  return null;
}
