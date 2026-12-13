import { describe, expect, it } from 'vitest';
import { garageAccess, isLiveAvailable, loadConfig, publicConfig } from './config.ts';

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
    expect(Object.keys(pub)).toEqual(['liveAvailable', 'mode', 'sampleEnabled', 'liveDemoUrl']);
    const json = JSON.stringify(pub);
    expect(json).not.toContain('fake-test-key-0001');
    expect(json).not.toContain('fake-pass-0001');
  });

  it('B6 mode: auto means live with a key and sample without; GL_MODE forces either; GL_SAMPLE_ENABLED adds /sample to live', () => {
    expect(loadConfig({})).toMatchObject({ mode: 'sample', sampleEnabled: true, sampleAudio: 'auto' });
    expect(loadConfig({ SARVAM_API_KEY: 'k' })).toMatchObject({ mode: 'live', sampleEnabled: false });
    expect(loadConfig({ SARVAM_API_KEY: 'k', GL_SAMPLE_ENABLED: '1' })).toMatchObject({ mode: 'live', sampleEnabled: true });
    const forced = loadConfig({ SARVAM_API_KEY: 'k', GL_MODE: 'sample' });
    expect(forced).toMatchObject({ mode: 'sample', sampleEnabled: true });
    expect(isLiveAvailable(forced)).toBe(false);
    expect(loadConfig({ GL_MODE: 'LIVE' }).mode).toBe('live');
    expect(isLiveAvailable(loadConfig({ GL_MODE: 'live' }))).toBe(false);
    expect(loadConfig({ GL_SAMPLE_AUDIO: 'off' }).sampleAudio).toBe('off');
    expect(() => loadConfig({ GL_MODE: 'demo' })).toThrow(/GL_MODE/);
    expect(() => loadConfig({ GL_SAMPLE_ENABLED: 'yes' })).toThrow(/GL_SAMPLE_ENABLED/);
    expect(publicConfig(loadConfig({}))).toEqual({ liveAvailable: false, mode: 'sample', sampleEnabled: true, liveDemoUrl: null });
  });

  it('returns a frozen object (env is read once)', () => {
    expect(Object.isFrozen(loadConfig({}))).toBe(true);
  });
  it('B8: GL_LIVE_DEMO_URL is exposed only as an https URL without credentials (otherwise null)', () => {
    expect(publicConfig(loadConfig({})).liveDemoUrl).toBeNull();
    expect(publicConfig(loadConfig({ GL_LIVE_DEMO_URL: 'https://demo.example.org/' })).liveDemoUrl).toBe('https://demo.example.org/');
    expect(publicConfig(loadConfig({ GL_LIVE_DEMO_URL: 'http://demo.example.org/' })).liveDemoUrl).toBeNull();
    expect(publicConfig(loadConfig({ GL_LIVE_DEMO_URL: 'https://user:pw@demo.example.org/' })).liveDemoUrl).toBeNull();
    expect(publicConfig(loadConfig({ GL_LIVE_DEMO_URL: 'javascript:alert(1)' })).liveDemoUrl).toBeNull();
    expect(publicConfig(loadConfig({ GL_LIVE_DEMO_URL: 'not a url' })).liveDemoUrl).toBeNull();
  });
  it('B9 (A10): placeholder keys and passcodes from .env.example count as not set (keyless demo, locked live garage)', () => {
    const c = loadConfig({ SARVAM_API_KEY: 'your-sarvam-api-key-here', GARAGE_PASSCODE: 'change-me-123' });
    expect(c.sarvamApiKey).toBe('');
    expect(c.garagePasscode).toBe('');
    expect(c.mode).toBe('sample');
    expect(publicConfig(c).liveAvailable).toBe(false);
    // A real key with a placeholder passcode: Live mode, but the garage stays locked (misconfigured), never open.
    const live = loadConfig({ SARVAM_API_KEY: 'sk_real_looking_value', GARAGE_PASSCODE: 'change-me-123' });
    expect(live.mode).toBe('live');
    expect(garageAccess(live)).toBe('misconfigured');
    expect(garageAccess(loadConfig({ SARVAM_API_KEY: 'sk_real_looking_value', GARAGE_PASSCODE: 'a-unique-passcode' }))).toBe('passcode');
  });
});

describe('DEC-404: GL_GARAGE_OPEN', () => {
  const KEY = { SARVAM_API_KEY: 'k-test', GL_MODE: 'live' };
  it('a key without a passcode and without the flag still locks the garage (unchanged default)', () => {
    expect(garageAccess(loadConfig(KEY))).toBe('misconfigured');
    expect(loadConfig(KEY).garageOpen).toBe(false);
    expect(publicConfig(loadConfig(KEY))).not.toHaveProperty('garageOpen');
  });
  it('the flag needs BOTH spend caps set above 0, otherwise the server refuses to start', () => {
    expect(() => loadConfig({ ...KEY, GL_GARAGE_OPEN: '1' })).toThrow(/GL_SPEND_DAILY_PAISE and GL_SPEND_TOTAL_PAISE/);
    expect(() => loadConfig({ ...KEY, GL_GARAGE_OPEN: '1', GL_SPEND_DAILY_PAISE: '5000' })).toThrow(/GL_SPEND_TOTAL_PAISE/);
    expect(() => loadConfig({ ...KEY, GL_GARAGE_OPEN: '1', GL_SPEND_DAILY_PAISE: '0', GL_SPEND_TOTAL_PAISE: '9000' })).toThrow();
    expect(() => loadConfig({ ...KEY, GL_GARAGE_OPEN: 'yes', GL_SPEND_DAILY_PAISE: '5000', GL_SPEND_TOTAL_PAISE: '9000' })).toThrow(/0 or 1/);
  });
  it('with both caps: open garage (even with a passcode set), and /api/config says no login is needed', () => {
    const c = loadConfig({ ...KEY, GL_GARAGE_OPEN: '1', GL_SPEND_DAILY_PAISE: '5000', GL_SPEND_TOTAL_PAISE: '9000' });
    expect(garageAccess(c)).toBe('open');
    expect(c.spendCapDailyPaise).toBe(5000);
    expect(c.spendCapTotalPaise).toBe(9000);
    expect(publicConfig(c).garageOpen).toBe(true);
    expect(garageAccess(loadConfig({ ...KEY, GARAGE_PASSCODE: 'pass-1234', GL_GARAGE_OPEN: '1', GL_SPEND_DAILY_PAISE: '5000', GL_SPEND_TOTAL_PAISE: '9000' }))).toBe('open');
  });
});
