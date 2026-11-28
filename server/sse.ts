// Server-Sent Events hub (FR-S1). Every subscriber renders its own role-specific view; a full view is sent on
// connect and after each ledger append for the case, with a heartbeat every 15 s. Auth is by cookie only;
// no token or cookie value is ever written to the stream.
import type { Request, Response } from 'express';

export const HEARTBEAT_MS = 15_000;

interface Subscriber {
  readonly caseId: string;
  readonly role: 'mechanic' | 'customer';
  readonly sessionHash: string | null;
  readonly res: Response;
  readonly render: () => { revision: number } | null;
  readonly heartbeat: NodeJS.Timeout;
}

export class SseHub {
  private readonly subs = new Set<Subscriber>();

  open(req: Request, res: Response, sub: { caseId: string; role: 'mechanic' | 'customer'; sessionHash: string | null; render: () => { revision: number } | null }): void {
    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();
    res.write('retry: 2000\n\n');
    const heartbeat = setInterval(() => res.write(': heartbeat\n\n'), HEARTBEAT_MS);
    heartbeat.unref();
    const s: Subscriber = { ...sub, res, heartbeat };
    this.subs.add(s);
    req.on('close', () => this.drop(s));
    this.push(s);
  }

  private push(s: Subscriber): void {
    const view = s.render();
    if (!view) {
      this.end(s, 'closed');
      return;
    }
    s.res.write(`id: ${view.revision}\nevent: view\ndata: ${JSON.stringify(view)}\n\n`);
  }

  private drop(s: Subscriber): void {
    clearInterval(s.heartbeat);
    this.subs.delete(s);
  }

  private end(s: Subscriber, event: string): void {
    s.res.write(`event: ${event}\ndata: {}\n\n`);
    s.res.end();
    this.drop(s);
  }

  publish(caseId: string): void {
    for (const s of [...this.subs]) if (s.caseId === caseId) this.push(s);
  }

  /** Ends matching streams with a named event (revoked, deleted). */
  endWhere(pred: (s: { caseId: string; role: string; sessionHash: string | null }) => boolean, event: string): void {
    for (const s of [...this.subs]) if (pred(s)) this.end(s, event);
  }

  closeAll(): void {
    for (const s of [...this.subs]) this.end(s, 'shutdown');
  }

  count(): number {
    return this.subs.size;
  }
}
