import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Command } from '../engine/commands.ts';
import { summary } from '../engine/summary.ts';
import { SEED_TRANSCRIPT, testDeps } from '../engine/test-helpers.ts';
import { CaseStore } from './case-store.ts';
import { parseLedgerText, verifyChain } from './chain.ts';
import { nodeLedgerIO, type LedgerIO } from './io.ts';

const CASE = 'case-1';
const dirs: string[] = [];
function tempDir(): string {
  const d = mkdtempSync(path.join(os.tmpdir(), 'gl-ledger-'));
  dirs.push(d);
  return d;
}
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

let n = 0;
const cid = () => `c${++n}`;

async function seeded(store: CaseStore): Promise<{ brake: string; chain: string; horn: string }> {
  const must = async (c: Command) => {
    const r = await store.execute(CASE, c);
    if (!r.ok) throw new Error(`${c.type}: ${r.code} ${r.message}`);
    return r;
  };
  await must({ command_id: cid(), type: 'open_case', actor: 'mechanic', source: 'tap', case_id: CASE });
  for (const [key, phrase, urgency, up] of [
    ['brake_pad_set', 'front brake pad ரொம்ப தேஞ்சிருக்கு', 'urgent', 'இதை urgent மாற்றணும்'],
    ['chain_set', 'chain set மாற்றினா ரொம்ப நல்லது', 'unspecified', undefined],
    ['horn', 'horn work ஆகல', 'can_wait', 'அதை அப்புறம் பார்த்துக்கலாம்'],
  ] as const) {
    await must({
      command_id: cid(), type: 'propose_item', actor: 'mechanic', source: 'rules', key, qty: 1, item_origin: 'transcript',
      source_phrase: phrase, corrected_transcript: SEED_TRANSCRIPT, urgency, ...(up ? { urgency_source_phrase: up } : {}),
    });
  }
  await must({ command_id: cid(), type: 'send_items', actor: 'mechanic', source: 'tap' });
  const s = store.get(CASE)!.state;
  const id = (k: string) => s.item_order.find((i) => s.items[i]!.key === k)!;
  return { brake: id('brake_pad_set'), chain: id('chain_set'), horn: id('horn') };
}

async function select(store: CaseStore, ids: string[], deferred: string[] = []): Promise<string> {
  const r = await store.execute(CASE, { command_id: cid(), type: 'propose_selection', actor: 'customer', source: 'tap', item_ids: ids, deferred_item_ids: deferred });
  if (!r.ok) throw new Error(r.code);
  return store.get(CASE)!.state.active_selection_id!;
}

const confirm = (selectionId: string, total: number, command_id = cid()): Command => ({
  command_id, type: 'customer_confirm', actor: 'customer', source: 'tap', expected_selection_id: selectionId, expected_total_paise: total,
});

function ledgerFile(dir: string): string {
  return path.join(dir, `${CASE}.jsonl`);
}

describe('CaseStore: append, fsync, replay', () => {
  it('GL-7: append then boot from disk reproduces the same state (replay equality)', async () => {
    const dir = tempDir();
    const store = new CaseStore({ dir, deps: testDeps() });
    await store.boot();
    const ids = await seeded(store);
    const sel = await select(store, [ids.brake, ids.chain], [ids.horn]);
    expect((await store.execute(CASE, confirm(sel, 57000))).ok).toBe(true);

    const reloaded = new CaseStore({ dir, deps: testDeps() });
    const report = await reloaded.boot();
    expect(report).toEqual([expect.objectContaining({ case_id: CASE, integrity: 'OK', recovered_partial: false })]);
    expect(reloaded.get(CASE)!.state).toEqual(store.get(CASE)!.state);
    expect(verifyChain(parseLedgerText(readFileSync(ledgerFile(dir), 'utf8')).lines).ok).toBe(true);
  });

  it('GL-14: a duplicate command_id adds no ledger line, also after a restart', async () => {
    const dir = tempDir();
    const store = new CaseStore({ dir, deps: testDeps() });
    await store.boot();
    const ids = await seeded(store);
    const sel = await select(store, [ids.brake]);
    await store.execute(CASE, confirm(sel, 45000, 'tap-once'));
    const size = readFileSync(ledgerFile(dir)).length;
    expect(await store.execute(CASE, confirm(sel, 45000, 'tap-once'))).toMatchObject({ ok: true, duplicate: true });
    const again = new CaseStore({ dir, deps: testDeps() });
    await again.boot();
    expect(await again.execute(CASE, confirm(sel, 45000, 'tap-once'))).toMatchObject({ ok: true, duplicate: true });
    expect(readFileSync(ledgerFile(dir)).length).toBe(size);
  });

  it('rejects unsafe case ids (no path traversal)', async () => {
    const store = new CaseStore({ dir: tempDir(), deps: testDeps() });
    await store.boot();
    const r = await store.execute('../evil', { command_id: cid(), type: 'open_case', actor: 'mechanic', source: 'tap', case_id: '../evil' });
    expect(r).toMatchObject({ ok: false, code: 'INVALID_CASE_ID' });
  });
});

describe('CaseStore: single writer and atomic confirm (PLAN 9.7)', () => {
  it('two concurrent confirms for one case yield exactly one CUSTOMER_CONFIRM', async () => {
    const dir = tempDir();
    const store = new CaseStore({ dir, deps: testDeps() });
    await store.boot();
    const ids = await seeded(store);
    const sel = await select(store, [ids.brake, ids.chain], [ids.horn]);
    const results = await Promise.all([store.execute(CASE, confirm(sel, 57000)), store.execute(CASE, confirm(sel, 57000))]);
    expect(results.filter((r) => r.ok).length).toBe(1);
    expect(results.find((r) => !r.ok)).toMatchObject({ ok: false, code: 'STALE_VIEW' });
    const lines = parseLedgerText(readFileSync(ledgerFile(dir), 'utf8')).lines;
    expect(lines.filter((l) => l.event.type === 'CUSTOMER_CONFIRM')).toHaveLength(1);
  });

  it('GL-1 GL-3 GL-4: confirm and edit interleaved in both orders give the specified outcomes', async () => {
    // Order A: edit queued first -> the confirm is rejected (stale), nothing approved.
    {
      const store = new CaseStore({ dir: tempDir(), deps: testDeps() });
      await store.boot();
      const ids = await seeded(store);
      const sel = await select(store, [ids.brake, ids.chain], [ids.horn]);
      const [edit, conf] = await Promise.all([
        store.execute(CASE, { command_id: cid(), type: 'edit_item', actor: 'mechanic', source: 'typed', item_id: ids.brake, changes: { unit_price_paise: 48000 } }),
        store.execute(CASE, confirm(sel, 57000)),
      ]);
      expect(edit.ok).toBe(true);
      expect(conf.ok).toBe(false);
      expect(summary(store.get(CASE)!.state).total_paise).toBe(0);
    }
    // Order B: confirm queued first -> both approved, then the edit voids only the brake.
    {
      const store = new CaseStore({ dir: tempDir(), deps: testDeps() });
      await store.boot();
      const ids = await seeded(store);
      const sel = await select(store, [ids.brake, ids.chain], [ids.horn]);
      const [conf, edit] = await Promise.all([
        store.execute(CASE, confirm(sel, 57000)),
        store.execute(CASE, { command_id: cid(), type: 'edit_item', actor: 'mechanic', source: 'typed', item_id: ids.brake, changes: { unit_price_paise: 48000 } }),
      ]);
      expect(conf.ok && edit.ok).toBe(true);
      const s = store.get(CASE)!.state;
      expect([s.items[ids.brake]!.state, s.items[ids.chain]!.state]).toEqual(['REAUTH_REQUIRED', 'APPROVED']);
      expect(summary(s).total_paise).toBe(12000);
    }
  });

  it('a confirm does not report success, or change memory, before its ledger line is fsynced', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((r) => {
      release = r;
    });
    let gated = false;
    const io: LedgerIO = {
      ...nodeLedgerIO,
      async appendDurable(file, data) {
        if (gated) {
          await nodeLedgerIO.appendDurable(file, data);
          await gate; // fsync "in progress"
          return;
        }
        await nodeLedgerIO.appendDurable(file, data);
      },
    };
    const store = new CaseStore({ dir: tempDir(), deps: testDeps(), io });
    await store.boot();
    const ids = await seeded(store);
    const sel = await select(store, [ids.brake]);
    gated = true;
    let settled = false;
    const p = store.execute(CASE, confirm(sel, 45000)).then((r) => {
      settled = true;
      return r;
    });
    await new Promise((r) => setTimeout(r, 30));
    expect(settled).toBe(false);
    expect(store.get(CASE)!.state.items[ids.brake]!.state).toBe('SENT');
    release();
    expect((await p).ok).toBe(true);
    expect(store.get(CASE)!.state.items[ids.brake]!.state).toBe('APPROVED');
  });

  it('a failed write is rolled back, reported as LEDGER_WRITE_FAILED, and changes no state', async () => {
    let fail = false;
    const io: LedgerIO = {
      ...nodeLedgerIO,
      async appendDurable(file, data) {
        if (fail) {
          await nodeLedgerIO.appendDurable(file, data.slice(0, 10)); // a torn write reached the disk
          throw new Error('EIO: simulated fsync failure');
        }
        await nodeLedgerIO.appendDurable(file, data);
      },
    };
    const dir = tempDir();
    const store = new CaseStore({ dir, deps: testDeps(), io });
    await store.boot();
    const ids = await seeded(store);
    const sel = await select(store, [ids.brake]);
    const before = readFileSync(ledgerFile(dir), 'utf8');
    fail = true;
    expect(await store.execute(CASE, confirm(sel, 45000))).toMatchObject({ ok: false, code: 'LEDGER_WRITE_FAILED' });
    expect(store.get(CASE)!.state.items[ids.brake]!.state).toBe('SENT');
    expect(readFileSync(ledgerFile(dir), 'utf8')).toBe(before);
    fail = false;
    expect((await store.execute(CASE, confirm(sel, 45000))).ok).toBe(true);
  });
});

describe('CaseStore: recovery (PLAN 7.3)', () => {
  it('a truncated final line moves to <case>.partial, a RECOVERY_NOTE is appended, and the case continues', async () => {
    const dir = tempDir();
    const store = new CaseStore({ dir, deps: testDeps() });
    await store.boot();
    const ids = await seeded(store);
    const sel = await select(store, [ids.brake, ids.chain]);
    const text = readFileSync(ledgerFile(dir), 'utf8');
    const lastLine = text.trimEnd().split('\n').at(-1)!;
    writeFileSync(ledgerFile(dir), text.slice(0, text.length - 40));

    const reloaded = new CaseStore({ dir, deps: testDeps() });
    const [report] = await reloaded.boot();
    expect(report).toMatchObject({ integrity: 'OK', recovered_partial: true });
    const partial = readFileSync(path.join(dir, `${CASE}.partial`), 'utf8');
    expect(lastLine.startsWith(partial.trimEnd())).toBe(true);
    const lines = parseLedgerText(readFileSync(ledgerFile(dir), 'utf8')).lines;
    expect(lines.at(-1)!.event.type).toBe('RECOVERY_NOTE');
    expect(verifyChain(lines).ok).toBe(true);
    // The lost line was the selection; the case continues with a fresh one.
    expect(reloaded.get(CASE)!.state.selections[sel]).toBeUndefined();
    const sel2 = await select(reloaded, [ids.brake, ids.chain]);
    expect((await reloaded.execute(CASE, confirm(sel2, 57000))).ok).toBe(true);
    expect(reloaded.get(CASE)!.state.evidence.recovery).toHaveLength(1);
  });

  it('tampering with one byte marks the case BROKEN: read-only, every command rejected with LEDGER_BROKEN', async () => {
    const dir = tempDir();
    const store = new CaseStore({ dir, deps: testDeps() });
    await store.boot();
    const ids = await seeded(store);
    await select(store, [ids.brake]);
    const buf = readFileSync(ledgerFile(dir));
    const at = buf.indexOf('45000');
    buf[at] = '5'.charCodeAt(0); // 45000 -> 55000 in the brake proposal
    writeFileSync(ledgerFile(dir), buf);
    const before = readFileSync(ledgerFile(dir));

    const reloaded = new CaseStore({ dir, deps: testDeps() });
    const [report] = await reloaded.boot();
    expect(report).toMatchObject({ integrity: 'BROKEN' });
    expect(report!.reason).toMatch(/hash/);
    const r = await reloaded.execute(CASE, { command_id: cid(), type: 'set_budget', actor: 'customer', source: 'tap', budget_paise: 70000 });
    expect(r).toMatchObject({ ok: false, code: 'LEDGER_BROKEN' });
    expect(readFileSync(ledgerFile(dir)).equals(before)).toBe(true);
    expect(existsSync(path.join(dir, `${CASE}.partial`))).toBe(false);
  });

  it('kill before fsync: a torn write followed by a crash leaves a consistent ledger after reboot', async () => {
    const dir = tempDir();
    let crash = false;
    const io: LedgerIO = {
      ...nodeLedgerIO,
      async appendDurable(file, data) {
        if (crash) {
          await nodeLedgerIO.appendDurable(file, data.slice(0, Math.floor(data.length / 2)));
          throw new Error('process killed');
        }
        await nodeLedgerIO.appendDurable(file, data);
      },
      async truncate() {
        if (crash) throw new Error('process killed'); // the dying process cannot roll back
      },
    };
    const store = new CaseStore({ dir, deps: testDeps(), io });
    await store.boot();
    const ids = await seeded(store);
    const sel = await select(store, [ids.brake, ids.chain]);
    const stateBefore = store.get(CASE)!.state;
    crash = true;
    expect((await store.execute(CASE, confirm(sel, 57000))).ok).toBe(false);

    const reboot = new CaseStore({ dir, deps: testDeps() });
    const [report] = await reboot.boot();
    expect(report).toMatchObject({ integrity: 'OK', recovered_partial: true });
    const after = reboot.get(CASE)!.state;
    expect(after.items).toEqual(stateBefore.items);
    expect(Object.values(after.items).some((i) => i.state === 'APPROVED')).toBe(false);
    expect(after.selections[sel]?.status).toBe('ACTIVE');
    expect(verifyChain(parseLedgerText(readFileSync(ledgerFile(dir), 'utf8')).lines).ok).toBe(true);
    // The customer can tap again and the confirm now succeeds.
    expect((await reboot.execute(CASE, confirm(sel, 57000))).ok).toBe(true);
  });

  it('kill after the write but before fsync returns: the full line survives and replays consistently', async () => {
    const dir = tempDir();
    let crash = false;
    const io: LedgerIO = {
      ...nodeLedgerIO,
      async appendDurable(file, data) {
        await nodeLedgerIO.appendDurable(file, data);
        if (crash) throw new Error('process killed before fsync returned');
      },
      async truncate() {
        if (crash) throw new Error('process killed');
      },
    };
    const store = new CaseStore({ dir, deps: testDeps(), io });
    await store.boot();
    const ids = await seeded(store);
    const sel = await select(store, [ids.brake]);
    crash = true;
    expect((await store.execute(CASE, confirm(sel, 45000))).ok).toBe(false);
    const reboot = new CaseStore({ dir, deps: testDeps() });
    const [report] = await reboot.boot();
    expect(report).toMatchObject({ integrity: 'OK', recovered_partial: false });
    // The tap was made and is on disk, so it stands; it is bound to the exact snapshot.
    const brake = reboot.get(CASE)!.state.items[ids.brake]!;
    expect(brake.state).toBe('APPROVED');
    expect(brake.state === 'APPROVED' && brake.approval.selection_id).toBe(sel);
  });
});
