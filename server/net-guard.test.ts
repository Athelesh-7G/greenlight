// B6: the Sample-mode network guard refuses and counts any non-local request; local requests still work.
import { afterEach, describe, expect, it } from 'vitest';
import { installNetGuard } from './net-guard.ts';

describe('B6 network guard (sample mode)', () => {
  const original = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = original;
  });
  it('refuses api.sarvam.ai and counts it; never sends the request', async () => {
    const logs: string[] = [];
    const g = installNetGuard((l) => logs.push(l));
    await expect(fetch('https://api.sarvam.ai/translate', { method: 'POST' })).rejects.toThrow(/disabled in Sample mode/);
    expect(g.blocked()).toBe(1);
    expect(logs).toEqual(['network guard (sample mode): refused an outbound request to api.sarvam.ai']);
  });
});
