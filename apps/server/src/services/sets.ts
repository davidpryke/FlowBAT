// SetService: IP sets and tuple files (API.md §2.4, §3.7).

import type { IPSetDoc, SetCreate, SetUpdate } from "@flowbat/core";
import {
  applyIPSetDefaults,
  applyTupleDefaults,
  escapeRegexp,
  NEW_IPSET_NAME_PREFIX,
  NEW_TUPLE_NAME_PREFIX,
  planSetUpdate,
  SetDocSchema,
} from "@flowbat/core";
import type { UpdateFilter } from "mongodb";

import type { Collections, SetCollectionName } from "../db.js";
import { notFound } from "../errors.js";
import type { LiveHub } from "../live.js";

const QUERY_REFS: Record<SetCollectionName, readonly (readonly [string, string])[]> = {
  ipsets: [
    ["dipSet", "dipSetEnabled"],
    ["sipSet", "sipSetEnabled"],
    ["anySet", "anySetEnabled"],
  ],
  tuples: [["tupleFile", "tupleFileEnabled"]],
};

export class SetService {
  constructor(
    private readonly c: Collections,
    private readonly live: LiveHub,
    readonly collection: SetCollectionName,
  ) {}

  private get coll() {
    return this.c[this.collection];
  }

  list(userId: string): Promise<IPSetDoc[]> {
    return this.coll.find({ ownerId: userId }).sort({ createdAt: 1 }).toArray();
  }

  async get(userId: string, id: string): Promise<IPSetDoc> {
    const doc = await this.coll.findOne({ _id: id, ownerId: userId });
    if (!doc) throw notFound(this.collection === "ipsets" ? "IP set not found" : "Tuple file not found");
    return doc;
  }

  async create(userId: string, body: SetCreate): Promise<IPSetDoc> {
    const prefix = this.collection === "ipsets" ? NEW_IPSET_NAME_PREFIX : NEW_TUPLE_NAME_PREFIX;
    const existingNameCount = body.name
      ? 0
      : await this.coll.countDocuments({ ownerId: userId, name: { $regex: "^" + escapeRegexp(prefix), $options: "i" } });
    const apply = this.collection === "ipsets" ? applyIPSetDefaults : applyTupleDefaults;
    // The editor's insertObject saved the object with isNew:false.
    const doc = apply({ ...body, isNew: false }, { userId, existingNameCount });
    SetDocSchema.parse(doc);
    await this.coll.insertOne(doc);
    this.live.setChanged(this.collection, doc);
    return doc;
  }

  async update(userId: string, id: string, body: SetUpdate): Promise<IPSetDoc> {
    await this.get(userId, id);
    const modifier = planSetUpdate({ $set: { ...body } }, new Date());
    const doc = await this.coll.findOneAndUpdate({ _id: id, ownerId: userId }, modifier as UpdateFilter<IPSetDoc>, {
      returnDocument: "after",
    });
    if (!doc) throw notFound();
    this.live.setChanged(this.collection, doc);
    return doc;
  }

  /** Remove; references in the owner's queries become null and their switch false. */
  async remove(userId: string, id: string): Promise<void> {
    const doc = await this.get(userId, id);
    await this.coll.deleteOne({ _id: id });
    for (const [field, enabled] of QUERY_REFS[this.collection]) {
      const filter = { ownerId: doc.ownerId, [field]: id };
      const affected = await this.c.queries.find(filter, { projection: { _id: 1 } }).toArray();
      if (!affected.length) continue;
      await this.c.queries.updateMany(filter, { $set: { [field]: null, [enabled]: false, updatedAt: new Date() } });
      for (const q of await this.c.queries.find({ _id: { $in: affected.map((a) => a._id) } }).toArray()) {
        this.live.queryChanged(q);
      }
    }
    this.live.setRemoved(this.collection, id, doc.ownerId);
  }

  /** PATCH /api/config side effect: every set must be rebuilt (CONFIG_AFTER_UPDATE). */
  async markAllStale(): Promise<void> {
    await this.coll.updateMany({}, { $set: { isOutputStale: true } });
    for await (const doc of this.coll.find({})) this.live.setChanged(this.collection, doc);
  }
}
