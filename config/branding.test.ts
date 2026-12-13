// B11 Phase 5.4: the hosted-demo anchor is shown only off its own origin, only for an https URL, never as "Live".
import { describe, expect, it } from 'vitest';
import { HOSTED_DEMO_LABEL, HOSTED_DEMO_TITLE, HOSTED_DEMO_URL, hostedDemoLink, publicSafeHref } from './branding.ts';

describe('B11 hosted demo link', () => {
  const url = 'https://demo.example.awsapprunner.com';
  it('shows on other origins (local run) and hides on the hosted origin itself', () => {
    expect(hostedDemoLink(url, 'http://localhost:3000')).toBe(url);
    expect(hostedDemoLink(`${url}/`, url)).toBeNull();
  });
  it('shows nothing for an empty or non-https URL', () => {
    expect(hostedDemoLink('', 'http://localhost:3000')).toBeNull();
    expect(hostedDemoLink('http://insecure.example', 'http://localhost:3000')).toBeNull();
  });
  it('no hosted deployment today: the constant is empty, so the home page shows no hosted-demo anchor anywhere', () => {
    const configured: string = HOSTED_DEMO_URL;
    if (configured === '') {
      expect(hostedDemoLink(configured, 'http://localhost:3000')).toBeNull();
      expect(hostedDemoLink(configured, 'https://example.com')).toBeNull();
    }
  });
  it('the constant is empty or https, and the wording never says Live', () => {
    const configured: string = HOSTED_DEMO_URL;
    expect(configured === '' || configured.startsWith('https://')).toBe(true);
    expect(`${HOSTED_DEMO_LABEL} ${HOSTED_DEMO_TITLE}`).not.toMatch(/\blive\b/i);
  });
});

describe('DEC-401: no loopback link on a public host', () => {
  it('relative and same-origin links pass on any host', () => {
    expect(publicSafeHref('/sample', 'https://greenlight-finale.onrender.com')).toBe('/sample');
    expect(publicSafeHref('https://greenlight-finale.onrender.com/sample', 'https://greenlight-finale.onrender.com')).toBe('https://greenlight-finale.onrender.com/sample');
  });
  it('a localhost or 127.0.0.1 target is dropped on a public origin, kept on a local one', () => {
    for (const bad of ['http://localhost:3000/sample', 'http://127.0.0.1:3104/sample', 'https://localhost/sample']) {
      expect(publicSafeHref(bad, 'https://greenlight-finale.onrender.com')).toBeNull();
      expect(publicSafeHref(bad, 'http://localhost:3000')).toBe(bad);
    }
  });
});
