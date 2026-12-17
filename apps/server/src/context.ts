// The service graph, built once per app.

import { mkdir, writeFile } from "node:fs/promises";

import type { Transporter } from "nodemailer";

import type { Collections } from "./db.js";
import { LiveHub } from "./live.js";
import type { Runner } from "./run.js";
import { Cleanup } from "./services/cleanup.js";
import { ConfigService } from "./services/config.js";
import { DownloadTokens } from "./services/downloads.js";
import { ExecutionService } from "./services/execution.js";
import { MailService } from "./services/mail.js";
import { QueryService } from "./services/queries.js";
import { MongoExecutionRepository } from "./services/repository.js";
import type { Timers } from "./services/scheduler.js";
import { Scheduler } from "./services/scheduler.js";
import { SetService } from "./services/sets.js";
import { UserService } from "./services/users.js";
import type { Settings } from "./settings.js";

export interface Logger {
  info: (obj: unknown, msg?: string) => void;
  warn: (obj: unknown, msg?: string) => void;
  error: (obj: unknown, msg?: string) => void;
  debug: (obj: unknown, msg?: string) => void;
}

export interface Context {
  settings: Settings;
  c: Collections;
  live: LiveHub;
  run: Runner;
  exec: ExecutionService;
  queries: QueryService;
  ipsets: SetService;
  tuples: SetService;
  config: ConfigService;
  users: UserService;
  mail: MailService;
  scheduler: Scheduler;
  cleanup: Cleanup;
  downloads: DownloadTokens;
}

export function createContext(opts: {
  settings: Settings;
  c: Collections;
  run: Runner;
  log: Logger;
  mailTransport?: Transporter | null;
  timers?: Timers;
}): Context {
  const { settings, c, run, log } = opts;
  const live = new LiveHub();
  const downloads = new DownloadTokens();
  const mail = new MailService({ mailUrl: settings.mailUrl, baseUrl: settings.baseUrl }, log, opts.mailTransport);

  // Late-bound references break the QueryService <-> ExecutionService/Scheduler cycles.
  const late: { exec?: ExecutionService; scheduler?: Scheduler } = {};
  const queries = new QueryService({
    c,
    live,
    run,
    exec: () => late.exec!,
    resetSchedule: () => late.scheduler!.resetSoon(),
    log,
  });
  const exec = new ExecutionService({
    repo: new MongoExecutionRepository(c, live),
    run,
    writeFile: (file, data) => writeFile(file, data, { mode: 0o600 }),
    ensureTempdir: async (dir) => {
      await mkdir(dir, { recursive: true, mode: 0o700 });
    },
    createQuery: (userId, fields) => queries.create(userId, fields),
    downloadDir: settings.downloadDir,
    log,
  });
  const scheduler = new Scheduler(c, queries, opts.timers, log);
  late.exec = exec;
  late.scheduler = scheduler;
  const ipsets = new SetService(c, live, "ipsets");
  const tuples = new SetService(c, live, "tuples");
  const config = new ConfigService(c, live, { ipsets, tuples });
  const users = new UserService(c, live, mail, { baseUrl: settings.baseUrl, resetSchedule: () => scheduler.resetSoon() });
  const cleanup = new Cleanup(c, queries, run, { tokens: downloads, dir: settings.downloadDir }, log);
  return { settings, c, live, run, exec, queries, ipsets, tuples, config, users, mail, scheduler, cleanup, downloads };
}
