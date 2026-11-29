// B6 Task 1: no browser-visible payload or client bundle shows spend, credits, rupee estimates, caps or "remaining".
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { loadConfig } from './config.ts';
import { customerFor, login, makeKit, seededCase, type Kit } from './test-kit.ts';

// Keys that carry money totals legitimately (selection totals) are allowed; spend/cap/credit/remaining keys are not.
const FORBIDDEN_KEY = /spend|cap_paise|today_paise|credit|remaining|balance|usage/i;
const FORBIDDEN_TEXT = /(₹\s?[\d.,]+\s+of\s+₹|speech spend|spending limit|credits? (left|remaining)|(₹\s?[\d.,]+|\d+\s?paise)\s+remaining|remaining\s+(₹|\d+\s?paise))/i;
const CODE_FIELDS = /today_paise|daily_cap_paise|total_cap_paise|view\.spend/;

/** Short snippets around each hit (never the whole file, which may be a minified bundle). */
function hits(text: string, re: RegExp): string[] {
  const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`);
  return [...text.matchAll(g)].map((m) => text.slice(Math.max(0, m.index - 30), m.index + m[0].length + 30));
}

function keysOf(v: unknown, out: string[] = []): string[] {
  if (Array.isArray(v)) for (const x of v) keysOf(x, out);
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) (out.push(k), keysOf(x, out));
  return out;
}

function files(dir: string, re: RegExp): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) out.push(...files(p, re));
    else if (re.test(name) && !/\.test\.tsx?$/.test(name)) out.push(p);
  }
  return out;
}

describe('B6 Task 1: spend is never shown', () => {
  let kit: Kit;
  afterEach(async () => kit?.close());

  it('mechanic and customer views, /api/config and the paused message carry no spend fields', async () => {
    kit = await makeKit({ GL_SPEND_DAILY_PAISE: '1' });
    await login(kit);
    const { caseId } = await seededCase(kit);
    const { customer } = await customerFor(kit, caseId);
    const payloads = [(await kit.garage.get(`/api/cases/${caseId}`)).body, (await customer.get('/api/me')).body, (await kit.garage.get('/api/config')).body, (await kit.garage.get('/api/garage/status')).body];
    for (const p of payloads) {
      expect(keysOf(p).filter((k) => FORBIDDEN_KEY.test(k))).toEqual([]);
      expect(JSON.stringify(p)).not.toMatch(FORBIDDEN_TEXT);
    }
  });

  it('caps come from GL_SPEND_DAILY_PAISE / GL_SPEND_TOTAL_PAISE (defaults 20000 / 100000)', () => {
    expect(loadConfig({})).toMatchObject({ spendCapDailyPaise: 20_000, spendCapTotalPaise: 100_000 });
    expect(loadConfig({ GL_SPEND_DAILY_PAISE: '500', GL_SPEND_TOTAL_PAISE: '900' })).toMatchObject({ spendCapDailyPaise: 500, spendCapTotalPaise: 900 });
    expect(() => loadConfig({ GL_SPEND_DAILY_PAISE: '1.5' })).toThrow(/GL_SPEND_DAILY_PAISE/);
  });

  it('client sources (and the built bundle, when present) contain no spend text or fields', () => {
    const src = files(path.resolve('client/src'), /\.(tsx?|css)$/);
    const dist = path.resolve('client/dist/assets');
    let bundle: string[] = [];
    try {
      bundle = files(dist, /\.js$/);
    } catch {
      bundle = [];
    }
    expect(src.length).toBeGreaterThan(10);
    for (const f of [...src, ...bundle]) {
      const text = readFileSync(f, 'utf8');
      expect([...hits(text, FORBIDDEN_TEXT), ...hits(text, CODE_FIELDS)], f).toEqual([]);
    }
  });
});
