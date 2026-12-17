// End-to-end against real SiLK 3.24 and the sample repository in /data
// (sensor S0, 2011/01/25 18:52-18:57 UTC, 1241 records).

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

import { buildCsv } from "@flowbat/core";
import type { LiveServerMessage } from "@flowbat/core/api";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import WebSocket from "ws";

import type { Agent, TestEnv } from "./helpers.js";
import { agent, idle, insertMeteorUser, makeEnv, SILK_CONFIG } from "./helpers.js";

const WINDOW = "--sensor=S0 --start-date=2011/01/25:18 --end-date=2011/01/25:19 --protocol=0-255";
const TOTAL = 1241;

let env: TestEnv;
let a: Agent;
let other: Agent;

const waitFor = async <T>(fn: () => Promise<T | undefined | null | false>, ms = 15000): Promise<T> => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error("timed out");
    await new Promise((r) => setTimeout(r, 100));
  }
};

async function runQuery(fields: Record<string, unknown>): Promise<Record<string, any>> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const q = (await a.post("/api/queries", {})).json();
  const r = await a.patch(`/api/queries/${q._id}`, { $set: fields });
  expect(r.statusCode).toBe(200);
  await a.post(`/api/queries/${q._id}/execute`);
  await idle(env);
  return (await a.get(`/api/queries/${q._id}`)).json();
}

beforeAll(async () => {
  env = await makeEnv("silk", { background: true });
  await env.app.flowbat.config.update({ ...SILK_CONFIG });
  await env.app.flowbat.config.completeSetup();
  await insertMeteorUser(env, { email: "analyst@example.org", group: "analyst" });
  await insertMeteorUser(env, { email: "other@example.org", group: "analyst" });
  a = await agent(env, "analyst@example.org");
  other = await agent(env, "other@example.org");
});
afterAll(async () => {
  await env?.close();
});

describe("SiLK execution", () => {
  it("rwcut (cmd mode) pages through the records", async () => {
    const q = await runQuery({ cmd: WINDOW, fields: ["sIP", "dIP", "sTime"], fieldsOrder: ["sIP", "dIP", "sTime"] });
    expect(q.error).toBe("");
    const lines = q.result.split("\n");
    expect(lines[0]).toMatch(/sIP\s*\|\s*dIP\s*\|\s*sTime/);
    expect(lines).toHaveLength(11); // header + numRecs 10
    expect(existsSync(`${SILK_CONFIG.dataTempdir}/${q._id}.rwf`)).toBe(true);
    // page 2 reuses the cached .rwf: only the output stage runs
    const p2 = (await a.patch(`/api/queries/${q._id}`, { $set: { startRecNum: 11 } })).json();
    expect(p2.isOutputStale).toBe(true);
    await idle(env);
    const after = (await a.get(`/api/queries/${q._id}`)).json();
    expect(after.result.split("\n")).toHaveLength(11);
    expect(after.result).not.toBe(q.result);
    expect((await a.get(`/api/queries/${q._id}/preview`)).json().outputCommand).toContain("--start-rec-num=11");
  });

  it("builder mode with an IP set and a tuple file (rwsetbuild, tuple file rebuild)", async () => {
    const set = (await a.post("/api/ipsets", { name: "Client", contents: "10.0.2.15\n" })).json();
    const tuple = (await a.post("/api/tuples", { name: "Ports", contents: "dPort\n80\n443\n" })).json();
    const q = await runQuery({
      interface: "builder",
      startDate: "2011/01/25:18",
      endDateEnabled: true,
      endDate: "2011/01/25:19",
      sensorEnabled: true,
      sensor: "S0",
      sipSetEnabled: true,
      sipSet: set._id,
      tupleFileEnabled: true,
      tupleFile: tuple._id,
      tupleFieldsEnabled: true,
      tupleFields: "dPort",
      output: "rwstats",
      rwstatsFields: ["dPort"],
      rwstatsValues: ["Records"],
      rwstatsCountModeValue: "5",
    });
    expect(q.error).toBe("");
    expect(q.result).toMatch(/dPort/);
    const ports = q.result.split("\n").slice(3).map((l: string) => l.split("|")[0]!.trim());
    expect(ports.length).toBeGreaterThan(0);
    for (const p of ports) expect(["80", "443"]).toContain(p);
    expect((await a.get(`/api/ipsets/${set._id}`)).json().isOutputStale).toBe(false);
    expect((await a.get(`/api/tuples/${tuple._id}`)).json().isOutputStale).toBe(false);
    expect(existsSync(`${SILK_CONFIG.dataTempdir}/${set._id}.rws`)).toBe(true);
  });

  it("rwstats (cmd mode)", async () => {
    const q = await runQuery({ cmd: WINDOW, output: "rwstats", rwstatsCmd: "--fields=protocol --values=records --count=3" });
    expect(q.error).toBe("");
    expect(q.result).toMatch(/INPUT: 1241 Records/);
    const rows = q.result.split("\n").slice(2);
    expect(rows[0]).toMatch(/pro/);
    expect(rows.slice(1).reduce((n: number, l: string) => n + Number(l.split("|")[1]), 0)).toBe(TOTAL);
  });

  it("rwcount (cmd mode) adds up to every record", async () => {
    const q = await runQuery({ cmd: WINDOW, output: "rwcount", rwcountCmd: "--bin-size=60" });
    expect(q.result.split("\n")).toHaveLength(6);
    expect(q.error).toBe("");
    const rows = q.result.split("\n").filter(Boolean);
    expect(rows.length).toBeGreaterThan(3);
    const sum = rows.reduce((n: number, l: string) => n + Number(l.split("|")[1]), 0);
    expect(Math.round(sum)).toBe(TOTAL);
  });

  it("a SiLK error is stored on the query", async () => {
    const q = await runQuery({ cmd: "--sensor=NOPE --start-date=2011/01/25:18" });
    expect(q.error).toMatch(/NOPE/);
    expect(q.code).not.toBe(0);
    expect(q.isOutputStale).toBe(false);
  });

  it("re-runs rwfilter once when the cached .rwf was cleaned up", async () => {
    const q = await runQuery({ cmd: WINDOW });
    execFileSync("rm", ["-f", `${SILK_CONFIG.dataTempdir}/${q._id}.rwf`]);
    await a.patch(`/api/queries/${q._id}`, { $set: { startRecNum: 2 } });
    await idle(env);
    const after = (await a.get(`/api/queries/${q._id}`)).json();
    expect(after.error).toBe("");
    expect(after.result.split("\n")).toHaveLength(11);
  });
});

describe("exports", () => {
  it("CSV export returns every row (no numRecs limit) without writing the query", async () => {
    const q = await runQuery({ cmd: WINDOW, fields: ["sIP", "dPort"], fieldsOrder: ["sIP", "dPort"] });
    const r = await a.post(`/api/queries/${q._id}/csv`);
    expect(r.statusCode).toBe(200);
    const { output, result } = r.json();
    expect(output).toBe("rwcut");
    const csv = buildCsv(output, result);
    expect(csv.split("\n")).toHaveLength(TOTAL + 1);
    expect(csv.split("\n")[0]).toBe("sIP,dPort");
    expect((await a.get(`/api/queries/${q._id}`)).json().result).toBe(q.result);
    expect((await other.post(`/api/queries/${q._id}/csv`)).statusCode).toBe(404);
  });

  it("a CSV error is 502 execution_failed with stderr", async () => {
    const q = (await a.post("/api/queries", { cmd: "--sensor=NOPE --start-date=2011/01/25:18", isInputStale: true })).json();
    const r = await a.post(`/api/queries/${q._id}/csv`);
    expect(r.statusCode).toBe(502);
    expect(r.json()).toMatchObject({ code: "execution_failed" });
    expect(r.json().message).toMatch(/NOPE/);
  });

  it("rwf download: token, owner-only /dump, octet-stream", async () => {
    const q = await runQuery({ cmd: WINDOW });
    execFileSync("rm", ["-f", `${SILK_CONFIG.dataTempdir}/${q._id}.rwf`]); // also exercises the rebuild
    const r = await a.post(`/api/queries/${q._id}/rwf-token`);
    expect(r.statusCode).toBe(200);
    const { token, url } = r.json();
    expect(url).toBe("/dump/" + token);
    const dl = await a.get(url);
    expect(dl.statusCode).toBe(200);
    expect(dl.headers["content-type"]).toBe("application/octet-stream");
    expect(dl.headers["content-disposition"]).toBe(`attachment; filename="${token}.rwf"`);
    expect(dl.rawPayload.subarray(0, 4).toString("hex")).toBe("dead beef".replace(" ", ""));
    expect(dl.rawPayload.length).toBe(readFileSync(`${env.downloadDir}/${token}.rwf`).length);
    // the downloaded file is a valid SiLK file with every record
    const count = execFileSync("sh", ["-c", `rwfileinfo --fields=count-records --no-titles ${env.downloadDir}/${token}.rwf`]).toString();
    expect(count).toMatch(/1241/);
    expect((await other.get(url)).statusCode).toBe(404);
    expect((await a.get("/dump/../../etc/passwd")).statusCode).toBe(404);
    expect((await a.get("/dump/AAAAAAAAAAAAAAAAA")).statusCode).toBe(404);
    const anon = await agent(env);
    expect((await anon.get(url)).statusCode).toBe(401);
  });

  it("check-connection runs rwfilter and reports failures", async () => {
    expect((await a.post("/api/check-connection")).json()).toEqual({ ok: true });
    await env.app.flowbat.c.configs.updateOne({}, { $set: { dataRootdir: "/nonexistent" } });
    const r = await a.post("/api/check-connection");
    expect(r.statusCode).toBe(502);
    expect(r.json().code).toBe("execution_failed");
    await env.app.flowbat.c.configs.updateOne({}, { $set: { dataRootdir: SILK_CONFIG.dataRootdir } });
  });
});

describe("periodic execution and live updates", () => {
  it("pushes hello, own changes (not other users') and pong over /api/live; the scheduler re-runs a query", async () => {
    const address = await env.app.listen({ port: 0, host: "127.0.0.1" });
    const wsUrl = address.replace(/^http/, "ws") + "/api/live";
    const open = (ag: Agent): Promise<{ ws: WebSocket; messages: LiveServerMessage[] }> =>
      new Promise((resolve, reject) => {
        const ws = new WebSocket(wsUrl, { headers: { cookie: ag.cookieHeader } });
        const messages: LiveServerMessage[] = [];
        ws.on("message", (d) => messages.push(JSON.parse(String(d)) as LiveServerMessage));
        ws.once("open", () => resolve({ ws, messages }));
        ws.once("error", reject);
      });
    const mine = await open(a);
    const theirs = await open(other);
    await waitFor(async () => mine.messages.length > 0);
    expect(mine.messages[0]).toMatchObject({ type: "hello" });

    const q = (await a.post("/api/queries", {})).json();
    await a.patch(`/api/queries/${q._id}`, { $set: { cmd: WINDOW } }); // input-only change: does not run
    const t0 = Date.now();
    await a.patch(`/api/queries/${q._id}`, { $set: { executingInterval: 1500 } });

    // The scheduler runs it about 1.5 s later; the result arrives over the socket.
    const done = await waitFor(async () =>
      mine.messages.find(
        (m) => m.type === "changed" && m.collection === "queries" && m.id === q._id && m.doc && (m.doc as { result: string }).result.startsWith("sIP"),
      ),
    );
    expect(Date.now() - t0).toBeGreaterThan(1000);
    expect(done).toMatchObject({ type: "changed", collection: "queries" });
    const first = (await a.get(`/api/queries/${q._id}`)).json();
    expect(new Date(first.executingAt).getTime()).toBeGreaterThan(Date.now() - 1000);
    // and again on the next interval
    await waitFor(async () => {
      const cur = (await a.get(`/api/queries/${q._id}`)).json();
      return cur.executingAt !== first.executingAt && !cur.isOutputStale && cur;
    });
    await a.patch(`/api/queries/${q._id}`, { $set: { executingInterval: 0 } });
    await idle(env);

    // a "running" spinner state was pushed (isOutputStale true) before the result
    const states = mine.messages
      .flatMap((m) => (m.type === "changed" && m.id === q._id && m.doc ? [m.doc as { isOutputStale: boolean }] : []))
      .map((d) => d.isOutputStale);
    expect(states).toContain(true);
    expect(theirs.messages.some((m) => m.type === "changed" && m.id === q._id)).toBe(false);

    mine.ws.send(JSON.stringify({ type: "ping", id: "p1" }));
    await waitFor(async () => mine.messages.find((m) => m.type === "pong" && m.id === "p1"));

    // removal is pushed as doc:null; logout closes the socket with 4401
    await a.del(`/api/queries/${q._id}`);
    await waitFor(async () => mine.messages.find((m) => m.type === "changed" && m.id === q._id && m.doc === null));
    const closed = new Promise<number>((r) => mine.ws.once("close", (code) => r(code)));
    const b = await agent(env);
    b.cookies.clear();
    for (const [k, v] of a.cookies) b.cookies.set(k, v);
    b.csrf = a.csrf;
    await b.post("/api/auth/logout");
    expect(await closed).toBe(4401);

    // no session: accepted, then closed with 4401
    const anon = new WebSocket(wsUrl);
    expect(await new Promise<number>((r) => anon.once("close", (code) => r(code)))).toBe(4401);
    theirs.ws.close();
    a = await agent(env, "analyst@example.org");
  });
});

describe("SiLK temp dir", () => {
  it("is created in local mode when missing (migrated config, PrivateTmp)", async () => {
    const missing = `${SILK_CONFIG.dataTempdir}-missing-${process.pid}`;
    execFileSync("rm", ["-rf", missing]);
    await env.app.flowbat.config.update({ dataTempdir: missing });
    try {
      const q = await runQuery({ cmd: WINDOW, fields: ["sIP"], fieldsOrder: ["sIP"] });
      expect(q.error).toBe("");
      expect(q.result.split("\n")).toHaveLength(11);
      expect(existsSync(`${missing}/${q._id}.rwf`)).toBe(true);
      expect(execFileSync("stat", ["-c", "%a", missing]).toString().trim()).toBe("700");
    } finally {
      await env.app.flowbat.config.update({ dataTempdir: SILK_CONFIG.dataTempdir });
      execFileSync("rm", ["-rf", missing]);
    }
  });

  it("rebuilds an IP set / tuple file whose file is gone although the database calls it fresh", async () => {
    const set = (await a.post("/api/ipsets", { name: "Gone", contents: "10.0.2.15\n" })).json();
    const tuple = (await a.post("/api/tuples", { name: "Gone too", contents: "dPort\n80\n443\n" })).json();
    const fields = {
      interface: "builder",
      startDate: "2011/01/25:18",
      endDateEnabled: true,
      endDate: "2011/01/25:19",
      sensorEnabled: true,
      sensor: "S0",
      sipSetEnabled: true,
      sipSet: set._id,
      tupleFileEnabled: true,
      tupleFile: tuple._id,
      tupleFieldsEnabled: true,
      tupleFields: "dPort",
      fields: ["sIP", "dPort"],
      fieldsOrder: ["sIP", "dPort"],
    };
    expect((await runQuery(fields)).error).toBe("");
    // as after a migration or a reboot (PrivateTmp): the sets are "fresh" but their files are gone
    for (const f of [`${set._id}.rws`, `${tuple._id}.tuple`]) execFileSync("rm", ["-f", `${SILK_CONFIG.dataTempdir}/${f}`]);
    expect((await env.app.flowbat.c.ipsets.findOne({ _id: set._id }))?.isOutputStale).toBe(false);
    const q = await runQuery(fields);
    expect(q.error).toBe("");
    expect(q.result.split("\n").length).toBeGreaterThan(1);
    expect(existsSync(`${SILK_CONFIG.dataTempdir}/${set._id}.rws`)).toBe(true);
    expect(existsSync(`${SILK_CONFIG.dataTempdir}/${tuple._id}.tuple`)).toBe(true);
  });
});
