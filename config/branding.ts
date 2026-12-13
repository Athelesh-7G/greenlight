// B9 (A5): the single footer credit. It is the maintainer's statement of his own development process (docs/CLAIMS.md):
// not a Wispr API or product integration, no usage figures. Sarvam is credited only where it is functional (How the
// demo works > Technical details, provenance info, README, NOTICE/ASSETS, /diag), never here.
export const FOOTER_CREDIT = 'Voice-directed development with Wispr Flow.';

// B10 Phase 7: the public repository, used by the home page's "View the code on GitHub" link and the footer.
export const REPO_URL = 'https://github.com/Athelesh-7G/greenlight';

// B11 Phase 5.4: the hosted keyless Guided demo (recorded speech results, no keys). Empty until a deployment exists.
// It is a plain external anchor (no prefetch, no fetch), hidden when the page is served from that origin itself, and
// never called "Live" (GL_LIVE_DEMO_URL stays the separate, runtime-configured Live link).
export const HOSTED_DEMO_URL = '';
export const HOSTED_DEMO_LABEL = 'Hosted demo (no keys)';
export const HOSTED_DEMO_TITLE = 'The Guided demo with recorded speech results, hosted; no keys needed';

/** The hosted-demo link to show on a page served from `origin`, or null (unset, not https, or this is that host). */
export function hostedDemoLink(url: string, origin: string): string | null {
  if (!/^https:\/\//.test(url)) return null;
  try {
    return new URL(url).origin === origin ? null : url;
  } catch {
    return null;
  }
}

/**
 * guide-heroes-open (DEC-401): a rendered link must never send a visitor on a public host to localhost or 127.0.0.1
 * (that address is the visitor's own computer, so the page cannot be reached). Returns the href unchanged when it is
 * relative, same-origin, or the page itself is served from a loopback address; otherwise null for a loopback target.
 */
const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]', '::1', '0.0.0.0']);
export function publicSafeHref(href: string, origin: string): string | null {
  let target: URL;
  try {
    target = new URL(href, origin || 'http://invalid.local');
  } catch {
    return null;
  }
  if (!LOOPBACK.has(target.hostname)) return href;
  let page: URL | null = null;
  try {
    page = origin ? new URL(origin) : null;
  } catch {
    page = null;
  }
  return page && LOOPBACK.has(page.hostname) ? href : null;
}
