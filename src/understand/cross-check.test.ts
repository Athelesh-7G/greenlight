// Anchor cross-check (GL_SECOND_TRANSLATOR=1): numbers, item names and urgency compared between two Hindi outputs.
import { describe, expect, it } from 'vitest';
import { loadDomainCard } from '../ledger/rate-card-file.ts';
import { compareAnchors, CROSS_CHECK_KIND, crossCheckNotice, normaliseTamilDigits } from './cross-check.ts';

const garage = loadDomainCard('garage', 'config');
const ro = loadDomainCard('ro', 'config');

describe('anchor cross-check: compareAnchors', () => {
  it('matching anchors: different wording, same numbers, items and urgency -> no difference', () => {
    expect(compareAnchors('ब्रेक पैड अभी बदलने होंगे, 450 रुपये लगेंगे।', 'ब्रेक पैड तुरंत बदलें। खर्च चार सौ पचास रुपये।', garage)).toEqual([]);
    expect(crossCheckNotice([])).toBeNull();
  });

  it('digits: Tamil, Devanagari and Western digits are the same number', () => {
    expect(normaliseTamilDigits('௪௫௦')).toBe('450');
    expect(compareAnchors('हॉर्न के ४५० रुपये', 'हॉर्न के 450 रुपये', garage)).toEqual([]);
    expect(compareAnchors('हॉर्न के ௪௫௦ रुपये', 'हॉर्न के 450 रुपये', garage)).toEqual([]);
  });

  it('number mismatch: 450 vs 540 is named', () => {
    const d = compareAnchors('हॉर्न के 450 रुपये लगेंगे', 'हॉर्न के 540 रुपये लगेंगे', garage);
    expect(d).toEqual([{ kind: 'number', label: 'amount or number (450 vs 540)' }]);
    const n = crossCheckNotice(d)!;
    expect(n.kind).toBe(CROSS_CHECK_KIND);
    expect(n.detail).toBe('A second translation differs on: amount or number (450 vs 540)');
  });

  it('item mismatch: an item in one output only is named (the domain card decides the names)', () => {
    const d = compareAnchors('ब्रेक पैड बदलने होंगे', 'चेन बदलनी होगी', garage);
    expect(d.map((x) => x.kind)).toEqual(['item', 'item']);
    expect(d.map((x) => x.label).sort()).toEqual(['item Brake pad set', 'item Chain set'].sort());
    // the same two texts against the RO card name no rate-card items
    expect(compareAnchors('ब्रेक पैड बदलने होंगे', 'चेन बदलनी होगी', ro)).toEqual([]);
  });

  it('urgency mismatch: "now" in one output, "later" in the other', () => {
    const d = compareAnchors('हॉर्न अभी बदलना होगा', 'हॉर्न बाद में बदल सकते हैं', garage);
    expect(d).toEqual([{ kind: 'urgency', label: 'urgency (now vs later)' }]);
  });

  it('several anchors at once are listed in one notice', () => {
    const n = crossCheckNotice(compareAnchors('ब्रेक पैड अभी बदलें, 450 रुपये', 'हॉर्न बाद में, 540 रुपये', garage))!;
    expect(n.anchors.length).toBe(4);
    expect(n.detail.startsWith('A second translation differs on: ')).toBe(true);
  });
});
