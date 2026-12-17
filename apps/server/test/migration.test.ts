// A database restored from FlowBAT 1.5.3 (Meteor 1.6): the server must start on
// top of the indexes Meteor's accounts-password created, and old users log in.
// The index list is copied from users.metadata.json of a real 1.5.3 mongodump
// (Meteor 1.6 / MongoDB 3.4), made on 2026-12-17.

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { TestEnv } from "./helpers.js";
import { agent, insertMeteorUser, makeEnv } from "./helpers.js";

const METEOR_USER_INDEXES: { key: Record<string, 1>; unique?: boolean; sparse?: boolean }[] = [
  { key: { username: 1 }, unique: true, sparse: true },
  { key: { "emails.address": 1 }, unique: true, sparse: true },
  { key: { "services.resume.loginTokens.hashedToken": 1 }, unique: true, sparse: true },
  { key: { "services.resume.loginTokens.token": 1 }, unique: true, sparse: true },
  { key: { "services.resume.haveLoginTokensToDelete": 1 }, sparse: true },
  { key: { "services.resume.loginTokens.when": 1 }, sparse: true },
  { key: { "services.password.reset.when": 1 }, sparse: true },
  { key: { "services.email.verificationTokens.token": 1 }, unique: true, sparse: true },
  { key: { "services.password.reset.token": 1 }, unique: true, sparse: true },
  { key: { friendUserIds: 1 } },
];

describe("database migrated from FlowBAT 1.5.3", () => {
  let env: TestEnv;
  beforeAll(async () => {
    env = await makeEnv("migration", {}, {}, async (db) => {
      for (const { key, ...opts } of METEOR_USER_INDEXES) await db.collection("users").createIndex(key, opts);
    });
    await insertMeteorUser(env, { email: "old.admin@flowbat.example", group: "admin" });
  });
  afterAll(() => env?.close());

  it("starts on Meteor's users indexes and keeps them", async () => {
    const indexes = await env.client.db().collection("users").indexes();
    const reset = indexes.find((i) => i.name === "services.password.reset.token_1");
    expect(reset).toMatchObject({ unique: true, sparse: true });
    expect(indexes.filter((i) => i.key["emails.address"])).toHaveLength(1);
  });

  it("lets an old user log in", async () => {
    const a = await agent(env);
    expect((await a.login("old.admin@flowbat.example")).statusCode).toBe(200);
  });
});
