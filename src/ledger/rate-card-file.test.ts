// DEC-230: per-case rate cards. "ro-" case IDs get the RO card, every other ID the garage card; a card that cannot
// be loaded fails its own cases visibly and never falls back to the other domain's card.
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { CaseStore } from './case-store.ts';
import { cardSelector, DomainCardUnavailable, loadDomainCard } from './rate-card-file.ts';

const dirs: string[] = [];
const tmp = () => {
  const d = mkdtempSync(path.join(os.tmpdir(), 'gl-cards-'));
  dirs.push(d);
  return d;
};
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe('DEC-230 depsFor: the card follows the case-ID prefix', () => {
  it('selects the RO card for "ro-" IDs and the garage card otherwise (plain, sample "s-")', () => {
    const cardFor = cardSelector((d) => loadDomainCard(d));
    expect(cardFor('ro-0123456789abcde').pack?.id).toBe('ro');
    expect(cardFor('ro-0123456789abcde').items.every((i) => i.key.startsWith('ro_'))).toBe(true);
    for (const id of ['c0123456789abcde', 's-s1-0123456789ab', 'rox', 'ro']) {
      expect(cardFor(id).pack?.id).toBe('garage');
      expect(cardFor(id).items.some((i) => i.key === 'brake_pad_set')).toBe(true);
    }
  });

  it('a missing RO card throws for "ro-" cases only; it never falls back to the garage card', () => {
    const cfg = tmp();
    cpSync('config/rate-card.json', path.join(cfg, 'rate-card.json'));
    cpSync('config/domains/garage', path.join(cfg, 'domains/garage'), { recursive: true });
    const cardFor = cardSelector((d) => loadDomainCard(d, cfg));
    expect(() => cardFor('ro-abc')).toThrow(DomainCardUnavailable);
    expect(() => cardFor('ro-abc')).toThrow(/RO service rate card could not be loaded/);
    expect(cardFor('cabc').pack?.id).toBe('garage');
  });

  it('CaseStore with depsFor: an ro- case with no card is refused (RATE_CARD_UNAVAILABLE) and nothing is written', async () => {
    const cfg = tmp();
    cpSync('config/rate-card.json', path.join(cfg, 'rate-card.json'));
    cpSync('config/domains/garage', path.join(cfg, 'domains/garage'), { recursive: true });
    const cardFor = cardSelector((d) => loadDomainCard(d, cfg));
    const dir = tmp();
    let n = 0;
    const store = new CaseStore({ dir, depsFor: (id) => ({ rateCard: cardFor(id), now: () => '2026-12-10T00:00:00.000Z', newId: () => `id${++n}` }) });
    await store.boot();
    const open = (id: string) => store.execute(id, { command_id: `open-${id}`, type: 'open_case', actor: 'mechanic', source: 'tap', case_id: id, vehicle_label: 'x', customer_language: 'hi' });
    const ro = await open('ro-1');
    expect(ro).toMatchObject({ ok: false, code: 'RATE_CARD_UNAVAILABLE' });
    expect(store.get('ro-1')).toBeNull();
    expect((await open('c1')).ok).toBe(true);
    const add = await store.execute('c1', { command_id: 'a1', type: 'propose_item', actor: 'mechanic', source: 'tap', key: 'brake_pad_set', qty: 1, urgency: 'unspecified', item_origin: 'mechanic_manual' });
    expect(add.ok).toBe(true);
  });

  it('CaseStore with depsFor: an ro- case accepts RO keys and refuses garage keys (UNKNOWN_KEY)', async () => {
    const cardFor = cardSelector((d) => loadDomainCard(d));
    const dir = tmp();
    let n = 0;
    const store = new CaseStore({ dir, depsFor: (id) => ({ rateCard: cardFor(id), now: () => '2026-12-10T00:00:00.000Z', newId: () => `id${++n}` }) });
    await store.boot();
    expect((await store.execute('ro-1', { command_id: 'o', type: 'open_case', actor: 'mechanic', source: 'tap', case_id: 'ro-1', vehicle_label: 'x', customer_language: 'hi' })).ok).toBe(true);
    const add = (key: string, c: string) => store.execute('ro-1', { command_id: c, type: 'propose_item', actor: 'mechanic', source: 'tap', key, qty: 1, urgency: 'unspecified', item_origin: 'mechanic_manual' });
    expect((await add('ro_membrane', 'a')).ok).toBe(true);
    expect(await add('brake_pad_set', 'b')).toMatchObject({ ok: false, code: 'UNKNOWN_KEY' });
  });
});
