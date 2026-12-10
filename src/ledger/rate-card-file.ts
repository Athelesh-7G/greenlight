// Reads and validates rate cards and domain packs (the engine itself never touches the filesystem).
// DEC-230: one card per domain. The garage card stays at config/rate-card.json; the RO card and both packs live
// under config/domains/<domain>/. A case's domain comes from its ID prefix ("ro-" = RO; anything else = garage).
// A card that fails to load makes ITS cases fail visibly; it never falls back to another domain's card.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { parseRateCard, type RateCard } from '../engine/rate-card.ts';
import { domainOfCase, parseDomainPack, withPack, type Domain, type DomainCard } from '../understand/domain-pack.ts';

export function loadRateCardFile(file = 'config/rate-card.json'): RateCard {
  return parseRateCard(JSON.parse(readFileSync(file, 'utf8')) as unknown);
}

/** Where each domain's card and pack live, relative to a config directory. */
export const DOMAIN_FILES: Readonly<Record<Domain, { readonly card: string; readonly pack: string }>> = {
  garage: { card: 'rate-card.json', pack: 'domains/garage/pack.json' },
  ro: { card: 'domains/ro/rate-card.json', pack: 'domains/ro/pack.json' },
};

export class DomainCardUnavailable extends Error {
  readonly domain: Domain;
  constructor(domain: Domain, cause: string) {
    super(`The ${domain === 'ro' ? 'RO service' : 'garage'} rate card could not be loaded: ${cause}`);
    this.name = 'DomainCardUnavailable';
    this.domain = domain;
  }
}

/** A domain's card with its pack attached; throws DomainCardUnavailable (never another domain's card). */
export function loadDomainCard(domain: Domain, configDir = 'config'): DomainCard {
  const f = DOMAIN_FILES[domain];
  try {
    const card = loadRateCardFile(path.join(configDir, f.card));
    const pack = parseDomainPack(JSON.parse(readFileSync(path.join(configDir, f.pack), 'utf8')) as unknown);
    if (pack.id !== domain) throw new Error(`pack id is ${pack.id}`);
    return withPack(card, pack);
  } catch (e) {
    if (e instanceof DomainCardUnavailable) throw e;
    throw new DomainCardUnavailable(domain, e instanceof Error ? e.message : String(e));
  }
}

/** Per-case card lookup. Each domain is loaded once, on first use; a failure is remembered and re-thrown for that
 * domain's cases only (so a broken RO card never touches a garage case). */
export function cardSelector(load: (domain: Domain) => DomainCard): (caseId: string) => DomainCard {
  const cache = new Map<Domain, { card: DomainCard } | { error: DomainCardUnavailable }>();
  return (caseId) => {
    const domain = domainOfCase(caseId);
    let entry = cache.get(domain);
    if (!entry) {
      try {
        entry = { card: load(domain) };
      } catch (e) {
        entry = { error: e instanceof DomainCardUnavailable ? e : new DomainCardUnavailable(domain, e instanceof Error ? e.message : String(e)) };
      }
      cache.set(domain, entry);
    }
    if ('error' in entry) throw entry.error;
    return entry.card;
  };
}
