// B7 English glosses: a supporting aid under Hindi/Tamil free text (reasons, questions, answers). Never an authority
// for decisions, prices, urgency or consent; never written to the ledger; never blocks anything.
//   - Cache key: sha256 of the exact source text + language pair (ta->en, hi->en) + the case's domain (garage | ro):
//     the check_ok screening uses the domain's card, so the same text in two domains is two entries. A display-preference change on the
//     client never reaches the server, so it can never cause a call.
//   - Live: Mayura through the SAME SpeechService.translate path (guards, retries, failure categories, spend guard).
//     Sample: the same call hits the recorded library (RecordedProvider); a miss is NEEDS_KEY, shown as unavailable.
//   - Non-blocking: views read the cache synchronously; a missing gloss is fetched in the background once (in-flight
//     de-duplicated) and the case's live views are republished when it lands. A failure stays failed until a retry.
import { createHash } from 'node:crypto';
import type { Provenance } from '../src/engine/provenance.ts';
import type { RateCard } from '../src/engine/rate-card.ts';
import { translationMessage, type TranslationCategory } from '../src/render/translation-status.ts';
import { checkEnglishGloss } from '../src/understand/answer-meaning.ts';
import { domainOfCase, type Domain } from '../src/understand/domain-pack.ts';
import type { SpeechService } from './speech.ts';

export type GlossSource = 'ta' | 'hi';
export interface GlossEntry {
  readonly status: 'ok' | 'pending' | 'failed';
  readonly text: string | null;
  readonly provenance: Provenance | null;
  readonly category: TranslationCategory | null;
  readonly message: string | null;
  /** Meaning screening of a Tamil->English gloss (null for Hindi sources or failures). */
  readonly check_ok: boolean | null;
}

export const glossHash = (text: string, source: GlossSource, domain: Domain): string => createHash('sha256').update(`gloss:${domain}:${source}->en\n${text.normalize('NFC').replace(/\s+/gu, ' ').trim()}`, 'utf8').digest('hex').slice(0, 32);

const UNAVAILABLE = 'English gloss unavailable.';

export class GlossService {
  private readonly cache = new Map<string, GlossEntry>();
  private readonly cases = new Map<string, Set<string>>();
  private readonly inflight = new Map<string, Promise<void>>();
  private readonly sources = new Map<string, { text: string; source: GlossSource }>();
  private readonly speechFor: (caseId: string) => SpeechService;
  private readonly publish: (caseId: string) => void;
  /** DEC-230: the case's own domain card ("ro-" = RO) for the English gloss check. */
  private readonly cardFor: (caseId: string) => RateCard;
  /** Number of translate calls started (tests prove a preference change never adds one). */
  calls = 0;

  constructor(opts: { speechFor: (caseId: string) => SpeechService; publish: (caseId: string) => void; cardFor: (caseId: string) => RateCard }) {
    this.speechFor = opts.speechFor;
    this.publish = opts.publish;
    this.cardFor = opts.cardFor;
  }

  /** Synchronous cache read for a view. Missing entries are scheduled (background) and reported as pending. */
  peek(caseId: string, text: string | null | undefined, source: GlossSource): (GlossEntry & { hash: string }) | null {
    if (!text || !text.trim()) return null;
    const hash = glossHash(text, source, domainOfCase(caseId));
    const hit = this.cache.get(hash);
    if (hit) return { ...hit, hash };
    this.ensure(caseId, text, source);
    return { status: 'pending', text: null, provenance: null, category: null, message: null, check_ok: null, hash };
  }

  /** Starts the gloss in the background if it is not cached or running. Never throws. */
  ensure(caseId: string, text: string, source: GlossSource): Promise<void> {
    const hash = glossHash(text, source, domainOfCase(caseId));
    const set = this.cases.get(caseId) ?? new Set<string>();
    set.add(hash);
    this.cases.set(caseId, set);
    this.sources.set(hash, { text, source });
    if (this.cache.has(hash)) return Promise.resolve();
    const running = this.inflight.get(hash);
    if (running) return running;
    this.calls += 1;
    const p = this.speechFor(caseId)
      .translate(caseId, text, source, 'en')
      .then((out) => {
        const entry: GlossEntry =
          out.status === 'ok' && out.text
            ? { status: 'ok', text: out.text, provenance: out.provenance, category: null, message: null, check_ok: source === 'ta' ? checkEnglishGloss({ source: out.sent_text, english: out.text, card: this.cardFor(caseId) }).ok : null }
            : { status: 'failed', text: null, provenance: null, category: out.category, message: out.category === 'needs_key' ? `${UNAVAILABLE} ${translationMessage('needs_key')}` : UNAVAILABLE, check_ok: null };
        this.cache.set(hash, entry);
        if (this.cache.size > 3000) this.cache.delete(this.cache.keys().next().value!);
      })
      .catch(() => {
        this.cache.set(hash, { status: 'failed', text: null, provenance: null, category: 'no_response', message: UNAVAILABLE, check_ok: null });
      })
      .finally(() => {
        this.inflight.delete(hash);
        this.publish(caseId);
      });
    this.inflight.set(hash, p);
    return p;
  }

  /** "Retry": forget a failed gloss of this case and fetch it again. Returns false for an unknown hash. */
  retry(caseId: string, hash: string): boolean {
    if (!this.cases.get(caseId)?.has(hash)) return false;
    const src = this.sources.get(hash);
    if (!src) return false;
    if (this.cache.get(hash)?.status === 'failed') this.cache.delete(hash);
    void this.ensure(caseId, src.text, src.source);
    return true;
  }

  dropCase(caseId: string): void {
    for (const h of this.cases.get(caseId) ?? []) {
      this.cache.delete(h);
      this.sources.delete(h);
    }
    this.cases.delete(caseId);
  }
}
