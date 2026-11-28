import { describe, expect, it } from 'vitest';
import { isLiveAvailable, loadConfig, publicConfig } from './config.ts';

describe('config (AT-3 keyless start)', () => {
  it('AT-3: an empty environment loads with defaults and Live unavailable', () => {
    const c = loadConfig({});
    expect(c.port).toBe(3000);
    expect(c.host).toBe('0.0.0.0');
    expect(c.sarvamApiKey).toBe('');
    expect(c.garagePasscode).toBe('');
    expect(isLiveAvailable(c)).toBe(false);
  });

  it('trims whitespace from every value', () => {
    const c = loadConfig({
      SARVAM_API_KEY: '  abc123\n',
      GARAGE_PASSCODE: '\tpass-1234 ',
      PORT: ' 4000 ',
      HOST: ' 127.0.0.1 ',
    });
    expect(c.sarvamApiKey).toBe('abc123');
    expect(c.garagePasscode).toBe('pass-1234');
    expect(c.port).toBe(4000);
    expect(c.host).toBe('127.0.0.1');
  });

  it('AT-3: a whitespace-only key counts as not set', () => {
    expect(isLiveAvailable(loadConfig({ SARVAM_API_KEY: '   \n' }))).toBe(false);
  });

  it('a non-empty key makes Live available', () => {
    expect(isLiveAvailable(loadConfig({ SARVAM_API_KEY: 'x' }))).toBe(true);
  });

  it('rejects an invalid PORT instead of guessing', () => {
    expect(() => loadConfig({ PORT: 'abc' })).toThrow(/PORT/);
    expect(() => loadConfig({ PORT: '70000' })).toThrow(/PORT/);
  });

  it('publicConfig exposes only liveAvailable, never the key or passcode', () => {
    const pub = publicConfig(loadConfig({ SARVAM_API_KEY: 'fake-test-key-0001', GARAGE_PASSCODE: 'fake-pass-0001' }));
    expect(Object.keys(pub)).toEqual(['liveAvailable']);
    const json = JSON.stringify(pub);
    expect(json).not.toContain('fake-test-key-0001');
    expect(json).not.toContain('fake-pass-0001');
  });

  it('returns a frozen object (env is read once)', () => {
    expect(Object.isFrozen(loadConfig({}))).toBe(true);
  });
});
