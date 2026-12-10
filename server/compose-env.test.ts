// docker-compose.yml passes GL_VOICE and GL_DOMAIN_RO through with an empty default, and an empty value means OFF.
// The debug and second-translator flags never appear in any deployment file (they default off by being absent).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.ts';

const read = (f: string): string => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

describe('compose environment pass-through (upgrade flags)', () => {
  const compose = read('docker-compose.yml');

  it('GL_VOICE and GL_DOMAIN_RO are passed with an empty default', () => {
    expect(compose).toMatch(/^\s+GL_VOICE: \$\{GL_VOICE:-\}$/mu);
    expect(compose).toMatch(/^\s+GL_DOMAIN_RO: \$\{GL_DOMAIN_RO:-\}$/mu);
  });

  it('the empty value compose produces when they are unset means OFF', () => {
    const c = loadConfig({ GL_VOICE: '', GL_DOMAIN_RO: '' });
    expect(c.voice).toBe(false);
    expect(c.domainRo).toBe(false);
    expect(loadConfig({}).voice).toBe(false);
    expect(loadConfig({}).domainRo).toBe(false);
    expect(loadConfig({ GL_VOICE: '1', GL_DOMAIN_RO: '1' })).toMatchObject({ voice: true, domainRo: true });
  });

  it('GL_VOICE_DEBUG and GL_SECOND_TRANSLATOR are in no deployment file', () => {
    for (const f of ['docker-compose.yml', 'render.yaml', 'fly.toml']) {
      const text = read(f);
      expect(text, f).not.toContain('GL_VOICE_DEBUG');
      expect(text, f).not.toContain('GL_SECOND_TRANSLATOR');
    }
  });

  it('lane T (DEC-367): GL_TELUGU and GL_TELUGU_UNREVIEWED are in no deployment file (Telugu stays off in every deploy)', () => {
    for (const f of ['docker-compose.yml', 'render.yaml', 'fly.toml', 'Dockerfile', 'Dockerfile.fly']) expect(read(f), f).not.toContain('GL_TELUGU');
  });
});
