// Finale Phase 1 (fix 8): where Deepak's link points. GL_PUBLIC_URL (validated) wins; otherwise the address the
// laptop used. Each base is classified so the garage screen can say whether a phone can open it and use its mic.
import { isIP } from 'node:net';

export type LinkBaseKind = 'loopback' | 'private_lan' | 'https' | 'public_http';

export interface LinkBase {
  /** Origin without a trailing slash, e.g. https://abc.trycloudflare.com */
  readonly base: string;
  readonly source: 'GL_PUBLIC_URL' | 'request';
  readonly kind: LinkBaseKind;
  /** https (a phone browser allows the microphone only on a secure page) */
  readonly secure: boolean;
  readonly host: string;
}

const stripBrackets = (h: string) => (h.startsWith('[') && h.endsWith(']') ? h.slice(1, -1) : h);

export function isLoopbackHost(hostname: string): boolean {
  const h = stripBrackets(hostname.toLowerCase());
  if (h === 'localhost' || h.endsWith('.localhost')) return true;
  if (isIP(h) === 4) return h.startsWith('127.');
  if (isIP(h) === 6) return h === '::1';
  return false;
}

/** Private, link-local or mDNS addresses: reachable at most from the same Wi-Fi or hotspot (not everywhere). */
export function isPrivateHost(hostname: string): boolean {
  const h = stripBrackets(hostname.toLowerCase());
  if (h.endsWith('.local')) return true;
  if (isIP(h) === 4) {
    const [a, b] = h.split('.').map(Number) as [number, number];
    return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254);
  }
  if (isIP(h) === 6) return /^f[cd]/.test(h) || h.startsWith('fe80:');
  return false;
}

export function classify(base: string, source: LinkBase['source']): LinkBase {
  const u = new URL(base);
  const secure = u.protocol === 'https:';
  const kind: LinkBaseKind = isLoopbackHost(u.hostname) ? 'loopback' : isPrivateHost(u.hostname) ? 'private_lan' : secure ? 'https' : 'public_http';
  return { base: u.origin, source, kind, secure, host: u.host };
}

const DNS_LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

/** Batch F (F1, DEC-197): a host a phone can really reach: a DNS name (labels of letters, digits and inner hyphens,
 * 1 to 63 characters, separated by dots, 253 at most), an IPv4 address, or a loopback or private IPv6 address (the
 * IPv6 forms that were already allowed for http). The WHATWG URL parser alone lets "=" and "_" through. */
export function isValidHostName(hostname: string): boolean {
  const h = stripBrackets(hostname.toLowerCase());
  if (isIP(h) === 4) return true;
  if (isIP(h) === 6) return isLoopbackHost(h) || isPrivateHost(h);
  return h.length > 0 && h.length <= 253 && h.split('.').every((l) => DNS_LABEL.test(l));
}

/** The reason recorded (and shown in the garage hint) for a host that is not a valid name. Never contains the value. */
export const PUBLIC_URL_MALFORMED = 'the address looks malformed: its host name may contain only letters, digits, hyphens and dots (two environment variables joined by a missing space?)';

/** Terminal and preflight only (never the garage screen): the rejected value, quoted, with any password masked. */
export function publicUrlRejectedMessage(raw: string, reason: string, name = 'GL_PUBLIC_URL'): string {
  const shown = raw
    .trim()
    .replace(/\/\/[^/@\s]*@/, '//***@')
    .replace(/[\u0000-\u001f\u007f]/g, '?')
    .slice(0, 200);
  return `${name} "${shown}" is ${name === 'GL_PUBLIC_URL' ? 'ignored' : 'rejected'}: ${reason}`;
}

/** Batch F (F1): one terminal line at server start: the base customer links will use, or why they will not work from a phone. */
export function linkBaseStartupLine(raw: string | undefined): string {
  const p = parsePublicUrl(raw);
  if (p === null) return 'Customer links: GL_PUBLIC_URL not set, so links use the address /garage is opened on; opened from localhost they will not work from a phone (open /garage through the https tunnel, or set GL_PUBLIC_URL).';
  if (!p.ok) return `${publicUrlRejectedMessage(raw ?? '', p.reason)}. Customer links will not work from a phone unless /garage is opened through the https tunnel.`;
  const kind = classify(p.base, 'GL_PUBLIC_URL').kind;
  const note = kind === 'loopback' ? ' (localhost: a phone cannot open these links)' : kind === 'private_lan' ? ' (plain http on a private network: same Wi-Fi only, and the phone microphone will not work)' : '';
  return `Customer links will use: ${p.base}${note}`;
}

export type PublicUrlParse = { readonly ok: true; readonly base: string } | { readonly ok: false; readonly reason: string } | null;

/**
 * GL_PUBLIC_URL: an absolute https URL with no credentials, query, fragment or path (a trailing slash is fine).
 * Plain http is accepted only for a loopback or private-LAN host (the phone's microphone will not work there).
 * null when unset; { ok: false } with a plain reason when set but unusable (it is then ignored).
 */
export function parsePublicUrl(raw: string | undefined): PublicUrlParse {
  const v = (raw ?? '').trim();
  if (!v) return null;
  let u: URL;
  try {
    u = new URL(v);
  } catch {
    return { ok: false, reason: 'not an absolute URL' };
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return { ok: false, reason: 'must start with https://' };
  if (u.username || u.password) return { ok: false, reason: 'must not contain a user name or password' };
  if (u.search || u.hash || v.includes('?') || v.includes('#')) return { ok: false, reason: 'must not contain ? or #' };
  if (u.pathname !== '/' && u.pathname !== '') return { ok: false, reason: 'must be only the address (no path)' };
  if (!u.hostname || /[\s<>"'`\\]/.test(v)) return { ok: false, reason: 'contains unsafe characters' };
  if (!isValidHostName(u.hostname)) return { ok: false, reason: PUBLIC_URL_MALFORMED };
  if (u.protocol === 'http:' && !isLoopbackHost(u.hostname) && !isPrivateHost(u.hostname)) return { ok: false, reason: 'plain http is allowed only for localhost or a private LAN address' };
  return { ok: true, base: u.origin };
}

/** The base for a new customer link: GL_PUBLIC_URL when valid, else the address this request came in on. */
export function linkBaseFor(publicUrl: string | null, requestProtocol: string, requestHost: string | undefined): LinkBase {
  if (publicUrl) return classify(publicUrl, 'GL_PUBLIC_URL');
  const host = (requestHost ?? '').trim() || 'localhost';
  try {
    return classify(`${requestProtocol}://${host}`, 'request');
  } catch {
    return classify('http://localhost', 'request');
  }
}

/**
 * Finale Phase 1 (fix 10): where the Live garage's "Guided demo" shortcut opens. Starting a guided demo sets this
 * browser's garage and customer cookies for that host, which would sign the Live garage tab out if both used the
 * same address. Cookies are per host, so the demo opens on the OTHER local address of this computer: localhost <->
 * 127.0.0.1, or http://localhost:<server port> when the garage was opened through a tunnel or a LAN address.
 */
export function guidedDemoUrl(requestProtocol: string, requestHost: string | undefined, serverPort: number): string {
  try {
    const u = new URL(`${requestProtocol}://${(requestHost ?? '').trim() || 'localhost'}`);
    const port = u.port ? `:${u.port}` : '';
    if (u.hostname === 'localhost') return `${u.protocol}//127.0.0.1${port}/sample`;
    if (u.hostname === '127.0.0.1') return `${u.protocol}//localhost${port}/sample`;
  } catch {
    /* fall through */
  }
  return `http://localhost:${serverPort}/sample`;
}
