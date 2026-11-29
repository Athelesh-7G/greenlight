// B6: in Sample mode the server makes no outbound network request at all. This guard replaces globalThis.fetch for
// the process: any request to a host other than this machine is refused and counted (and logged by host only).
// GET /api/health reports the count, so a fresh-clone run can prove "0 outbound requests" from the outside.
export interface NetGuard {
  readonly blocked: () => number;
}

const LOCAL = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

export function installNetGuard(log: (line: string) => void): NetGuard {
  const original = globalThis.fetch;
  let n = 0;
  globalThis.fetch = (async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    if (!LOCAL.has(url.hostname)) {
      n += 1;
      log(`network guard (sample mode): refused an outbound request to ${url.hostname}`);
      throw new Error('outbound network is disabled in Sample mode');
    }
    return original(input, init);
  }) as typeof fetch;
  return { blocked: () => n };
}
