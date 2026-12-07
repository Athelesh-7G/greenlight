// @vitest-environment jsdom
// Finale Phase 1 (fix 6): unsent text drafts in sessionStorage: versioned, validated, bounded, isolated, cleared.
import { afterEach, describe, expect, it } from 'vitest';
import { clearDraft, clearDrafts, DRAFT_MAX_AGE_MS, DRAFT_MAX_TEXT, loadDraft, saveDraft } from './drafts.ts';

afterEach(() => sessionStorage.clear());

describe('drafts', () => {
  it('round-trips text and ids; scoped by role, case and slot', () => {
    saveDraft('garage', 'case-a', 'findings', { text: 'chain loose', original: 'chain loose', draft_id: 'd1', send_cmd: 'c-1' });
    expect(loadDraft('garage', 'case-a', 'findings')).toMatchObject({ v: 1, text: 'chain loose', draft_id: 'd1', send_cmd: 'c-1' });
    expect(loadDraft('garage', 'case-b', 'findings')).toBeNull(); // another case
    expect(loadDraft('customer', 'case-a', 'findings')).toBeNull(); // another role
    expect(loadDraft('garage', 'case-a', 'answer:q1')).toBeNull(); // another slot
  });

  it('ignores and removes invalid, foreign-version, stale or future records', () => {
    const k = 'gl.draft.v1|garage|case-a|findings';
    for (const bad of ['{not json', JSON.stringify({ v: 2, at: Date.now(), text: 'x' }), JSON.stringify({ v: 1, at: Date.now(), text: 'x', cookie: 'gl_garage=abc' }), JSON.stringify({ v: 1, at: Date.now() - DRAFT_MAX_AGE_MS - 1, text: 'old' }), JSON.stringify({ v: 1, at: Date.now() + 3_600_000, text: 'future' }), JSON.stringify({ v: 1, at: Date.now(), text: 'x', send_cmd: 'has spaces' })]) {
      sessionStorage.setItem(k, bad);
      expect(loadDraft('garage', 'case-a', 'findings')).toBeNull();
      expect(sessionStorage.getItem(k)).toBeNull();
    }
  });

  it('never stores over-long text or unknown fields (audio, keys, sessions)', () => {
    saveDraft('garage', 'case-a', 'findings', { text: 'x'.repeat(DRAFT_MAX_TEXT + 1) });
    expect(sessionStorage.length).toBe(0);
    saveDraft('garage', 'case-a', 'findings', { text: 'ok', ...({ audio: 'AAAA', passcode: 'p' } as object) });
    expect(sessionStorage.length).toBe(0);
  });

  it('clears one slot, every draft of a role except the current case (case change), or all of a role (logout)', () => {
    saveDraft('garage', 'case-a', 'findings', { text: 'a' });
    saveDraft('garage', 'case-b', 'findings', { text: 'b' });
    saveDraft('customer', 'ref-1', 'speak:ask', { text: 'c' });
    sessionStorage.setItem('gl.draft.v0|garage|case-a|findings', '{}'); // an older format
    clearDrafts('garage', 'case-a');
    expect(loadDraft('garage', 'case-a', 'findings')?.text).toBe('a');
    expect(loadDraft('garage', 'case-b', 'findings')).toBeNull();
    expect(sessionStorage.getItem('gl.draft.v0|garage|case-a|findings')).toBeNull();
    expect(loadDraft('customer', 'ref-1', 'speak:ask')?.text).toBe('c');
    clearDraft('garage', 'case-a', 'findings');
    expect(loadDraft('garage', 'case-a', 'findings')).toBeNull();
    saveDraft('garage', 'case-a', 'findings', { text: 'a' });
    clearDrafts('garage');
    expect(loadDraft('garage', 'case-a', 'findings')).toBeNull();
    expect(loadDraft('customer', 'ref-1', 'speak:ask')?.text).toBe('c');
  });
});
