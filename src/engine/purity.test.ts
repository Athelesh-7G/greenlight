import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// src/engine must stay pure (src/engine/CLAUDE.md): no I/O, clock, randomness or hashing.
describe('engine purity', () => {
  it('engine source imports nothing impure', () => {
    const dir = path.dirname(new URL(import.meta.url).pathname);
    const forbidden = /from\s+['"](node:|fs|path|crypto|os|child_process)|Date\.now|new Date\(|Math\.random|randomUUID|process\.|globalThis\.fetch|require\(/;
    const offenders = readdirSync(dir)
      .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts') && f !== 'test-helpers.ts')
      .filter((f) => forbidden.test(readFileSync(path.join(dir, f), 'utf8')));
    expect(offenders).toEqual([]);
  });
});
