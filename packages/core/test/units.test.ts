import { describe, expect, it } from "vitest";

import {
  ENDPOINTS,
  METEOR_ID_REGEX,
  QueryDocSchema,
  QueryModifierSchema,
  NewUserSchema,
  SetCreateSchema,
  SetUpdateSchema,
  applyIPSetDefaults,
  applyQueryDefaults,
  applyUserDefaults,
  applyUserSetHooks,
  buildCsv,
  buildPath,
  canChangeUserGroupOrRemove,
  executeQuerySet,
  formatUtc,
  getInitials,
  hasRole,
  hasRoleLegacy,
  isNewUpdateAllowed,
  modifierFieldNames,
  nextSchedulerDelay,
  parseSilkDateDetailed,
  periodicExecutionSet,
  pivotSet,
  planQueryUpdate,
  planSetUpdate,
  queryDisplayName,
  randomId,
  reformatSilkDate,
  timeWindowPivots,
  toUserDto,
  userNameParts,
} from "../src/index.js";
import type { QueryDoc, UserDoc } from "../src/index.js";

const at = new Date("2024-03-01T00:30:15.250Z");
const q = (over: Partial<QueryDoc> = {}): QueryDoc =>
  applyQueryDefaults({ _id: "QueryAAAAAAAAAAAA", ...over }, { userId: "U", now: at });

describe("dates (moment 2.7 compatible)", () => {
  it.each([
    ["2024/02/29T23:41:02", "2024-02-29T23:41:02.000Z", true],
    ["2024/02/29T23:41:02.1", "2024-02-29T23:41:02.100Z", true],
    ["2024/02/29T23:41:02.12345", "2024-02-29T23:41:02.123Z", true],
    ["2024/2/9T3:4:5.6", "2024-02-09T03:04:05.600Z", true],
    ["2024", "2024-01-01T00:00:00.000Z", true],
    ["2024/02/29 23:41:02.123", "2024-02-29T23:41:02.123Z", true],
    ["abc 2024/02/29T23:41:02", "2024-02-29T23:41:02.000Z", true],
    ["not-a-date", "0000-01-01T00:00:00.000Z", false],
    ["", "0000-01-01T00:00:00.000Z", false],
    ["12:30", "0012-06-01T00:00:00.000Z", false],
    ["2024/13/40T25:61:61", "2025-02-10T02:02:01.000Z", false],
  ])("%j", (input, iso, valid) => {
    const p = parseSilkDateDetailed(input);
    expect(p.date.toISOString()).toBe(iso);
    expect(p.isValid).toBe(valid);
  });
  it("formats like moment", () => {
    expect(formatUtc(at, "YYYY/MM/DD:HH")).toBe("2024/03/01:00");
    expect(formatUtc(at, "YYYY/MM/DDTHH:mm:ss.SSS")).toBe("2024/03/01T00:30:15.250");
    expect(reformatSilkDate("junk", "YYYY/MM/DD:HH")).toBe("Invalid date");
  });
});

describe("hooks: planQueryUpdate", () => {
  it("adds updatedAt and nothing else for a rename", () => {
    const plan = planQueryUpdate(q(), { $set: { name: "x" } }, at);
    expect(plan.modifier.$set).toEqual({ name: "x", updatedAt: at });
    expect(plan.isExecutionRelevant).toBe(false);
    expect(plan.resetSchedule).toBe(false);
  });
  it("input field -> isInputStale (not output stale)", () => {
    const plan = planQueryUpdate(q(), { $set: { cmd: "--sport=80" } }, at);
    expect(plan.modifier.$set).toMatchObject({ cmd: "--sport=80", isInputStale: true });
    expect(plan.modifier.$set.isOutputStale).toBeUndefined();
    expect(plan.isExecutionRelevant).toBe(true);
  });
  it("output change -> output stale, blank values, chartType fixed", () => {
    const plan = planQueryUpdate(q({ chartType: "LineChart" }), { $set: { output: "rwstats" } }, at);
    expect(plan.modifier.$set).toMatchObject({ isOutputStale: true, result: "", error: "", chartType: "BarChart" });
  });
  it("output change keeps a still-valid chartType; rwcut gets ''", () => {
    expect(
      planQueryUpdate(q({ chartType: "LineChart" }), { $set: { output: "rwcount" } }, at).modifier.$set.chartType,
    ).toBeUndefined();
    expect(
      planQueryUpdate(q({ chartType: "LineChart" }), { $set: { output: "rwcut" } }, at).modifier.$set.chartType,
    ).toBe("");
  });
  it("$addToSet fields counts as touching fields", () => {
    const plan = planQueryUpdate(q(), { $addToSet: { fields: "class" } }, at);
    expect(plan.fieldNames).toEqual(["fields"]);
    expect(plan.modifier.$set.isOutputStale).toBe(true);
    expect(plan.modifier.$addToSet).toEqual({ fields: "class" });
  });
  it("interface change blanks results and marks input stale", () => {
    const plan = planQueryUpdate(q(), { $set: { interface: "builder" } }, at);
    expect(plan.modifier.$set).toMatchObject({ result: "", error: "", isInputStale: true });
  });
  it("executingInterval computes executingAt and resets the schedule", () => {
    const plan = planQueryUpdate(q(), { $set: { executingInterval: 60000 } }, at);
    expect(plan.modifier.$set.executingAt).toEqual(new Date(at.getTime() + 60000));
    expect(plan.resetSchedule).toBe(true);
    expect(planQueryUpdate(q(), { $set: { executingInterval: 0 } }, at).modifier.$set.executingAt).toBeNull();
  });
  it("execute button set", () => {
    const plan = planQueryUpdate(q(), { $set: executeQuerySet() }, at);
    expect(plan.modifier.$set).toMatchObject({
      isInputStale: true,
      isOutputStale: true,
      startRecNum: 1,
      sortField: "",
    });
  });
  it("does not mutate the caller's modifier", () => {
    const mod = { $set: { output: "rwstats" } };
    planQueryUpdate(q(), mod, at);
    expect(mod).toEqual({ $set: { output: "rwstats" } });
  });
  it("modifierFieldNames uses top-level names", () => {
    expect(modifierFieldNames({ $set: { "profile.numRecs": 1, a: 1 }, $pull: { a: "x" } })).toEqual(["profile", "a"]);
  });
  it("sets: contents -> isOutputStale", () => {
    expect(planSetUpdate({ $set: { contents: "1.2.3.4" } }, at).$set).toEqual({
      contents: "1.2.3.4",
      updatedAt: at,
      isOutputStale: true,
    });
    expect(planSetUpdate({ $set: { name: "n" } }, at).$set).toEqual({ name: "n", updatedAt: at });
  });
  it("scheduler", () => {
    expect(periodicExecutionSet({ executingInterval: 300000 }, at)).toEqual({
      isInputStale: true,
      isOutputStale: true,
      executingAt: new Date(at.getTime() + 300000),
    });
    expect(nextSchedulerDelay(null, at)).toBe(30000);
    expect(nextSchedulerDelay(new Date(at.getTime() - 5000), at)).toBe(1000);
    expect(nextSchedulerDelay(new Date(at.getTime() + 5000), at)).toBe(5000);
  });
});

describe("defaults", () => {
  it("query defaults validate against QueryDocSchema", () => {
    expect(QueryDocSchema.safeParse(q()).success).toBe(true);
  });
  it("numbered names", () => {
    expect(applyQueryDefaults({}, { userId: "U", existingNameCount: 2, generateId: () => "I" }).name).toBe(
      "New query (2)",
    );
    expect(applyIPSetDefaults({}, { userId: "U", existingNameCount: 0, generateId: () => "I" }).name).toBe(
      "New IP Set",
    );
  });
  it("user defaults and initials", () => {
    const u = applyUserDefaults({ profile: { name: "Chris  Sanders" } });
    expect(u.profile).toMatchObject({ numRecs: 10, dashboardQueryIds: [], isRealName: false, initials: "CS" });
    expect(getInitials("madonna")).toBe("MA");
    expect(applyUserSetHooks({ "profile.name": "Denis Gorbachev" })["profile.initials"]).toBe("DG");
  });
  it("randomId is Meteor-compatible", () => {
    for (let i = 0; i < 50; i++) expect(randomId()).toMatch(METEOR_ID_REGEX);
  });
});

describe("schemas", () => {
  it("query modifier: strict, non-empty", () => {
    expect(QueryModifierSchema.safeParse({ $set: { name: "x" } }).success).toBe(true);
    expect(QueryModifierSchema.safeParse({ $set: { bogus: 1 } }).success).toBe(false);
    expect(QueryModifierSchema.safeParse({ $set: { ownerId: "x" } }).success).toBe(false);
    expect(QueryModifierSchema.safeParse({ $inc: { startRecNum: 1 } }).success).toBe(false);
    expect(QueryModifierSchema.safeParse({}).success).toBe(false);
    expect(QueryModifierSchema.safeParse({ $addToSet: { fields: "class" } }).success).toBe(true);
    expect(QueryModifierSchema.safeParse({ $addToSet: { cmd: "x" } }).success).toBe(false);
    expect(QueryModifierSchema.safeParse({ $set: { dipSet: "../../etc" } }).success).toBe(false);
    expect(QueryModifierSchema.safeParse({ $set: { dipSet: null } }).success).toBe(true);
    expect(QueryModifierSchema.safeParse({ $set: { executingInterval: -1 } }).success).toBe(false);
    expect(QueryModifierSchema.safeParse({ $set: { chartHeight: 1.5 } }).success).toBe(false);
  });
  it("sets require name and contents", () => {
    expect(SetCreateSchema.safeParse({ name: "a", contents: "" }).success).toBe(false);
    expect(SetCreateSchema.parse({ name: "a", contents: "1.1.1.1" })).toEqual({
      name: "a",
      note: "",
      contents: "1.1.1.1",
    });
    expect(SetUpdateSchema.safeParse({ name: "" }).success).toBe(false);
  });
  it("new user", () => {
    expect(NewUserSchema.parse({ email: " A@B.C ", name: "n", password: "pass", group: "analyst" }).email).toBe(
      "a@b.c",
    );
    expect(NewUserSchema.safeParse({ email: "x", name: "n", password: "pass", group: "analyst" }).success).toBe(false);
    expect(NewUserSchema.safeParse({ email: "a@b", name: "n", password: "pass", group: "root" }).success).toBe(false);
  });
  it("isNew can only go true -> false", () => {
    expect(isNewUpdateAllowed(true, false)).toBe(true);
    expect(isNewUpdateAllowed(false, true)).toBe(false);
    expect(isNewUpdateAllowed(false, false)).toBe(true);
  });
});

describe("security roles", () => {
  it("analysts are not admins in the port (they were in 1.5.3)", () => {
    expect(hasRole({ group: "admin" }, "admin")).toBe(true);
    expect(hasRole({ group: "analyst" }, "admin")).toBe(false);
    expect(hasRole({ group: "analyst" }, "analyst")).toBe(true);
    expect(hasRole({}, "analyst")).toBe(false);
    expect(hasRoleLegacy({ group: "analyst" }, "admin")).toBe(true);
  });
  it("admins cannot change or remove themselves", () => {
    expect(canChangeUserGroupOrRemove({ _id: "a", group: "admin" }, { _id: "a" })).toBe(false);
    expect(canChangeUserGroupOrRemove({ _id: "a", group: "admin" }, { _id: "b" })).toBe(true);
  });
});

describe("pivoting", () => {
  it("cmd mode replaces or appends the option", () => {
    expect(pivotSet({ interface: "cmd", cmd: "--sport=80", additionalParameters: "" }, "sPort", "443")).toEqual({
      cmd: "--sport=443",
    });
    expect(pivotSet({ interface: "cmd", cmd: "--sport=80", additionalParameters: "" }, "dIP", "10.0.0.1")).toEqual({
      cmd: "--sport=80 --daddress=10.0.0.1",
    });
  });
  it("builder mode sets the property", () => {
    expect(pivotSet({ interface: "builder", cmd: "", additionalParameters: "" }, "flags", "S")).toEqual({
      flagsAllEnabled: true,
      flagsAll: "S/S",
    });
    expect(
      pivotSet({ interface: "builder", cmd: "", additionalParameters: "" }, "sTime", "2024/02/29T23:41:02.123"),
    ).toEqual({
      startDateEnabled: true,
      startDate: "2024/02/29:23",
    });
    expect(pivotSet({ interface: "builder", cmd: "", additionalParameters: "--packets=1" }, "bytes", "10")).toEqual({
      additionalParametersEnabled: true,
      additionalParameters: "--packets=1 --bytes=10",
    });
    expect(pivotSet({ interface: "builder", cmd: "", additionalParameters: "" }, "type", "in")).toEqual({
      typesEnabled: true,
      types: ["in"],
    });
  });
  it("time window", () => {
    expect(timeWindowPivots("2024/02/29T23:41:02.123", 1500)).toEqual([
      { field: "sTime", value: "2024/02/29T23:41:00.623" },
      { field: "eTime", value: "2024/02/29T23:41:03.623" },
      { field: "aTime", value: "2024/02/29T23:41:00.623-2024/02/29T23:41:03.623" },
    ]);
  });
});

describe("csv / misc", () => {
  it("buildCsv matches the original export format", () => {
    const result = 'INPUT: x\nOUTPUT: y\nsIP|Records|%Records|dIP-Distinct\n10.0.0.1|5|50.0|"q"';
    expect(buildCsv("rwstats", result, (n) => n.toUpperCase())).toBe(
      'SIP,RECORDS,% RECORDS,DIP (distinct)\n"10.0.0.1","5","50.0","\\"q\\""',
    );
  });
  it("display names and user parts", () => {
    expect(queryDisplayName({ _id: "X", isQuick: true, name: "n" })).toBe("Quick query #X");
    expect(queryDisplayName({ _id: "X", isQuick: false, name: "" })).toBe("#X");
    expect(
      userNameParts({
        emails: [{ address: "a@b", verified: true }],
        profile: { name: "Chris Sanders" } as UserDoc["profile"],
      }),
    ).toEqual({
      email: "a@b",
      name: "Chris Sanders",
      firstName: "Chris",
      lastName: "Sanders",
    });
  });
  it("buildPath and the endpoint list", () => {
    expect(buildPath("PATCH /api/queries/:id", { id: "abc" })).toBe("/api/queries/abc");
    expect(() => buildPath("GET /api/users/:id")).toThrow();
    expect(new Set(ENDPOINTS).size).toBe(ENDPOINTS.length);
  });
  it("toUserDto never leaks services", () => {
    const dto = toUserDto({
      _id: "U",
      emails: [{ address: "a@b", verified: true }],
      profile: { name: "n", numRecs: 10, dashboardQueryIds: [], isRealName: false },
      group: "admin",
      services: { password: { bcrypt: "$2b$..." } },
      createdAt: at,
    });
    expect(dto).not.toHaveProperty("services");
    expect(dto.createdAt).toBe(at.toISOString());
  });
});
