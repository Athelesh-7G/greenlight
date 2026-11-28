// Spend guard (A3): estimates only, in paise. Bulbul is estimated at 2 paise per 10 characters.
// reserve() runs under a mutex ("read totals, check both caps, add reservation"), so concurrent calls can never
// both pass on the same remaining balance. commit() appends {at, provider, chars, est_paise} to data/usage.jsonl
// (no case id, no text); release() drops a reservation after a failed call. usage.jsonl is accounting data and is
// not removed by case deletion or retention (DEC-43).
import { appendFile, mkdir, open, readFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { WriteQueue } from './json-file.ts';

const UsageLine = z.strictObject({ at: z.string(), provider: z.string(), chars: z.number().int().nonnegative().optional(), ms: z.number().int().nonnegative().optional(), est_paise: z.number().int().nonnegative() });
type UsageLine = z.infer<typeof UsageLine>;

/** What a provider call is measured in: characters (Mayura, Bulbul) or audio milliseconds (Saaras). */
export type Usage = { readonly chars: number } | { readonly ms: number };

export interface Reservation {
  readonly id: number;
  readonly usage: Usage;
  readonly est_paise: number;
  readonly day: string;
}

export interface SpendTotals {
  readonly today_paise: number;
  readonly total_paise: number;
  readonly daily_cap_paise: number;
  readonly total_cap_paise: number;
  readonly paused: boolean;
}

export const estimatePaise = (chars: number): number => Math.ceil(chars / 10) * 2;
/** Saaras at 49 paise per minute of audio, rounded up per call. */
export const sttEstimatePaise = (ms: number): number => Math.max(1, Math.ceil((ms / 60_000) * 49));
export const estimateFor = (u: Usage): number => ('ms' in u ? sttEstimatePaise(u.ms) : estimatePaise(u.chars));

/** Calendar day in IST (UTC+05:30). */
export const istDay = (d: Date): string => new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 10);

export class SpendGuard {
  private readonly file: string;
  private readonly now: () => Date;
  private readonly dailyCap: number;
  private readonly totalCap: number;
  private readonly lines: UsageLine[] = [];
  private readonly pending = new Map<number, Reservation>();
  private readonly mutex = new WriteQueue();
  private nextId = 1;
  private refusedDay: string | null = null;

  constructor(opts: { file: string; now: () => Date; dailyCapPaise: number; totalCapPaise: number }) {
    this.file = opts.file;
    this.now = opts.now;
    this.dailyCap = opts.dailyCapPaise;
    this.totalCap = opts.totalCapPaise;
  }

  async load(): Promise<void> {
    let text = '';
    try {
      text = await readFile(this.file, 'utf8');
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
    }
    for (const raw of text.split('\n')) {
      if (!raw.trim()) continue;
      try {
        this.lines.push(UsageLine.parse(JSON.parse(raw)));
      } catch {
        // A torn final line from a crash: ignore it (the estimate is conservative anyway).
      }
    }
  }

  private sums(day: string): { today: number; total: number } {
    let today = 0;
    let total = 0;
    for (const l of this.lines) {
      total += l.est_paise;
      if (istDay(new Date(l.at)) === day) today += l.est_paise;
    }
    for (const r of this.pending.values()) {
      total += r.est_paise;
      if (r.day === day) today += r.est_paise;
    }
    return { today, total };
  }

  /** Reserves the estimate for a call, or returns null when either cap would be exceeded. */
  reserve(usage: Usage): Promise<Reservation | null> {
    return this.mutex.run(async () => {
      const day = istDay(this.now());
      const est = estimateFor(usage);
      const { today, total } = this.sums(day);
      if (today + est > this.dailyCap || total + est > this.totalCap) {
        this.refusedDay = day;
        return null;
      }
      const r: Reservation = { id: this.nextId++, usage, est_paise: est, day };
      this.pending.set(r.id, r);
      return r;
    });
  }

  commit(r: Reservation, provider: string): Promise<void> {
    return this.mutex.run(async () => {
      if (!this.pending.delete(r.id)) return;
      const line: UsageLine = { at: this.now().toISOString(), provider, ...r.usage, est_paise: r.est_paise };
      this.lines.push(line);
      await mkdir(path.dirname(this.file), { recursive: true });
      await appendFile(this.file, `${JSON.stringify(line)}\n`);
      const fh = await open(this.file, 'r');
      try {
        await fh.sync();
      } finally {
        await fh.close();
      }
    });
  }

  release(r: Reservation): void {
    this.pending.delete(r.id);
  }

  totals(): SpendTotals {
    const day = istDay(this.now());
    const { today, total } = this.sums(day);
    const paused = today >= this.dailyCap || total >= this.totalCap || this.refusedDay === day;
    return { today_paise: today, total_paise: total, daily_cap_paise: this.dailyCap, total_cap_paise: this.totalCap, paused };
  }
}
