// A MongoDB store for @fastify/session (collection `flowbat_sessions`, TTL on
// `expires`), with the atomic compareAndSet the plugin requires.

import type { SessionStore } from "@fastify/session";
import type { Session } from "fastify";

import type { Collections, SessionDoc } from "./db.js";

const METADATA_KEY = "__fastifySessionMetadata";
export const DEFAULT_SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000;

type Callback = (err?: unknown) => void;

function generationOf(session: Record<string, unknown>, storeId: string): string {
  const meta = session[METADATA_KEY] as { generation?: string } | undefined;
  return meta?.generation ?? storeId;
}

function toDoc(storeId: string, session: Session, ttlMs: number): SessionDoc {
  const plain = JSON.parse(JSON.stringify(session)) as Record<string, unknown>;
  const cookie = plain.cookie as { expires?: string | null } | undefined;
  const expires = cookie?.expires ? new Date(cookie.expires) : new Date(Date.now() + ttlMs);
  return {
    _id: storeId,
    session: plain,
    generation: generationOf(plain, storeId),
    userId: typeof plain.userId === "string" ? plain.userId : null,
    expires,
  };
}

export class MongoSessionStore implements SessionStore {
  constructor(
    private readonly c: Collections,
    private readonly ttlMs = DEFAULT_SESSION_TTL_MS,
  ) {}

  set(storeId: string, session: Session, callback: Callback): void {
    const doc = toDoc(storeId, session, this.ttlMs);
    this.c.sessions.replaceOne({ _id: storeId }, doc, { upsert: true }).then(
      () => callback(),
      (err: unknown) => callback(err),
    );
  }

  get(storeId: string, callback: (err: unknown, result?: Session | null) => void): void {
    this.c.sessions.findOne({ _id: storeId }).then(
      (doc) => {
        if (!doc || doc.expires.getTime() <= Date.now()) return callback(null, null);
        callback(null, doc.session as unknown as Session);
      },
      (err: unknown) => callback(err),
    );
  }

  compareAndSet(storeId: string, expectedGeneration: string, session: Session, callback: Callback): void {
    const doc = toDoc(storeId, session, this.ttlMs);
    this.c.sessions.replaceOne({ _id: storeId, generation: expectedGeneration }, doc).then(
      (r) => {
        if (r.matchedCount === 1) return callback();
        const err = new Error("The session does not exist or has changed") as Error & { code: string };
        err.code = "ENOENT";
        callback(err);
      },
      (err: unknown) => callback(err),
    );
  }

  destroy(storeId: string, callback: Callback): void {
    this.c.sessions.deleteOne({ _id: storeId }).then(
      () => callback(),
      (err: unknown) => callback(err),
    );
  }
}
