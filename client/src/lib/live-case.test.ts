// @vitest-environment jsdom
// Phase 2 (B1): "Back to the Live garage" is offered only for a remembered LIVE case that still opens with this
// browser's garage session; nothing for a guided-demo case, no session, or nothing remembered.
import { afterEach, describe, expect, it } from 'vitest';
import { activeLiveCase, forgetLiveCase, rememberLiveCase, rememberedLiveCase } from './live-case.ts';

afterEach(() => forgetLiveCase());
const reply = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe('Phase 2 B1: back to the Live garage', () => {
  it('returns the case URL when the remembered Live case opens with the current session', async () => {
    rememberLiveCase('c15d960ee63e7cdd');
    expect(rememberedLiveCase()).toBe('c15d960ee63e7cdd');
    expect(await activeLiveCase(reply(200, { view: { mode: 'live' } }))).toBe('/garage/case/c15d960ee63e7cdd');
  });
  it('shows nothing without a remembered case, without a garage session, or for a guided-demo case', async () => {
    expect(await activeLiveCase(reply(200, { view: { mode: 'live' } }))).toBeNull();
    rememberLiveCase('c15d960ee63e7cdd');
    expect(await activeLiveCase(reply(401, { code: 'UNAUTHORIZED' }))).toBeNull();
    expect(await activeLiveCase(reply(200, { view: { mode: 'sample' } }))).toBeNull();
    expect(rememberedLiveCase()).toBe('c15d960ee63e7cdd'); // kept: signing in again brings the shortcut back
  });
  it('never stores anything that is not a case id', () => {
    rememberLiveCase('../../etc');
    expect(rememberedLiveCase()).toBeNull();
  });
});
