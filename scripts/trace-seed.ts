// npm run trace: runs the Appendix A seed scenario through the real CaseStore (temp dir, real fsync'd JSONL ledger)
// and prints events, item states, selections, read-backs, budget options, the summary, the chain check and a
// tamper demonstration. Deterministic: fixed clock and counter ids are injected.
// B4: also writes samples/receipt-seed.json (synthetic data only), the Decision Receipt export that /verify loads.
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { budgetOptions } from '../src/engine/budget.ts';
import type { Command } from '../src/engine/commands.ts';
import type { EngineDeps } from '../src/engine/decide.ts';
import type { CaseState } from '../src/engine/state.ts';
import { summary } from '../src/engine/summary.ts';
import { CaseStore } from '../src/ledger/case-store.ts';
import { parseLedgerText, verifyChain } from '../src/ledger/chain.ts';
import { loadRateCardFile } from '../src/ledger/rate-card-file.ts';
import { formatRupees } from '../src/render/numbers.ts';
import { buildExport, checkPrintedReceipt, receiptText } from '../src/render/receipt.ts';
import { budgetSet, readback } from '../src/render/templates.ts';

const TRANSCRIPT =
  'அண்ணா, front brake pad ரொம்ப தேஞ்சிருக்கு. இதை urgent மாற்றணும். chain loose-ஆக இருக்கு. chain set மாற்றினா ரொம்ப நல்லது. horn work ஆகல. அதை அப்புறம் பார்த்துக்கலாம்.';
const CASE = 'case-seed';
const SEED_RECEIPT = path.resolve('samples/receipt-seed.json');
/** Fixed generation time, just after the last seed event, so the committed file is reproducible (15:40 IST). */
const RECEIPT_AT = '2026-11-28T10:10:00.000Z';

const rateCard = loadRateCardFile();
function deps(): EngineDeps {
  let t = Date.UTC(2026, 10, 28, 10, 0, 0);
  let n = 0;
  return {
    rateCard,
    now: () => {
      const iso = new Date(t).toISOString();
      t += 30_000; // 30 s per event so the sample receipt shows a readable timeline
      return iso;
    },
    newId: () => `id${String(++n).padStart(4, '0')}`,
  };
}

const dir = mkdtempSync(path.join(os.tmpdir(), 'gl-trace-'));
const tamperDir = mkdtempSync(path.join(os.tmpdir(), 'gl-trace-tamper-'));
const store = new CaseStore({ dir, deps: deps() });
let cmdN = 0;
const cid = () => `cmd${String(++cmdN).padStart(3, '0')}`;

function itemsTable(state: CaseState): string {
  return state.item_order
    .map((id) => {
      const i = state.items[id]!;
      return `    ${i.key.padEnd(15)} ${i.state.padEnd(16)} v${i.version}  ${formatRupees(i.unit_price_paise).padStart(5)} x${i.qty}  urgency=${i.urgency}${i.urgency_source ? ` (${i.urgency_source})` : ''}`;
    })
    .join('\n');
}

async function step(label: string, command: Command, expectOk = true): Promise<void> {
  const r = await store.execute(CASE, command);
  const outcome = r.ok ? (r.duplicate ? 'DUPLICATE (no new events)' : `ok, ${r.lines.length} event(s)`) : `REJECTED ${r.code}: ${r.message}`;
  console.log(`\n▶ ${label}\n  ${command.type} -> ${outcome}`);
  if (r.ok !== expectOk) throw new Error(`unexpected outcome for "${label}"`);
  console.log(itemsTable(store.get(CASE)!.state));
}

const st = () => store.get(CASE)!.state;
const idOf = (key: string) => st().item_order.find((i) => st().items[i]!.key === key)!;

function printReadbacks(selectionId: string): void {
  const sel = st().selections[selectionId]!;
  for (const lang of ['hi', 'ta'] as const) {
    const r = readback(lang, sel, rateCard);
    console.log(`  ${lang} display: ${r.display}`);
    console.log(`  ${lang} spoken : ${r.spoken}`);
  }
}

async function main(): Promise<void> {
  console.log(`Greenlight B1 seed trace. Ledger dir: ${dir}`);
  console.log(`Rate card: ${rateCard.label} (${rateCard.items.length} items)`);
  await store.boot();

  await step('A0 Selvam opens the case', { command_id: cid(), type: 'open_case', actor: 'mechanic', source: 'tap', case_id: CASE, garage_name: 'Selvam Two Wheeler Works', vehicle_label: 'Sample scooter', customer_language: 'hi', customer_name: 'Deepak', customer_name_ta: 'தீபக்' });
  await step('A1 brake pad set from the transcript (urgent, with phrase)', {
    command_id: cid(), type: 'propose_item', actor: 'mechanic', source: 'rules', key: 'brake_pad_set', qty: 1, item_origin: 'transcript',
    source_phrase: 'front brake pad ரொம்ப தேஞ்சிருக்கு', corrected_transcript: TRANSCRIPT, urgency: 'urgent', urgency_source_phrase: 'இதை urgent மாற்றணும்',
  });
  await step('A1 chain set (urgency unspecified)', {
    command_id: cid(), type: 'propose_item', actor: 'mechanic', source: 'rules', key: 'chain_set', qty: 1, item_origin: 'transcript',
    source_phrase: 'chain set மாற்றினா ரொம்ப நல்லது', corrected_transcript: TRANSCRIPT, urgency: 'unspecified',
  });
  await step('A1 horn (can wait, with phrase)', {
    command_id: cid(), type: 'propose_item', actor: 'mechanic', source: 'rules', key: 'horn', qty: 1, item_origin: 'transcript',
    source_phrase: 'horn work ஆகல', corrected_transcript: TRANSCRIPT, urgency: 'can_wait', urgency_source_phrase: 'அதை அப்புறம் பார்த்துக்கலாம்',
  });
  await step('Adversarial: an LLM-proposed price is refused', {
    command_id: cid(), type: 'propose_item', actor: 'mechanic', source: 'llm', key: 'clutch_cable', qty: 1, unit_price_paise: 99, item_origin: 'transcript',
    source_phrase: 'chain loose-ஆக இருக்கு', corrected_transcript: TRANSCRIPT, urgency: 'unspecified',
  }, false);
  await step('Selvam sends the items', { command_id: cid(), type: 'send_items', actor: 'mechanic', source: 'tap' });
  await step('A4 Deepak sets a budget of ₹700', { command_id: cid(), type: 'set_budget', actor: 'customer', source: 'tap', budget_paise: 70000 });

  console.log('\n■ Budget options (code only, SENT items, budget ₹700)');
  const opts = budgetOptions(Object.values(st().items), 70000);
  if (opts.kind === 'options') for (const o of opts.options) console.log(`    ${formatRupees(o.total_paise).padStart(5)}  ${o.keys.join(' + ')}`);
  const b = budgetSet('hi', 70000);
  console.log(`  hi budget: ${b.display} | ${b.spoken}`);

  await step('A5 Deepak taps Review: brake + chain, horn deferred', {
    command_id: cid(), type: 'propose_selection', actor: 'customer', source: 'tap', item_ids: [idOf('brake_pad_set'), idOf('chain_set')], deferred_item_ids: [idOf('horn')],
  });
  const sel1 = st().active_selection_id!;
  const s1 = st().selections[sel1]!;
  console.log(`\n■ Selection ${sel1}: total ${formatRupees(s1.total_paise)}, over_budget=${s1.over_budget}, status ${s1.status}`);
  printReadbacks(sel1);

  await step('Adversarial: Deepak says "हाँ" (spoken hint is evidence only)', {
    command_id: cid(), type: 'spoken_hint', actor: 'customer', source: 'stt', provider: 'sarvam/saaras:v4', language: 'hi', transcript: 'हाँ, ठीक है', hint: 'yes',
  });
  await step('Adversarial: a tap with the wrong total on screen', {
    command_id: cid(), type: 'customer_confirm', actor: 'customer', source: 'tap', expected_selection_id: sel1, expected_total_paise: 82000,
  }, false);
  const tapId = cid();
  await step('A5 Deepak taps Confirm ₹570', { command_id: tapId, type: 'customer_confirm', actor: 'customer', source: 'tap', expected_selection_id: sel1, expected_total_paise: 57000 });
  await step('Adversarial: the same tap delivered twice', { command_id: tapId, type: 'customer_confirm', actor: 'customer', source: 'tap', expected_selection_id: sel1, expected_total_paise: 57000 });
  console.log(`  summary total now ${formatRupees(summary(st()).total_paise)}`);

  await step('A6 Selvam changes the brake price ₹450 -> ₹480 after confirmation', {
    command_id: cid(), type: 'edit_item', actor: 'mechanic', source: 'typed', item_id: idOf('brake_pad_set'), changes: { unit_price_paise: 48000 },
  });
  const mid = summary(st());
  console.log(`  summary: total ${formatRupees(mid.total_paise)}; approved ${mid.approved.map((l) => l.key).join(', ')}; pending re-authorisation ${mid.pending_reauth.map((l) => `${l.key} v${l.version} ${formatRupees(l.line_total_paise)}`).join(', ')}`);

  await step('A6 Deepak reviews the new brake version', { command_id: cid(), type: 'propose_selection', actor: 'customer', source: 'tap', item_ids: [idOf('brake_pad_set')] });
  const sel2 = st().active_selection_id!;
  console.log(`\n■ Selection ${sel2}: total ${formatRupees(st().selections[sel2]!.total_paise)}, status ${st().selections[sel2]!.status}`);
  printReadbacks(sel2);
  await step('Adversarial: a late tap on the OLD selection', { command_id: cid(), type: 'customer_confirm', actor: 'customer', source: 'tap', expected_selection_id: sel1, expected_total_paise: 57000 }, false);
  await step('A6 Deepak taps Confirm ₹480', { command_id: cid(), type: 'customer_confirm', actor: 'customer', source: 'tap', expected_selection_id: sel2, expected_total_paise: 48000 });

  console.log('\n■ Selections');
  for (const id of st().selection_order) {
    const s = st().selections[id]!;
    console.log(`    ${id}  ${s.status.padEnd(9)} total ${formatRupees(s.total_paise).padStart(5)}  items ${s.items.map((i) => `${i.key}@v${i.version}`).join(', ')}${s.stale_reason ? `  (${s.stale_reason})` : ''}`);
  }

  const final = summary(st());
  console.log('\n■ Authorised-work summary');
  for (const l of final.approved) console.log(`    ${l.key.padEnd(15)} v${l.version}  ${formatRupees(l.line_total_paise).padStart(5)}  confirmed by ${l.confirm_event_id} (selection ${l.selection_id})`);
  for (const l of final.deferred) console.log(`    ${l.key.padEnd(15)} DEFERRED`);
  console.log(`    total ${formatRupees(final.total_paise)} (budget ${formatRupees(st().budget_paise ?? 0)}; fits: ${final.total_paise <= (st().budget_paise ?? 0)})`);
  console.log(`    voided approvals: ${st().voided_approvals.map((v) => `${v.item_id} v${v.version} by ${v.voided_by_event_id}`).join(', ')}`);

  const file = path.join(dir, `${CASE}.jsonl`);
  const lines = parseLedgerText(readFileSync(file, 'utf8')).lines;
  console.log('\n■ Event table (ledger)');
  console.log('    seq  type                 actor     source  event_id    hash');
  for (const l of lines) console.log(`    ${String(l.seq).padStart(3)}  ${l.event.type.padEnd(20)} ${l.event.actor.padEnd(9)} ${l.event.source.padEnd(7)} ${l.event.event_id.padEnd(11)} ${l.hash.slice(0, 16)}…`);
  const chain = verifyChain(lines);
  console.log(`\n■ verifyChain: ${chain.ok ? `OK (${chain.length} lines, head ${chain.head.slice(0, 16)}…)` : `FAILED ${chain.reason}`}`);

  // B4: the Decision Receipt export for the seed, written for /verify ("Load the sample record").
  const exported = buildExport(lines, rateCard, RECEIPT_AT);
  const printed = checkPrintedReceipt(exported.receipt, exported.events);
  writeFileSync(SEED_RECEIPT, `${JSON.stringify(exported, null, 2)}\n`);
  console.log(`\n■ Decision Receipt (en), written to ${path.relative(process.cwd(), SEED_RECEIPT)}; printed summary matches the record: ${printed.ok}`);
  console.log(receiptText(exported.receipt, 'en').replace(/^/gm, '    '));
  console.log('\n■ Decision Receipt (hi, draft)');
  console.log(receiptText(exported.receipt, 'hi').replace(/^/gm, '    '));
  if (!printed.ok) throw new Error(`seed receipt mismatch: ${printed.mismatches.join('; ')}`);

  const reboot = new CaseStore({ dir, deps: deps() });
  const [report] = await reboot.boot();
  console.log(`■ Reboot replay: integrity ${report?.integrity}; state equal to live: ${JSON.stringify(reboot.get(CASE)!.state) === JSON.stringify(st())}`);

  // Tamper demonstration on a copy: change the brake proposal price 45000 -> 45001 (one byte).
  const copy = path.join(tamperDir, `${CASE}.jsonl`);
  copyFileSync(file, copy);
  const buf = readFileSync(copy);
  const at = buf.indexOf('"unit_price_paise":45000') + '"unit_price_paise":4500'.length;
  buf[at] = '1'.charCodeAt(0);
  writeFileSync(copy, buf);
  const tampered = new CaseStore({ dir: tamperDir, deps: deps() });
  const [t] = await tampered.boot();
  console.log('\n■ Tamper demonstration (copy of the ledger, brake price 45000 -> 45001, one byte)');
  console.log(`    verifyChain: ${JSON.stringify(verifyChain(parseLedgerText(readFileSync(copy, 'utf8')).lines))}`);
  console.log(`    boot: integrity ${t?.integrity}; reason: ${t?.reason}`);
  const attempt = await tampered.execute(CASE, { command_id: 'after-tamper', type: 'set_budget', actor: 'customer', source: 'tap', budget_paise: 70000 });
  console.log(`    next command: ${attempt.ok ? 'accepted (UNEXPECTED)' : `${attempt.code}: ${attempt.message}`}`);
  if (attempt.ok || t?.integrity !== 'BROKEN' || !chain.ok || final.total_paise !== 60000) throw new Error('trace expectations failed');
  console.log('\nTrace complete: all expectations met.');
}

try {
  await main();
} finally {
  rmSync(dir, { recursive: true, force: true });
  rmSync(tamperDir, { recursive: true, force: true });
}
