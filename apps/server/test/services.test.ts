// Service-level tests: execution serialisation (API.md §3.2), scheduler timing,
// cleanup ages, settings.

import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import type { QueryDoc } from "@flowbat/core";
import { applyQueryDefaults, CLEANUP } from "@flowbat/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { RunResult } from "../src/run.js";
import type { ExecutionRepository } from "../src/services/execution.js";
import { ExecutionService } from "../src/services/execution.js";
import type { Timers } from "../src/services/scheduler.js";
import { loadSettings, parseEnvFile, SettingsError } from "../src/settings.js";
import type { TestEnv } from "./helpers.js";
import { insertMeteorUser, makeEnv } from "./helpers.js";

// ------------------------------------------------------------------ ExecutionService

function harness() {
  const config = { _id: "Default", dataTempdir: "/t" };
  const queries = new Map<string, QueryDoc>();
  const writes: Record<string, unknown>[] = [];
  const commands: string[] = [];
  const pending: { cmd: string; resolve: (r: RunResult) => void }[] = [];
  const repo: ExecutionRepository = {
    getConfig: async () => config,
    getQuery: async (id) => structuredClone(queries.get(id) ?? null),
    getProfile: async () => ({ numRecs: 10 }),
    getSet: async () => null,
    updateQuery: async (id, $set) => {
      writes.push($set);
      Object.assign(queries.get(id)!, $set);
    },
    updateSet: async () => undefined,
  };
  const exec = new ExecutionService({
    repo,
    run: (cmd) => {
      commands.push(cmd);
      return new Promise((resolve) => pending.push({ cmd, resolve }));
    },
    writeFile: async () => undefined,
    createQuery: async () => {
      throw new Error("unused");
    },
    downloadDir: "/tmp",
  });
  const q = applyQueryDefaults({ _id: "Q1", cmd: "--proto=6", isInputStale: true, isOutputStale: true }, { userId: "u" });
  queries.set(q._id, q);
  const flush = async (stdout: string) => {
    for (let i = 0; i < 50 && !pending.length; i++) await new Promise((r) => setImmediate(r));
    const p = pending.shift();
    if (!p) throw new Error("no command pending");
    p.resolve({ stdout, stderr: "", code: 0 });
    return p.cmd;
  };
  return { exec, queries, writes, commands, flush, pending, q };
}

describe("ExecutionService serialisation", () => {
  it("one run in flight; a load() during it only marks it pending", async () => {
    const h = harness();
    const done = h.exec.load(h.q);
    void h.exec.load(h.q);
    void h.exec.load(h.q);
    expect(await h.flush("")).toMatch(/^rwfilter/);
    expect(await h.flush("out1")).toMatch(/^rwcut/);
    await done;
    // pending re-read found the query fresh: no second run
    expect(h.commands).toHaveLength(2);
    expect(h.writes).toEqual([{ result: "out1", error: "", code: 0, isInputStale: false, isOutputStale: false }]);
  });

  it("discards the result of a run made obsolete by an execution-relevant update, then re-runs", async () => {
    const h = harness();
    const done = h.exec.load(h.q);
    await h.flush(""); // rwfilter
    // the user changes the output while rwcut runs
    h.exec.bumpVersion("Q1");
    Object.assign(h.queries.get("Q1")!, { startRecNum: 11, isOutputStale: true });
    void h.exec.load(h.queries.get("Q1")!);
    await h.flush("stale page 1");
    // second run: input still stale (never cleared), so rwfilter + rwcut again
    expect(await h.flush("")).toMatch(/^rwfilter/);
    expect(await h.flush("page 2")).toMatch(/--start-rec-num=11/);
    await done;
    expect(h.writes).toEqual([{ result: "page 2", error: "", code: 0, isInputStale: false, isOutputStale: false }]);
    expect(h.exec.isRunning("Q1")).toBe(false);
  });

  it("retries an 'Error opening file' output only once", async () => {
    const h = harness();
    h.queries.get("Q1")!.isInputStale = false;
    const p = h.exec.load({ ...h.q, isInputStale: false });
    const results: RunResult[] = [];
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 50 && !h.pending.length; j++) await new Promise((r) => setImmediate(r));
      const next = h.pending.shift()!;
      const r = next.cmd.startsWith("rwcut") ? { stdout: "", stderr: "rwcut: Error opening file x", code: 1 } : { stdout: "", stderr: "", code: 0 };
      results.push(r);
      next.resolve(r);
    }
    await p;
    expect(h.commands.map((c) => c.split(" ")[0])).toEqual(["rwcut", "rwfilter", "rwcut"]);
    expect(h.writes[0]).toMatchObject({ error: "rwcut: Error opening file x", code: 1, isOutputStale: false });
  });
});

// ------------------------------------------------------------------ Scheduler + Cleanup (real Mongo)

describe("Scheduler and Cleanup", () => {
  let env: TestEnv;
  let now = new Date("2026-01-01T00:00:00Z");
  const armed: { fn: () => void; ms: number }[] = [];
  const timers: Timers = {
    setTimeout: (fn, ms) => {
      armed.push({ fn, ms });
      return armed.length;
    },
    clearTimeout: () => undefined,
    now: () => now,
  };

  beforeAll(async () => {
    env = await makeEnv("services", { schedulerTimers: timers, run: async () => ({ stdout: "", stderr: "", code: 0 }) });
    await insertMeteorUser(env, { email: "s@example.org", group: "analyst", _id: "SchedUser" });
  });
  afterAll(async () => {
    await env?.close();
  });

  it("idles at 30 s, arms for the nearest executingAt (min 1 s), and runs due queries", async () => {
    const { scheduler, queries, c } = env.app.flowbat;
    await scheduler.reset();
    expect(scheduler.lastDelay).toBe(30000);

    const q = await queries.create("SchedUser", { cmd: "--proto=6" });
    await queries.update("SchedUser", q._id, { $set: { executingInterval: 60000 } });
    await new Promise((r) => setTimeout(r, 50)); // resetSoon is fire-and-forget
    const stored = await c.queries.findOne({ _id: q._id });
    const delay = stored!.executingAt!.getTime() - now.getTime();
    expect(scheduler.lastDelay).toBeLessThanOrEqual(Math.max(1000, delay));

    // time passes: the query is due
    now = new Date(stored!.executingAt!.getTime() + 10);
    await scheduler.execute();
    await env.app.flowbat.exec.whenIdle();
    const ran = await c.queries.findOne({ _id: q._id });
    expect(ran!.executingAt!.getTime()).toBe(now.getTime() + 60000);
    expect(ran!.isOutputStale).toBe(false); // ran and stored the result
    expect(scheduler.lastDelay).toBe(60000);

    // executingAt in the past never arms below 1 s
    await c.queries.updateOne({ _id: q._id }, { $set: { executingAt: new Date(now.getTime() - 5000) } });
    await scheduler.reset();
    expect(scheduler.lastDelay).toBe(1000);
    await queries.update("SchedUser", q._id, { $set: { executingInterval: 0 } });
  });

  it("cleanup removes old quick queries and old cached results only", async () => {
    const { queries, cleanup, c } = env.app.flowbat;
    const real = new Date();
    const old = new Date(real.getTime() - CLEANUP.quickQueryMaxAgeMs - 1000);
    const quickOld = await queries.create("SchedUser", { isQuick: true });
    const quickNew = await queries.create("SchedUser", { isQuick: true });
    const quickScheduled = await queries.create("SchedUser", { isQuick: true, executingInterval: 60000 });
    const saved = await queries.create("SchedUser", {});
    await c.queries.updateMany({ _id: { $in: [quickOld._id, quickScheduled._id, saved._id] } }, { $set: { updatedAt: old } });
    await c.users.updateOne({ _id: "SchedUser" }, { $addToSet: { "profile.dashboardQueryIds": quickOld._id } });
    const r = await cleanup.runOnce(real);
    expect(r.removedQueries).toBe(1);
    expect(await c.queries.findOne({ _id: quickOld._id })).toBeNull();
    expect(await c.queries.findOne({ _id: quickNew._id })).not.toBeNull();
    expect(await c.queries.findOne({ _id: quickScheduled._id })).not.toBeNull();
    expect(await c.queries.findOne({ _id: saved._id })).not.toBeNull();
    expect(r.removedRwf).toBeGreaterThanOrEqual(1); // `saved` is older than 2 days
    expect((await c.users.findOne({ _id: "SchedUser" }))!.profile.dashboardQueryIds).not.toContain(quickOld._id);
  });
});

// ------------------------------------------------------------------ settings

describe("settings", () => {
  it("parses an EnvironmentFile and lets the environment win", () => {
    expect(parseEnvFile("# c\nA=1\nexport B='two words'\nC=\"x=y\"\n bad line\n")).toEqual({ A: "1", B: "two words", C: "x=y" });
    const file = path.join(tmpdir(), "flowbat-b-test.env");
    writeFileSync(file, "SESSION_SECRET=" + "s".repeat(32) + "\nPORT=1900\nBASE_URL=https://flowbat.example.org/\n");
    const s = loadSettings({ PORT: "3100" }, file);
    expect(s).toMatchObject({ port: 3100, host: "127.0.0.1", baseUrl: "https://flowbat.example.org", downloadDir: "/tmp", sshIdentity: "/etc/flowbat/identity" });
    expect(() => loadSettings({ SESSION_SECRET: "short" }, "")).toThrow(SettingsError);
  });
});
