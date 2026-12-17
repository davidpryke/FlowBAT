// SSH mode against a sibling SiLK container (ubuntu:26.04 + Track C's
// silk-build.sh --analysis-only). Start it with `test/ssh/setup.sh up`, then
//   FLOWBAT_TEST_SSH=1 npm test -w @flowbat/server     (or npm run test:ssh -w @flowbat/server)

import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { Agent, TestEnv } from "./helpers.js";
import { agent, idle, insertMeteorUser, makeEnv } from "./helpers.js";

const ENABLED = process.env.FLOWBAT_TEST_SSH === "1";
const PORT = process.env.FLOWBAT_TEST_SSH_PORT ?? "2522";
const KEY = (process.env.FLOWBAT_TEST_SSH_KEYDIR ?? "/tmp/flowbat-b-ssh") + "/id_ed25519";
const REMOTE_TMP = "/tmp/flowbat-b";
const WINDOW = "--sensor=S0 --start-date=2011/01/25:18 --end-date=2011/01/25:19 --protocol=0-255";

const remote = (cmd: string): string =>
  execFileSync("ssh", ["-o", "StrictHostKeyChecking=no", "-o", "UserKnownHostsFile=/dev/null", "-o", "LogLevel=error", "-i", KEY, "-p", PORT, "silk@127.0.0.1", cmd]).toString();

describe.skipIf(!ENABLED)("SSH mode", () => {
  let env: TestEnv;
  let a: Agent;

  beforeAll(async () => {
    env = await makeEnv("ssh");
    await env.app.flowbat.config.update({
      isSSH: true,
      host: "127.0.0.1",
      port: PORT,
      user: "silk",
      identityFile: KEY,
      siteConfigFile: "/data/silk.conf",
      dataRootdir: "/data",
      dataTempdir: REMOTE_TMP,
    });
    await insertMeteorUser(env, { email: "ssh@example.org", group: "analyst" });
    a = await agent(env, "ssh@example.org");
  });
  afterAll(async () => {
    await env?.close();
  });

  it("check-connection runs rwfilter over ssh", async () => {
    expect((await a.post("/api/check-connection")).json()).toEqual({ ok: true });
  });

  it("runs rwfilter + rwstats remotely with an scp'd IP set and tuple file", async () => {
    const set = (await a.post("/api/ipsets", { name: "Client", contents: "10.0.2.15" })).json();
    const tuple = (await a.post("/api/tuples", { name: "Web", contents: "dPort\n80\n443" })).json();
    const q = (await a.post("/api/queries", {})).json();
    await a.patch(`/api/queries/${q._id}`, {
      $set: {
        interface: "builder",
        startDate: "2011/01/25:18",
        endDateEnabled: true,
        endDate: "2011/01/25:19",
        sipSetEnabled: true,
        sipSet: set._id,
        tupleFileEnabled: true,
        tupleFile: tuple._id,
        tupleFieldsEnabled: true,
        tupleFields: "dPort",
        output: "rwstats",
        rwstatsFields: ["dPort"],
        rwstatsValues: ["Records"],
      },
    });
    await a.post(`/api/queries/${q._id}/execute`);
    await idle(env);
    const done = (await a.get(`/api/queries/${q._id}`)).json();
    expect(done.error).toBe("");
    expect(done.result).toMatch(/dPort/);
    // the cached files live on the SiLK host, not here
    expect(remote(`ls ${REMOTE_TMP}`)).toContain(`${q._id}.rwf`);
    expect(remote(`ls ${REMOTE_TMP}`)).toContain(`${set._id}.rws`);
    expect(remote(`ls ${REMOTE_TMP}`)).toContain(`${tuple._id}.tuple`);
    expect(existsSync(`${REMOTE_TMP}/${q._id}.rwf`)).toBe(false);
  });

  it("rwcut paging and the rwf download over scp", async () => {
    const q = (await a.post("/api/queries", { cmd: WINDOW })).json();
    await a.post(`/api/queries/${q._id}/execute`);
    await idle(env);
    const done = (await a.get(`/api/queries/${q._id}`)).json();
    expect(done.error).toBe("");
    expect(done.result.split("\n")).toHaveLength(11);
    const { url } = (await a.post(`/api/queries/${q._id}/rwf-token`)).json();
    const dl = await a.get(url);
    expect(dl.statusCode).toBe(200);
    expect(dl.rawPayload.subarray(0, 4).toString("hex")).toBe("deadbeef");
  });

  it("a remote error comes back as the query error", async () => {
    const q = (await a.post("/api/queries", { cmd: "--sensor=NOPE --start-date=2011/01/25:18 --protocol=6" })).json();
    await a.post(`/api/queries/${q._id}/execute`);
    await idle(env);
    expect((await a.get(`/api/queries/${q._id}`)).json().error).toMatch(/NOPE/);
  });
});
