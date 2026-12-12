// Batch F (F1, DEC-197): GL_PUBLIC_URL host names must be real DNS names, IPv4 addresses or loopback/private
// addresses as before. The value that reached a stage server, two variables joined by a lost space, must be rejected
// with a plain message that quotes it (terminal and preflight only; the garage screen never shows the address).
import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.ts';
import { isValidHostName, linkBaseFor, linkBaseStartupLine, parsePublicUrl, publicUrlRejectedMessage, PUBLIC_URL_MALFORMED } from './link-base.ts';

const JOINED = 'https://may-institutes-absent-saying.trycloudflare.comGL_SAMPLE_ENABLED=1';

describe('F1: GL_PUBLIC_URL host name hardening', () => {
  it('rejects the joined value from the stage run (the URL parser alone accepts it)', () => {
    expect(new URL(JOINED).hostname).toBe('may-institutes-absent-saying.trycloudflare.comgl_sample_enabled=1');
    expect(parsePublicUrl(JOINED)).toEqual({ ok: false, reason: PUBLIC_URL_MALFORMED });
  });

  it.each(['https://a_b.example.com', 'https://a=b.example.com', 'https://-ab.example.com', 'https://ab-.example.com', 'https://a..example.com', 'https://a%20b.example.com', `https://${'a'.repeat(64)}.example.com`, 'https://xn--.example.com/', 'https://example.com.', 'https://[2001:db8::1]'])('rejects %s', (raw) => {
    expect(parsePublicUrl(raw)).toMatchObject({ ok: false });
  });

  it.each([
    ['https://may-institutes-absent-saying.trycloudflare.com', 'https://may-institutes-absent-saying.trycloudflare.com'],
    ['http://localhost:3104', 'http://localhost:3104'],
    ['http://192.168.1.20:3104', 'http://192.168.1.20:3104'],
    ['https://stage.example.org:8443/', 'https://stage.example.org:8443'],
    ['http://127.0.0.1:3104', 'http://127.0.0.1:3104'],
    ['http://[::1]:3104', 'http://[::1]:3104'],
    ['http://mac-mini.local:3000', 'http://mac-mini.local:3000'],
    ['https://STAGE.Example.ORG', 'https://stage.example.org'],
  ])('accepts %s', (raw, base) => {
    expect(parsePublicUrl(raw)).toEqual({ ok: true, base });
  });

  it('keeps every earlier rule (https only off the LAN, no credentials, path, query or hash)', () => {
    for (const raw of ['http://example.com', 'https://u:p@example.com', 'https://example.com/garage', 'https://example.com/?a=1', 'https://example.com/#x', 'example.com']) expect(parsePublicUrl(raw)?.ok).toBe(false);
  });

  it('host names: labels of letters, digits and hyphens; IPv4; loopback or private IPv6 only', () => {
    expect(isValidHostName('abc-1.trycloudflare.com')).toBe(true);
    expect(isValidHostName('10.0.0.5')).toBe(true);
    expect(isValidHostName('localhost')).toBe(true);
    expect(isValidHostName('[::1]')).toBe(true);
    for (const h of ['a_b.com', 'a=b', 'a b', '', 'a.-b.com', '[2001:db8::1]']) expect(isValidHostName(h)).toBe(false);
  });

  it('config ignores the joined value (no link base from it) and the garage falls back to the request address, so the E1 card warns on localhost', () => {
    const c = loadConfig({ GL_PUBLIC_URL: JOINED });
    expect(c.publicUrl).toBeNull();
    expect(c.publicUrlError).toBe(PUBLIC_URL_MALFORMED);
    expect(c.publicUrlError).not.toContain('trycloudflare');
    expect(linkBaseFor(c.publicUrl, 'http', 'localhost:3104')).toMatchObject({ source: 'request', kind: 'loopback' });
  });

  it('the terminal message quotes the rejected value and names the likely cause; credentials are masked', () => {
    const m = publicUrlRejectedMessage(JOINED, PUBLIC_URL_MALFORMED);
    expect(m).toContain(`"${JOINED}"`);
    expect(m).toMatch(/looks malformed/);
    expect(m).toMatch(/missing space/);
    const cred = publicUrlRejectedMessage('https://user:secret@x.example', 'must not contain a user name or password');
    expect(cred).not.toContain('secret');
    expect(cred).toContain('https://***@x.example');
    expect(publicUrlRejectedMessage('https://a_b.trycloudflare.com', PUBLIC_URL_MALFORMED, '--tunnel')).toMatch(/^--tunnel "https:\/\/a_b\.trycloudflare\.com" is rejected: the address looks malformed/);
  });

  it('startup line: the effective base, or a plain warning that phone links will not work', () => {
    expect(linkBaseStartupLine('https://abc.trycloudflare.com/')).toBe('Customer links will use: https://abc.trycloudflare.com');
    expect(linkBaseStartupLine('http://192.168.1.20:3104')).toMatch(/^Customer links will use: http:\/\/192\.168\.1\.20:3104 \(plain http/);
    expect(linkBaseStartupLine('http://localhost:3104')).toMatch(/^Customer links will use: http:\/\/localhost:3104 \(localhost: a phone cannot open/);
    const bad = linkBaseStartupLine(JOINED);
    expect(bad).toContain(`"${JOINED}"`);
    expect(bad).toMatch(/will not work from a phone/);
    expect(linkBaseStartupLine(undefined)).toMatch(/GL_PUBLIC_URL not set.*will not work from a phone/);
  });
});
