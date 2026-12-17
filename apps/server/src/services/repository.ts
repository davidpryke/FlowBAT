// MongoDB-backed ExecutionRepository: every write is pushed to /api/live.

import type { CommandProfile, ConfigDoc, IPSetDoc, QueryDoc } from "@flowbat/core";

import type { Collections } from "../db.js";
import { findConfig } from "../db.js";
import type { LiveHub } from "../live.js";
import type { ExecutionRepository, SetCollection } from "./execution.js";

export class MongoExecutionRepository implements ExecutionRepository {
  constructor(
    private readonly c: Collections,
    private readonly live: LiveHub,
  ) {}

  getConfig(): Promise<ConfigDoc | null> {
    return findConfig(this.c);
  }

  getQuery(id: string): Promise<QueryDoc | null> {
    return this.c.queries.findOne({ _id: id });
  }

  async getProfile(userId: string): Promise<CommandProfile | null> {
    const user = await this.c.users.findOne({ _id: userId }, { projection: { profile: 1 } });
    return user ? { ...(user.profile ?? { numRecs: 10 }) } : null;
  }

  getSet(collection: SetCollection, id: string): Promise<IPSetDoc | null> {
    return this.c[collection].findOne({ _id: id });
  }

  async updateQuery(id: string, $set: Record<string, unknown>): Promise<void> {
    const doc = await this.c.queries.findOneAndUpdate({ _id: id }, { $set }, { returnDocument: "after" });
    if (doc) this.live.queryChanged(doc);
  }

  async updateSet(collection: SetCollection, id: string, $set: Record<string, unknown>): Promise<void> {
    const doc = await this.c[collection].findOneAndUpdate({ _id: id }, { $set }, { returnDocument: "after" });
    if (doc) this.live.setChanged(collection, doc);
  }
}
