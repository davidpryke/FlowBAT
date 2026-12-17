// MongoDB collections (same names and document shapes as FlowBAT 1.5.x / Meteor).

import type { ConfigDoc, EmailDoc, IPSetDoc, QueryDoc, TupleDoc, UserDoc } from "@flowbat/core";
import { initialConfig } from "@flowbat/core";
import type { Collection, Db } from "mongodb";

export interface SessionDoc {
  _id: string;
  session: Record<string, unknown>;
  generation: string;
  userId: string | null;
  expires: Date;
}

export interface Collections {
  db: Db;
  queries: Collection<QueryDoc>;
  ipsets: Collection<IPSetDoc>;
  tuples: Collection<TupleDoc>;
  configs: Collection<ConfigDoc>;
  users: Collection<UserDoc>;
  emails: Collection<EmailDoc>;
  sessions: Collection<SessionDoc>;
}

export type SetCollectionName = "ipsets" | "tuples";

export function collections(db: Db): Collections {
  return {
    db,
    queries: db.collection<QueryDoc>("queries"),
    ipsets: db.collection<IPSetDoc>("ipsets"),
    tuples: db.collection<TupleDoc>("tuples"),
    configs: db.collection<ConfigDoc>("configs"),
    users: db.collection<UserDoc>("users"),
    emails: db.collection<EmailDoc>("emails"),
    sessions: db.collection<SessionDoc>("flowbat_sessions"),
  };
}

/** API.md §3.6 "Startup": indexes. */
export async function ensureIndexes(c: Collections): Promise<void> {
  await Promise.all([
    c.queries.createIndex({ ownerId: 1 }),
    c.queries.createIndex({ executingAt: 1 }),
    c.ipsets.createIndex({ ownerId: 1 }),
    c.tuples.createIndex({ ownerId: 1 }),
    // Meteor creates this index (named "emails.address_1", unique + sparse) itself; reuse it when present.
    c.users
      .createIndex({ "emails.address": 1 }, { unique: true, sparse: true })
      .catch((err: { codeName?: string }) => {
        if (err?.codeName !== "IndexOptionsConflict" && err?.codeName !== "IndexKeySpecsConflict") throw err;
      }),
    c.users.createIndex({ "services.password.reset.token": 1 }, { sparse: true }),
    c.sessions.createIndex({ expires: 1 }, { expireAfterSeconds: 0 }),
    c.sessions.createIndex({ userId: 1 }),
  ]);
}

/** The config document: the first one by createdAt (the `config` route's findOne). */
export async function findConfig(c: Collections): Promise<ConfigDoc | null> {
  return c.configs.findOne({}, { sort: { createdAt: 1 } });
}

/** API.md §2.2: make sure a config document exists (loadFixturesForIncompleteSetup). */
export async function ensureConfig(c: Collections, at: Date = new Date()): Promise<ConfigDoc> {
  const existing = await findConfig(c);
  if (existing) return existing;
  const doc: ConfigDoc = { ...initialConfig(), createdAt: at, updatedAt: at };
  await c.configs.updateOne({ _id: doc._id }, { $setOnInsert: doc }, { upsert: true });
  return (await findConfig(c)) ?? doc;
}
