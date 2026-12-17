// Every endpoint against a real MongoDB: auth, CSRF, setup, ownership, admin checks.

import { ENDPOINTS } from "@flowbat/core/api";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { Agent, TestEnv } from "./helpers.js";
import { agent, idle, insertMeteorUser, makeEnv, PASSWORD, SILK_CONFIG } from "./helpers.js";

let env: TestEnv;
let admin: Agent;
let analyst: Agent;
let adminId: string;
let analystId: string;

beforeAll(async () => {
  env = await makeEnv("api");
});
afterAll(async () => {
  await env?.close();
});

describe("route table", () => {
  it("registers every ENDPOINTS entry", () => {
    for (const key of ENDPOINTS) {
      const [method, url] = key.split(" ") as [string, string];
      expect(env.app.hasRoute({ method: method as "GET", url }), key).toBe(true);
    }
  });

  it("answers /api/health and JSON 404s", async () => {
    const a = await agent(env);
    expect((await a.get("/api/health")).json()).toMatchObject({ ok: true });
    const r = await a.get("/api/nope");
    expect(r.statusCode).toBe(404);
    expect(r.json()).toEqual({ statusCode: 404, code: "not_found", message: "Route not found" });
  });
});

describe("first-run setup", () => {
  it("reports incomplete setup with no users", async () => {
    const a = await agent(env);
    expect((await a.get("/api/setup/status")).json()).toEqual({ isSetupComplete: false, hasUsers: false });
    expect((await a.get("/api/auth/me")).json()).toEqual({ user: null });
  });

  it("requires the CSRF token", async () => {
    const a = await agent(env);
    const r = await a.request("POST", "/api/setup/admin", { email: "a@x.org", name: "A", password: "pw1234" }, { csrf: false });
    expect(r.statusCode).toBe(403);
    expect(r.json().code).toBe("forbidden");
    const bad = await a.request("POST", "/api/setup/admin", {}, { headers: { "x-csrf-token": "garbage" }, csrf: false });
    expect(bad.statusCode).toBe(403);
  });

  it("validates the body with zod", async () => {
    const a = await agent(env);
    const r = await a.post("/api/setup/admin", { email: "not-an-email", name: "A", password: "pw" });
    expect(r.statusCode).toBe(400);
    const body = r.json();
    expect(body.code).toBe("validation");
    expect(body.details.map((d: { path: string[] }) => d.path[0])).toEqual(expect.arrayContaining(["email", "password"]));
  });

  it("creates the first admin, logs in, then refuses a second one", async () => {
    admin = await agent(env);
    const r = await admin.post("/api/setup/admin", { email: "Admin@Example.org", name: "Ada Admin", password: PASSWORD });
    expect(r.statusCode).toBe(200);
    const user = r.json().user;
    expect(user).toMatchObject({ group: "admin", emails: [{ address: "admin@example.org", verified: false }] });
    expect(user.profile).toMatchObject({ name: "Ada Admin", initials: "AA", numRecs: 10, dashboardQueryIds: [] });
    expect(user.services).toBeUndefined();
    adminId = user._id;
    expect((await admin.get("/api/auth/me")).json().user._id).toBe(adminId);
    // stored in the Meteor shape
    const doc = await env.client.db().collection("users").findOne({ _id: adminId as never });
    expect(doc?.services?.password?.bcrypt).toMatch(/^\$2[aby]\$10\$/);
    // new-user e-mail rendered from the handlebars templates (not delivered: no MAIL_URL)
    const mail = env.app.flowbat.mail.outbox.at(-1)!;
    expect(mail).toMatchObject({ to: "admin@example.org", subject: "You have been registered on flowbat.com", delivered: false });
    expect(mail.html).toContain("Hey Ada Admin,");
    expect(mail.html).toContain(`Your password: ${PASSWORD}`);
    expect(mail.html).toContain('href="http://flowbat.test"');
    expect(mail.from).toBe('"Postman (FlowBAT)" <herald@flowbat.test>');

    const again = await (await agent(env)).post("/api/setup/admin", { email: "b@x.org", name: "B", password: PASSWORD });
    expect(again.statusCode).toBe(409);
    expect((await admin.get("/api/setup/status")).json()).toEqual({ isSetupComplete: false, hasUsers: true });
  });

  it("lets the admin save the config and complete setup once", async () => {
    const bad = await admin.patch("/api/config", { host: "bad host;id", isSSH: true });
    expect(bad.statusCode).toBe(400);
    const r = await admin.patch("/api/config", SILK_CONFIG);
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ _id: "Default", ...SILK_CONFIG, isSetupComplete: false });
    expect((await admin.post("/api/check-connection")).json()).toEqual({ ok: true });
    expect((await admin.post("/api/setup/complete")).json()).toEqual({ isSetupComplete: true, hasUsers: true });
    expect((await admin.post("/api/setup/complete")).statusCode).toBe(409);
    const late = await admin.patch("/api/config", { isSetupComplete: false });
    expect(late.statusCode).toBe(400);
    expect((await admin.post("/api/setup/admin", { email: "c@x.org", name: "C", password: PASSWORD })).statusCode).toBe(409);
    await idle(env);
  });
});

describe("auth", () => {
  it("logs in a user created the Meteor way ($2a$ bcrypt of sha256hex), case-insensitively", async () => {
    const meteor = await insertMeteorUser(env, { email: "chrissanders@example.org", name: "Chris Sanders", group: "analyst", _id: "ChrisSanders" });
    const a = await agent(env);
    const r = await a.post("/api/auth/login", { email: "ChrisSanders@Example.org", password: PASSWORD });
    expect(r.statusCode).toBe(200);
    expect(r.json().user).toMatchObject({ _id: "ChrisSanders", group: "analyst" });
    expect(a.cookies.has("flowbat.sid")).toBe(true);
    const sid = r.headers["set-cookie"] as string | string[];
    expect(String(sid)).toMatch(/flowbat\.sid=.*HttpOnly/i);
    expect(String(sid)).toMatch(/SameSite=Lax/i);
    expect(meteor.services?.password?.bcrypt).toMatch(/^\$2a\$/);
  });

  it("rejects bad passwords and unknown e-mails the same way", async () => {
    const a = await agent(env);
    const r1 = await a.post("/api/auth/login", { email: "chrissanders@example.org", password: "wrong" });
    const r2 = await a.post("/api/auth/login", { email: "nobody@example.org", password: "wrong" });
    expect(r1.statusCode).toBe(401);
    expect(r1.json()).toEqual({ statusCode: 401, code: "unauthorized", message: "Incorrect email or password" });
    expect(r2.json()).toEqual(r1.json());
  });

  it("logs out (204) and the session stops working", async () => {
    const a = await agent(env, "chrissanders@example.org");
    expect((await a.get("/api/queries")).statusCode).toBe(200);
    expect((await a.post("/api/auth/logout")).statusCode).toBe(204);
    expect((await a.get("/api/queries")).statusCode).toBe(401);
    expect((await a.get("/api/auth/me")).json()).toEqual({ user: null });
  });

  it("a stolen session cookie stops working after logout", async () => {
    const a = await agent(env, "chrissanders@example.org");
    const stolen = a.cookieHeader;
    await a.post("/api/auth/logout");
    const r = await env.app.inject({ method: "GET", url: "/api/queries", headers: { cookie: stolen } });
    expect(r.statusCode).toBe(401);
  });

  it("forgot/reset password with Meteor's token shape and expiry", async () => {
    const a = await agent(env);
    expect((await a.post("/api/auth/forgot-password", { email: "nobody@example.org" })).statusCode).toBe(204);
    expect((await a.post("/api/auth/forgot-password", { email: "chrissanders@example.org" })).statusCode).toBe(204);
    const users = env.client.db().collection("users");
    const doc = await users.findOne({ _id: "ChrisSanders" as never });
    const reset = doc!.services.password.reset;
    expect(reset).toMatchObject({ email: "chrissanders@example.org", reason: "reset" });
    expect(reset.token).toHaveLength(43);
    expect(env.app.flowbat.mail.outbox.at(-1)!.html).toContain(`http://flowbat.test/reset-password/${reset.token}`);

    const bad = await a.post("/api/auth/reset-password", { token: "nope", password: "newpass" });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().message).toBe("Request is expired, try again.");

    // expired token
    await users.updateOne({ _id: "ChrisSanders" as never }, { $set: { "services.password.reset.when": new Date(Date.now() - 4 * 86400000) } });
    expect((await a.post("/api/auth/reset-password", { token: reset.token, password: "newpass" })).statusCode).toBe(400);
    await users.updateOne({ _id: "ChrisSanders" as never }, { $set: { "services.password.reset.when": new Date() } });

    const ok = await a.post("/api/auth/reset-password", { token: reset.token, password: "newpass" });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().user._id).toBe("ChrisSanders");
    expect((await a.get("/api/auth/me")).json().user._id).toBe("ChrisSanders");
    await (await agent(env)).login("chrissanders@example.org", "newpass");
    // back to the standard password for the other tests
    await users.updateOne({ _id: "ChrisSanders" as never }, { $set: { "services.password.bcrypt": (await users.findOne({ _id: adminId as never }))!.services.password.bcrypt } });
    expect((await users.findOne({ _id: "ChrisSanders" as never }))!.services.password.reset).toBeUndefined();
  });
});

describe("users (admin)", () => {
  it("creates an analyst; 409 on duplicate e-mail", async () => {
    const r = await admin.post("/api/users", { email: "ann@example.org", name: "Ann Analyst", password: PASSWORD, group: "analyst" });
    expect(r.statusCode).toBe(200);
    analystId = r.json()._id;
    expect((await admin.post("/api/users", { email: "ANN@example.org", name: "X", password: PASSWORD, group: "analyst" })).statusCode).toBe(409);
    analyst = await agent(env, "ann@example.org");
  });

  it("analysts get 403 on every admin endpoint", async () => {
    for (const [m, u, b] of [
      ["GET", "/api/users"],
      ["POST", "/api/users", { email: "z@x.org", name: "Z", password: PASSWORD, group: "admin" }],
      ["GET", `/api/users/${adminId}`],
      ["PATCH", `/api/users/${adminId}`, { name: "Hacked" }],
      ["DELETE", `/api/users/${adminId}`],
      ["GET", "/api/config"],
      ["PATCH", "/api/config", { dataRootdir: "/" }],
      ["POST", "/api/setup/complete"],
    ] as const) {
      const r = await analyst.request(m, u, b);
      expect(r.statusCode, `${m} ${u}`).toBe(403);
      expect(r.json().code).toBe("forbidden");
    }
  });

  it("anonymous requests get 401", async () => {
    const anon = await agent(env);
    for (const u of ["/api/queries", "/api/ipsets", "/api/tuples", "/api/users", "/api/config"]) {
      expect((await anon.get(u)).statusCode, u).toBe(401);
    }
  });

  it("lists, reads and edits users; an admin cannot change their own group or e-mail", async () => {
    const list = (await admin.get("/api/users")).json();
    expect(list.map((u: { _id: string }) => u._id)).toEqual(expect.arrayContaining([adminId, analystId, "ChrisSanders"]));
    expect(list.every((u: Record<string, unknown>) => !("services" in u))).toBe(true);
    expect((await admin.get(`/api/users/${analystId}`)).json().emails[0].address).toBe("ann@example.org");
    expect((await admin.get("/api/users/does-not-exist")).statusCode).toBe(404);
    const r = await admin.patch(`/api/users/${analystId}`, { name: "Annie Analyst", email: "annie@example.org" });
    expect(r.json()).toMatchObject({ profile: { name: "Annie Analyst", initials: "AA" }, emails: [{ address: "annie@example.org" }] });
    expect((await admin.patch(`/api/users/${analystId}`, { email: "chrissanders@example.org" })).statusCode).toBe(409);
    expect((await admin.patch(`/api/users/${adminId}`, { group: "analyst" })).statusCode).toBe(403);
    expect((await admin.patch(`/api/users/${adminId}`, { email: "new@example.org" })).statusCode).toBe(403);
    expect((await admin.patch(`/api/users/${adminId}`, { name: "Ada A. Admin" })).statusCode).toBe(200);
    expect((await admin.del(`/api/users/${adminId}`)).statusCode).toBe(403);
  });

  it("password changes: self needs currentPassword, admin can reset others, others are forbidden", async () => {
    expect((await analyst.post(`/api/users/${analystId}/password`, { password: "abcd" })).statusCode).toBe(400);
    const wrong = await analyst.post(`/api/users/${analystId}/password`, { password: "abcd", currentPassword: "nope" });
    expect(wrong.json()).toMatchObject({ code: "validation", details: [{ path: ["currentPassword"] }] });
    expect((await analyst.post(`/api/users/${analystId}/password`, { password: "abcd", currentPassword: PASSWORD })).statusCode).toBe(204);
    expect((await analyst.get("/api/queries")).statusCode).toBe(200); // own session survives
    expect((await analyst.post(`/api/users/${adminId}/password`, { password: "abcd" })).statusCode).toBe(403);
    expect((await admin.post(`/api/users/${analystId}/password`, { password: PASSWORD })).statusCode).toBe(204);
    expect((await analyst.get("/api/queries")).statusCode).toBe(401); // admin reset logs the user out
    analyst = await agent(env, "annie@example.org");
  });

  it("a user without a group can only use their profile", async () => {
    await insertMeteorUser(env, { email: "nogroup@example.org" });
    const a = await agent(env, "nogroup@example.org");
    expect((await a.get("/api/queries")).statusCode).toBe(403);
    expect((await a.patch("/api/auth/me/profile", { numRecs: 25 })).json().user.profile.numRecs).toBe(25);
  });
});

describe("queries", () => {
  let qid: string;

  it("creates with defaults and numbered names, never executing", async () => {
    const r1 = await analyst.post("/api/queries", {});
    expect(r1.statusCode).toBe(200);
    const q = r1.json();
    qid = q._id;
    expect(q).toMatchObject({ name: "New query", interface: "cmd", output: "rwcut", ownerId: analystId, isOutputStale: false, executingAt: null });
    expect(q._id).toMatch(/^[23456789A-HJ-NP-Za-km-z]{17}$/);
    expect(typeof q.createdAt).toBe("string");
    expect((await analyst.post("/api/queries", { isQuick: true })).json().name).toBe("New query (1)");
    expect((await analyst.post("/api/queries", { output: "bogus" })).statusCode).toBe(400);
    expect((await analyst.post("/api/queries", { nope: 1 })).statusCode).toBe(400);
  });

  it("owner-only: other users get 404, and the list is per user", async () => {
    for (const [m, u] of [
      ["GET", `/api/queries/${qid}`],
      ["PATCH", `/api/queries/${qid}`],
      ["DELETE", `/api/queries/${qid}`],
      ["POST", `/api/queries/${qid}/execute`],
      ["GET", `/api/queries/${qid}/preview`],
      ["POST", `/api/queries/${qid}/csv`],
      ["POST", `/api/queries/${qid}/rwf-token`],
    ] as const) {
      const r = await admin.request(m, u, m === "PATCH" ? { $set: { name: "x" } } : undefined);
      expect(r.statusCode, `${m} ${u}`).toBe(404);
    }
    expect((await admin.get("/api/queries")).json().some((q: { _id: string }) => q._id === qid)).toBe(false);
    expect((await analyst.get("/api/queries")).json().length).toBe(2);
    expect((await analyst.get("/api/queries/bad-id!")).statusCode).toBe(404);
  });

  it("PATCH runs the stale-flag logic", async () => {
    // non-output field: no execution
    let q = (await analyst.patch(`/api/queries/${qid}`, { $set: { name: "Mine", expandedFieldsets: ["time", "ports"] } })).json();
    expect(q).toMatchObject({ name: "Mine", isOutputStale: false, isInputStale: false });
    // input field: input stale only
    q = (await analyst.patch(`/api/queries/${qid}`, { $set: { cmd: "--sensor=S0 --start-date=2011/01/25:18 --end-date=2011/01/25:19 --proto=6" } })).json();
    expect(q).toMatchObject({ isInputStale: true, isOutputStale: false });
    // output change: chartType fixed, result blanked, runs
    q = (await analyst.patch(`/api/queries/${qid}`, { $set: { output: "rwstats", chartType: "LineChart", rwstatsFields: ["sIP"], rwstatsCmd: "--fields=sIP --values=records --count=5" } })).json();
    expect(q).toMatchObject({ output: "rwstats", chartType: "BarChart", isOutputStale: true, result: "", error: "" });
    await idle(env);
    q = (await analyst.get(`/api/queries/${qid}`)).json();
    expect(q).toMatchObject({ isOutputStale: false, isInputStale: false, error: "", code: 0 });
    expect(q.result).toContain("sIP");
    // $addToSet / $pull
    q = (await analyst.patch(`/api/queries/${qid}`, { $addToSet: { rwstatsFields: "dPort" } })).json();
    expect(q.rwstatsFields).toEqual(["sIP", "dPort"]);
    q = (await analyst.patch(`/api/queries/${qid}`, { $pull: { rwstatsFields: "dPort" } })).json();
    expect(q.rwstatsFields).toEqual(["sIP"]);
    // executingInterval -> executingAt
    q = (await analyst.patch(`/api/queries/${qid}`, { $set: { executingInterval: 3600000 } })).json();
    expect(new Date(q.executingAt).getTime()).toBeGreaterThan(Date.now() + 3500000);
    q = (await analyst.patch(`/api/queries/${qid}`, { $set: { executingInterval: 0 } })).json();
    expect(q.executingAt).toBeNull();
    // validation
    expect((await analyst.patch(`/api/queries/${qid}`, {})).statusCode).toBe(400);
    expect((await analyst.patch(`/api/queries/${qid}`, { $set: { executingAt: new Date() } })).statusCode).toBe(400);
    expect((await analyst.patch(`/api/queries/${qid}`, { $set: { isNew: false } })).statusCode).toBe(200);
    expect((await analyst.patch(`/api/queries/${qid}`, { $set: { isNew: true } })).statusCode).toBe(400);
    await idle(env);
  });

  it("preview shows the presentation commands; null input when there are no options", async () => {
    const p = (await analyst.get(`/api/queries/${qid}/preview`)).json();
    expect(p.inputCommand).toBe(
      "rwfilter --sensor=S0 --start-date=2011/01/25:18 --end-date=2011/01/25:19 --proto=6 --type=all  --site-config-file=/data/silk.conf --data-rootdir=/data --pass=stdout > /tmp/flowbat-b/" + qid + ".rwf",
    );
    expect(p.outputCommand).toContain("rwstats");
    const empty = (await analyst.post("/api/queries", { cmd: "" })).json();
    expect((await analyst.get(`/api/queries/${empty._id}/preview`)).json().inputCommand).toBeNull();
  });

  it("dashboard add/remove (own non-quick queries only)", async () => {
    const quick = (await analyst.get("/api/queries")).json().find((q: { isQuick: boolean }) => q.isQuick);
    expect((await analyst.put(`/api/auth/me/dashboard/${quick._id}`)).statusCode).toBe(404);
    const other = (await admin.post("/api/queries", {})).json();
    expect((await analyst.put(`/api/auth/me/dashboard/${other._id}`)).statusCode).toBe(404);
    const r = await analyst.put(`/api/auth/me/dashboard/${qid}`);
    expect(r.json().user.profile.dashboardQueryIds).toEqual([qid]);
    expect((await analyst.put(`/api/auth/me/dashboard/${qid}`)).json().user.profile.dashboardQueryIds).toEqual([qid]);
    expect((await analyst.del(`/api/auth/me/dashboard/${qid}`)).json().user.profile.dashboardQueryIds).toEqual([]);
    expect((await analyst.del(`/api/auth/me/dashboard/${qid}`)).statusCode).toBe(200);
  });

  it("profile updates", async () => {
    const r = await analyst.patch("/api/auth/me/profile", { numRecs: 50, locale: "en", isNew: false });
    expect(r.json().user).toMatchObject({ profile: { numRecs: 50, locale: "en" }, isNew: false });
    expect((await analyst.patch("/api/auth/me/profile", { isNew: true })).statusCode).toBe(400);
    expect((await analyst.patch("/api/auth/me/profile", { group: "admin" })).statusCode).toBe(400);
  });

  it("delete pulls it from dashboards", async () => {
    await analyst.put(`/api/auth/me/dashboard/${qid}`);
    expect((await analyst.del(`/api/queries/${qid}`)).statusCode).toBe(204);
    expect((await analyst.get(`/api/queries/${qid}`)).statusCode).toBe(404);
    expect((await analyst.get("/api/auth/me")).json().user.profile.dashboardQueryIds).toEqual([]);
  });
});

describe("ipsets and tuples", () => {
  for (const kind of ["ipsets", "tuples"] as const) {
    it(`${kind}: CRUD, ownership, stale flags, reference checks`, async () => {
      const base = `/api/${kind}`;
      expect((await analyst.post(base, { name: "", contents: "x" })).statusCode).toBe(400);
      const s = (await analyst.post(base, { name: "Mine", contents: "10.0.0.1" })).json();
      expect(s).toMatchObject({ name: "Mine", note: "", isOutputStale: true, isNew: false, ownerId: analystId });
      expect((await admin.get(`${base}/${s._id}`)).statusCode).toBe(404);
      expect((await admin.patch(`${base}/${s._id}`, { note: "x" })).statusCode).toBe(404);
      expect((await admin.del(`${base}/${s._id}`)).statusCode).toBe(404);
      expect((await analyst.get(base)).json().map((x: { _id: string }) => x._id)).toContain(s._id);

      await env.client.db().collection(kind).updateOne({ _id: s._id }, { $set: { isOutputStale: false } });
      expect((await analyst.patch(`${base}/${s._id}`, { note: "n" })).json().isOutputStale).toBe(false);
      expect((await analyst.patch(`${base}/${s._id}`, { contents: "10.0.0.2" })).json().isOutputStale).toBe(true);
      expect((await analyst.patch(`${base}/${s._id}`, { ownerId: adminId })).statusCode).toBe(400);

      const field = kind === "ipsets" ? "dipSet" : "tupleFile";
      const enabled = field + "Enabled";
      const foreign = (await admin.post(base, { name: "Admin's", contents: "10.0.0.9" })).json();
      const refused = await analyst.post("/api/queries", { [field]: foreign._id });
      expect(refused.statusCode).toBe(400);
      expect(refused.json().details[0].path).toEqual([field]);
      const q = (await analyst.post("/api/queries", { [field]: s._id, [enabled]: true })).json();
      expect((await analyst.patch(`/api/queries/${q._id}`, { $set: { [field]: foreign._id } })).json().details[0].path).toEqual(["$set", field]);

      expect((await analyst.del(`${base}/${s._id}`)).statusCode).toBe(204);
      const after = (await analyst.get(`/api/queries/${q._id}`)).json();
      expect(after[field]).toBeNull();
      expect(after[enabled]).toBe(false);
    });
  }

  it("PATCH /api/config marks every set stale", async () => {
    const s = (await analyst.post("/api/ipsets", { name: "S", contents: "10.0.0.1" })).json();
    await env.client.db().collection("ipsets").updateMany({}, { $set: { isOutputStale: false } });
    await admin.patch("/api/config", { dataTempdir: SILK_CONFIG.dataTempdir });
    expect((await analyst.get(`/api/ipsets/${s._id}`)).json().isOutputStale).toBe(true);
  });
});

describe("user removal", () => {
  it("keeps documents, unschedules queries, ends sessions", async () => {
    const r = await admin.post("/api/users", { email: "temp@example.org", name: "Temp", password: PASSWORD, group: "analyst" });
    const id = r.json()._id;
    const temp = await agent(env, "temp@example.org");
    const q = (await temp.post("/api/queries", { cmd: "" })).json();
    await temp.patch(`/api/queries/${q._id}`, { $set: { executingInterval: 60000 } });
    expect((await admin.del(`/api/users/${id}`)).statusCode).toBe(204);
    expect((await temp.get("/api/queries")).statusCode).toBe(401);
    const stored = await env.client.db().collection("queries").findOne({ _id: q._id });
    expect(stored).toMatchObject({ executingInterval: 0, executingAt: null });
    expect((await admin.get(`/api/users/${id}`)).statusCode).toBe(404);
  });
});

describe("rate limit", () => {
  it("limits login attempts per e-mail address (429)", async () => {
    const limited = await makeEnv("ratelimit", {}, { FLOWBAT_LOGIN_RATE_LIMIT: "3" });
    try {
      const a = await agent(limited);
      const codes: number[] = [];
      for (let i = 0; i < 5; i++) codes.push((await a.post("/api/auth/login", { email: "x@example.org", password: "bad" })).statusCode);
      expect(codes.slice(0, 3)).toEqual([401, 401, 401]);
      expect(codes[3]).toBe(429);
      const last = await a.post("/api/auth/login", { email: "x@example.org", password: "bad" });
      expect(last.json().code).toBe("rate_limited");
    } finally {
      await limited.close();
    }
  });
});
