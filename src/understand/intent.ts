// Customer speech -> what the screen proposes (FR-C6, FR-C8). Rules only (DEC-59). Nothing here can change state:
// the UI shows the result and the customer must tap (GL-2, DEC-20). Confirm-like words are reported as such so the
// UI can say "to confirm, tap the green button".
import { normalizeForMatch } from '../engine/phrase.ts';
import type { RateCard } from '../engine/rate-card.ts';
import { keysIn } from './findings.ts';
import { findNumbers } from './numbers.ts';

export type Intent =
  | { readonly kind: 'budget'; readonly amount_paise: number }
  | { readonly kind: 'selection'; readonly keys: readonly string[]; readonly deferred_keys: readonly string[] }
  | { readonly kind: 'question' }
  | { readonly kind: 'confirm_like' }
  | { readonly kind: 'unclear'; readonly reason: 'empty' | 'too_short' | 'amount_out_of_range' };

const QUESTION = ['क्या', 'क्यों', 'कितना', 'कितने', 'कितनी', 'कैसे', 'कब', 'कौन', 'कहाँ', 'kya', 'kyun', 'kitna', 'why', 'what', 'how', 'when', 'which', 'is it', 'can i', 'should i'];
const BUDGET = ['बजट', 'budget', 'मेरे पास', 'mere paas', 'रुपये', 'रुपए', 'रुपया', 'rupees', 'rs', '₹', 'तक'];
const LATER = ['बाद में', 'अगली बार', 'baad mein', 'later', 'next time', 'अभी नहीं'];
const CONFIRM_LIKE = ['हाँ', 'हां', 'हा', 'ठीक है', 'ठीक', 'कर दो', 'करो', 'पक्का', 'confirm', 'ok', 'okay', 'yes', 'haan', 'theek hai', 'done', 'नहीं', 'नही', 'no'];

const MAX_BUDGET_RUPEES = 99_999;

function hiAliases(card: RateCard): Array<{ key: string; alias: string }> {
  const list: Array<{ key: string; alias: string }> = [];
  for (const it of card.items) for (const a of [...(it.aliases_hi ?? []), it.labels.hi, it.labels.en.replace(/\s*\(.*\)$/, '')]) list.push({ key: it.key, alias: normalizeForMatch(a) });
  return list.sort((a, b) => b.alias.length - a.alias.length);
}

const includesAny = (norm: string, list: readonly string[]) => list.some((w) => norm.includes(normalizeForMatch(w)));

export function parseCustomerIntent(text: string, card: RateCard): Intent {
  const norm = normalizeForMatch(text);
  if (!norm) return { kind: 'unclear', reason: 'empty' };
  const words = norm.split(' ').filter(Boolean);
  if (text.includes('?') || words.some((w) => QUESTION.includes(w)) || includesAny(norm, ['is it', 'can i', 'should i'])) return { kind: 'question' };

  const numbers = findNumbers(text);
  if (numbers.length > 0 && includesAny(norm, BUDGET)) {
    const rupees = numbers[0]!.value;
    if (!Number.isInteger(rupees) || rupees < 1 || rupees > MAX_BUDGET_RUPEES) return { kind: 'unclear', reason: 'amount_out_of_range' };
    return { kind: 'budget', amount_paise: rupees * 100 };
  }

  const aliases = hiAliases(card);
  const keys: string[] = [];
  const deferred: string[] = [];
  for (const clause of text.split(/[,;।.\n]+/u)) {
    const c = normalizeForMatch(clause);
    const found = keysIn(c, aliases);
    const later = includesAny(c, LATER);
    for (const k of found) {
      if (later) {
        if (!deferred.includes(k)) deferred.push(k);
      } else if (!keys.includes(k)) keys.push(k);
    }
  }
  if (keys.length + deferred.length > 0) return { kind: 'selection', keys: keys.filter((k) => !deferred.includes(k)), deferred_keys: deferred };

  if (words.length <= 4 && CONFIRM_LIKE.some((w) => norm === normalizeForMatch(w) || norm.startsWith(`${normalizeForMatch(w)} `))) return { kind: 'confirm_like' };
  if (words.length >= 3) return { kind: 'question' };
  return { kind: 'unclear', reason: 'too_short' };
}
