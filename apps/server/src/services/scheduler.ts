// Port of server/periodic.execution.coffee (API.md §3.6 "Scheduler").

import { nextSchedulerDelay, periodicExecutionSet } from "@flowbat/core";

import type { Collections } from "../db.js";
import type { QueryService } from "./queries.js";
import { SYSTEM } from "./queries.js";

export interface Timers {
  setTimeout: (fn: () => void, ms: number) => unknown;
  clearTimeout: (handle: unknown) => void;
  now: () => Date;
}

const realTimers: Timers = {
  setTimeout: (fn, ms) => {
    const t = setTimeout(fn, ms);
    t.unref?.();
    return t;
  },
  clearTimeout: (h) => clearTimeout(h as NodeJS.Timeout),
  now: () => new Date(),
};

export class Scheduler {
  private handle: unknown = null;
  private stopped = false;
  private running: Promise<void> | null = null;
  /** The delay of the last armed timer (for tests and logs). */
  lastDelay: number | null = null;

  constructor(
    private readonly c: Collections,
    private readonly queries: QueryService,
    private readonly timers: Timers = realTimers,
    private readonly log?: { error: (obj: unknown, msg?: string) => void },
  ) {}

  /** Run every due query, then re-arm. Concurrent calls share one pass. */
  execute(): Promise<void> {
    if (this.running) return this.running;
    this.running = this.pass().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async pass(): Promise<void> {
    try {
      const now = this.timers.now();
      const due = await this.c.queries.find({ executingAt: { $lte: now } }).toArray();
      for (const q of due) {
        try {
          await this.queries.update(SYSTEM, q._id, { $set: periodicExecutionSet(q, this.timers.now()) }, {
            skipResetSchedule: true,
          });
        } catch (err) {
          this.log?.error({ err, queryId: q._id }, "periodic execution failed");
        }
      }
    } catch (err) {
      this.log?.error({ err }, "scheduler pass failed");
    }
    await this.reset();
  }

  /** Arm the timer for the nearest executingAt (at least 1 s; 30 s when nothing is scheduled). */
  async reset(): Promise<void> {
    if (this.stopped) return;
    let nearest: Date | null = null;
    try {
      const q = await this.c.queries.findOne(
        { executingAt: { $ne: null } },
        { sort: { executingAt: 1 }, projection: { executingAt: 1 } },
      );
      nearest = q?.executingAt ?? null;
    } catch (err) {
      this.log?.error({ err }, "scheduler reset failed");
    }
    if (this.stopped) return;
    if (this.handle !== null) this.timers.clearTimeout(this.handle);
    const delay = nextSchedulerDelay(nearest, this.timers.now());
    this.lastDelay = delay;
    this.handle = this.timers.setTimeout(() => {
      this.handle = null;
      void this.execute();
    }, delay);
  }

  /** Fire-and-forget reset for QueryService. */
  resetSoon = (): void => {
    void this.reset();
  };

  stop(): void {
    this.stopped = true;
    if (this.handle !== null) this.timers.clearTimeout(this.handle);
    this.handle = null;
  }
}
