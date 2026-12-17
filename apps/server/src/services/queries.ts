// QueryService (API.md §2.3, §3.1, §3.6): CRUD plus the stale-flag state machine.

import type { CommandProfile, Modifier, QueryDoc } from "@flowbat/core";
import {
  applyQueryDefaults,
  escapeRegexp,
  executeQuerySet,
  inputCommand,
  inputOptions,
  isNewUpdateAllowed,
  NEW_QUERY_NAME_PREFIX,
  outputCommand,
  planQueryUpdate,
  QueryDocSchema,
  removeRwfCommand,
  shouldExecuteAfterUpdate,
} from "@flowbat/core";
import type { UpdateFilter } from "mongodb";

import type { Collections } from "../db.js";
import { findConfig } from "../db.js";
import { badRequest, notFound, validation } from "../errors.js";
import type { LiveHub } from "../live.js";
import type { Runner } from "../run.js";
import type { ExecutionService } from "./execution.js";

/** Actor for scheduler updates: bypasses the ownership check (API.md §3.6). */
export const SYSTEM = Symbol("system");
export type Actor = string | typeof SYSTEM;

const SET_REFS = [
  ["dipSet", "ipsets"],
  ["sipSet", "ipsets"],
  ["anySet", "ipsets"],
  ["tupleFile", "tuples"],
] as const;

export interface QueryServiceDeps {
  c: Collections;
  live: LiveHub;
  run: Runner;
  exec: () => ExecutionService;
  resetSchedule: () => void;
  log?: { warn: (obj: unknown, msg?: string) => void };
}

export class QueryService {
  constructor(private readonly deps: QueryServiceDeps) {}

  private get c(): Collections {
    return this.deps.c;
  }

  list(userId: string): Promise<QueryDoc[]> {
    return this.c.queries.find({ ownerId: userId }).sort({ createdAt: 1 }).toArray();
  }

  async get(actor: Actor, id: string): Promise<QueryDoc> {
    const doc = await this.c.queries.findOne(actor === SYSTEM ? { _id: id } : { _id: id, ownerId: actor });
    if (!doc) throw notFound("Query not found");
    return doc;
  }

  /** POST /api/queries: defaults, validation, reference checks, insert. Never executes. */
  async create(userId: string, fields: Partial<QueryDoc>): Promise<QueryDoc> {
    await this.checkReferences(userId, fields, []);
    const body = { ...fields } as Partial<QueryDoc>;
    delete body._id;
    const existingNameCount = body.name
      ? 0
      : await this.c.queries.countDocuments({
          ownerId: userId,
          name: { $regex: "^" + escapeRegexp(NEW_QUERY_NAME_PREFIX), $options: "i" },
        });
    const doc = applyQueryDefaults(body, { userId, existingNameCount });
    QueryDocSchema.parse(doc);
    await this.c.queries.insertOne(doc);
    this.deps.live.queryChanged(doc);
    return doc;
  }

  /** PATCH /api/queries/:id (API.md §3.1). */
  async update(actor: Actor, id: string, modifier: Modifier, opts: { skipResetSchedule?: boolean } = {}): Promise<QueryDoc> {
    const current = await this.get(actor, id);
    if (actor !== SYSTEM) {
      const $set = modifier.$set ?? {};
      await this.checkReferences(actor, $set as Partial<QueryDoc>, ["$set"]);
      if (typeof $set.isNew === "boolean" && !isNewUpdateAllowed(current.isNew, $set.isNew)) {
        throw validation(["$set", "isNew"], "isNew cannot be set back to true");
      }
    }
    const plan = planQueryUpdate(current, modifier, new Date());
    const exec = this.deps.exec();
    // Bump before writing, so a run finishing in between is discarded rather than overwriting the new flags.
    if (plan.isExecutionRelevant) exec.bumpVersion(id);
    let doc: QueryDoc | null;
    try {
      doc = await this.c.queries.findOneAndUpdate({ _id: id }, plan.modifier as UpdateFilter<QueryDoc>, {
        returnDocument: "after",
      });
    } catch (err) {
      if ((err as { code?: number }).code === 40) throw badRequest("Conflicting update operators");
      throw err;
    }
    if (!doc) throw notFound("Query not found");
    this.deps.live.queryChanged(doc);
    if (plan.resetSchedule && !opts.skipResetSchedule) this.deps.resetSchedule();
    if (shouldExecuteAfterUpdate(doc)) void exec.load(doc);
    return doc;
  }

  /** The Execute button. */
  execute(userId: string, id: string): Promise<QueryDoc> {
    return this.update(userId, id, { $set: executeQuerySet() });
  }

  /** DELETE /api/queries/:id and cleanup (API.md §3.6). */
  async remove(actor: Actor, id: string): Promise<void> {
    const doc = await this.get(actor, id);
    await this.c.queries.deleteOne({ _id: id });
    this.deps.exec().forget(id);
    // server/queries.hooks.coffee: pull it from every dashboard.
    const affected = await this.c.users
      .find({ "profile.dashboardQueryIds": id }, { projection: { _id: 1 } })
      .toArray();
    if (affected.length) {
      await this.c.users.updateMany(
        { "profile.dashboardQueryIds": id },
        { $pull: { "profile.dashboardQueryIds": id } } as UpdateFilter<never>,
      );
      for (const u of await this.c.users.find({ _id: { $in: affected.map((a) => a._id) } }).toArray()) {
        this.deps.live.userChanged(u);
      }
    }
    this.deps.live.queryRemoved(id, doc.ownerId);
    // server/cleanup.coffee Queries.after.remove: remove the cached .rwf, ignoring errors.
    const config = await findConfig(this.c);
    if (config) {
      const r = await this.deps.run(removeRwfCommand(config, id));
      if (r.stderr) this.deps.log?.warn({ queryId: id, stderr: r.stderr }, "could not remove cached .rwf");
    }
    if (doc.executingAt) this.deps.resetSchedule();
  }

  /** GET /api/queries/:id/preview: the "Final query" panel. */
  async preview(userId: string, id: string): Promise<{ inputCommand: string | null; outputCommand: string | null }> {
    const query = await this.get(userId, id);
    const config = (await findConfig(this.c)) ?? { _id: "Default" };
    const owner = await this.c.users.findOne({ _id: query.ownerId }, { projection: { profile: 1 } });
    const profile: CommandProfile = { ...(owner?.profile ?? { numRecs: 10 }) };
    return {
      inputCommand: inputOptions(query, config) ? inputCommand(query, config, profile, true) : null,
      outputCommand: outputCommand(query, config, profile, true) ?? null,
    };
  }

  /** Every non-null set/tuple reference must be one of the caller's own documents (API.md §2.3). */
  private async checkReferences(userId: string, fields: Partial<QueryDoc>, prefix: string[]): Promise<void> {
    for (const [field, collection] of SET_REFS) {
      const ref = fields[field];
      if (ref === undefined || ref === null) continue;
      const found = await this.c[collection].countDocuments({ _id: ref, ownerId: userId }, { limit: 1 });
      if (!found) {
        throw validation(
          [...prefix, field],
          collection === "ipsets" ? "No such IP set" : "No such tuple file",
        );
      }
    }
  }
}
