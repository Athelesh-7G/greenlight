// Finale Phase 4 D4: the preflight probe never throws. Stub servers that drop the connection, refuse TLS, hang or are
// closed each give one plain reason; a failed first attempt is tried once more with IPv4 preferred; the safety net
// turns anything unexpected into one FAIL line and exit code 1.
import http from 'node:http';
import net from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { failureReason, healthOnce, probeHealth, safetyNet } from './net-check.ts';

const servers: Array<net.Server | http.Server> = [];
const sockets = new Set<net.Socket>();
afterEach(async () => {
  for (const k of sockets) k.destroy();
  sockets.clear();
  await Promise.all(servers.splice(0).map((s) => new Promise<void>((r) => s.close(() => r()))));
});
async function listen(s: net.Server | http.Server): Promise<number> {
  servers.push(s);
  s.on('connection', (k: net.Socket) => {
    sockets.add(k);
    k.on('close', () => sockets.delete(k));
  });
  await new Promise<void>((r) => s.listen(0, '127.0.0.1', r));
  return (s.address() as net.AddressInfo).port;
}
const noIpv4 = () => undefined;

describe('Phase 4 D4: preflight health probe (fetch + timeout, never a crash)', () => {
  it('a server that drops the connection: "connection dropped", then one IPv4 attempt', async () => {
    const port = await listen(net.createServer((s) => s.destroy()));
    const ipv4 = vi.fn();
    const r = await probeHealth(`https://127.0.0.1:${port}/api/health`, { timeoutMs: 2000, ipv4 });
    expect(r).toMatchObject({ ok: false, via: 'ipv4' });
    expect(ipv4).toHaveBeenCalledTimes(1);
    expect(['connection dropped', 'TLS failed']).toContain(r.ok ? '' : r.error);
  });
  it('a server that refuses TLS (plain HTTP on an https address): "TLS failed"', async () => {
    const port = await listen(net.createServer((s) => s.end('HTTP/1.1 200 OK\r\ncontent-length: 2\r\n\r\nok')));
    const r = await healthOnce(`https://127.0.0.1:${port}/api/health`, 2000);
    expect(r).toMatchObject({ ok: false, error: 'TLS failed' });
  });
  it('a server that never answers: "no answer in 0.3 s"', async () => {
    const port = await listen(net.createServer(() => undefined));
    const r = await probeHealth(`https://127.0.0.1:${port}/api/health`, { timeoutMs: 300, ipv4: noIpv4 });
    expect(r).toMatchObject({ ok: false, error: 'no answer in 0.3 s', first_error: 'no answer in 0.3 s' });
  });
  it('a closed port, IPv4 and IPv6: "connection refused" (the 7 Dec crash path was an IPv6 address)', async () => {
    const port = await listen(net.createServer());
    await new Promise<void>((r) => servers.pop()!.close(() => r()));
    expect(await healthOnce(`https://127.0.0.1:${port}/api/health`, 2000)).toMatchObject({ ok: false, error: 'connection refused' });
    const v6 = await healthOnce(`https://[::1]:${port}/api/health`, 2000);
    expect(v6.ok).toBe(false);
    expect(['connection refused', 'network unreachable']).toContain(v6.ok ? '' : v6.error);
  });
  it('a healthy server: status and mode', async () => {
    const port = await listen(http.createServer((_q, s) => s.writeHead(200, { 'content-type': 'application/json' }).end('{"status":"ok","mode":"live"}')));
    expect(await probeHealth(`http://127.0.0.1:${port}/api/health`, { ipv4: noIpv4 })).toMatchObject({ ok: true, status: 200, mode: 'live', via: 'default' });
  });
  it('the IPv4 attempt is the second of at most two, and its success is reported as such', async () => {
    let n = 0;
    const fetchImpl = (async () => {
      n += 1;
      if (n === 1) throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENETUNREACH' } });
      return new Response('{"mode":"sample"}', { status: 200 });
    }) as unknown as typeof fetch;
    const ipv4 = vi.fn();
    expect(await probeHealth('https://x.example/api/health', { fetchImpl, ipv4 })).toMatchObject({ ok: true, via: 'ipv4', first_error: 'network unreachable', mode: 'sample' });
    expect([n, ipv4.mock.calls.length]).toEqual([2, 1]);
  });
  it('reasons are short and never echo the message text', () => {
    expect(failureReason(Object.assign(new Error('x'), { name: 'TimeoutError' }), 8000)).toBe('no answer in 8 s');
    expect(failureReason({ cause: { code: 'ENOTFOUND', message: 'getaddrinfo ENOTFOUND secret.example' } }, 1000)).toBe('name does not resolve');
    expect(failureReason(new TypeError("Cannot read properties of null (reading 'setServername')"), 1000)).toBe('not reachable');
  });
  it('the safety net prints one FAIL line and exits 1', () => {
    const lines: string[] = [];
    const exit = vi.fn();
    safetyNet((s) => lines.push(s), exit)(new TypeError("Cannot read properties of null (reading 'setServername')\n    at stack"));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^FAIL {2}preflight/);
    expect(lines[0]).not.toContain('at stack');
    expect(exit).toHaveBeenCalledWith(1);
  });
});
