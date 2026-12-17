// Port of server/cleanup.coffee (API.md §3.6 "Cleanup"). In 1.5.3 `share.day` was
// undefined, so neither job ever removed anything; this implements the intent.

import { unlink } from "node:fs/promises";
import path from "node:path";

import { CLEANUP, removeRwfCommand } from "@flowbat/core";

import type { Collections } from "../db.js";
import { findConfig } from "../db.js";
import type { Runner } from "../run.js";
import type { DownloadTokens } from "./downloads.js";
import type { QueryService } from "./queries.js";
import { SYSTEM } from "./queries.js";

export class Cleanup {
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly c: Collections,
    private readonly queries: QueryService,
    private readonly run: Runner,
    private readonly downloads: { tokens: DownloadTokens; dir: string },
    private readonly log?: { warn: (obj: unknown, msg?: string) => void },
  ) {}

  start(intervalMs: number = CLEANUP.intervalMs): void {
    this.stop();
    this.timer = setInterval(() => void this.runOnce(), intervalMs);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  async runOnce(now: Date = new Date()): Promise<{ removedQueries: number; removedRwf: number }> {
    const removedQueries = await this.cleanupQuickQueries(now);
    const removedRwf = await this.cleanupCachedQueryResults(now);
    await this.cleanupDownloads(now);
    return { removedQueries, removedRwf };
  }

  /** Quick queries untouched for 7 days and not scheduled are removed. */
  async cleanupQuickQueries(now: Date): Promise<number> {
    const borderline = new Date(now.getTime() - CLEANUP.quickQueryMaxAgeMs);
    const old = await this.c.queries
      .find({ isQuick: true, executingInterval: { $lte: 0 }, updatedAt: { $lt: borderline } }, { projection: { _id: 1 } })
      .toArray();
    let n = 0;
    for (const q of old) {
      try {
        await this.queries.remove(SYSTEM, q._id);
        n++;
      } catch (err) {
        this.log?.warn({ err, queryId: q._id }, "cleanup: could not remove quick query");
      }
    }
    return n;
  }

  /** Cached .rwf files of unscheduled queries untouched for 2 days are removed (rebuilt on demand). */
  async cleanupCachedQueryResults(now: Date): Promise<number> {
    const borderline = new Date(now.getTime() - CLEANUP.cachedResultMaxAgeMs);
    const config = await findConfig(this.c);
    if (!config) return 0;
    const old = await this.c.queries
      .find({ executingInterval: { $lte: 0 }, updatedAt: { $lt: borderline } }, { projection: { _id: 1 } })
      .toArray();
    for (const q of old) {
      const r = await this.run(removeRwfCommand(config, q._id));
      if (r.stderr) this.log?.warn({ queryId: q._id, stderr: r.stderr }, "cleanup: could not remove .rwf");
    }
    return old.length;
  }

  /** Expired /dump tokens: delete their copies (new; the original left them in /tmp). */
  async cleanupDownloads(now: Date): Promise<void> {
    for (const token of this.downloads.tokens.prune(now.getTime())) {
      await unlink(path.join(this.downloads.dir, token + ".rwf")).catch(() => undefined);
    }
  }
}
