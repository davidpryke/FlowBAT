// /api/live fan-out (API.md §5): an in-process EventEmitter that services emit
// document changes on, and the WebSocket connections that receive them.

import { EventEmitter } from "node:events";

import type { ConfigDoc, IPSetDoc, QueryDoc, TupleDoc, UserDoc } from "@flowbat/core";
import type { LiveCollection, LiveServerMessage } from "@flowbat/core/api";
import { LiveCloseCode, toUserDto } from "@flowbat/core/api";

/** The subset of the `ws` WebSocket used here (so tests can pass fakes). */
export interface LiveSocket {
  readonly readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
}

interface Connection {
  socket: LiveSocket;
  userId: string;
  sessionId: string;
  isAdmin: boolean;
}

export type ChangeEvent =
  | { collection: "queries"; id: string; doc: QueryDoc | null; ownerId: string }
  | { collection: "ipsets"; id: string; doc: IPSetDoc | null; ownerId: string }
  | { collection: "tuples"; id: string; doc: TupleDoc | null; ownerId: string }
  | { collection: "users"; id: string; doc: UserDoc | null }
  | { collection: "config"; id: string; doc: ConfigDoc | null };

const OPEN = 1;

export class LiveHub extends EventEmitter {
  private readonly connections = new Set<Connection>();

  constructor() {
    super();
    this.on("change", (e: ChangeEvent) => this.fanOut(e));
  }

  // ------------------------------------------------------------ emitters (used by services)

  queryChanged(doc: QueryDoc): void {
    this.emit("change", { collection: "queries", id: doc._id, doc, ownerId: doc.ownerId } satisfies ChangeEvent);
  }
  queryRemoved(id: string, ownerId: string): void {
    this.emit("change", { collection: "queries", id, doc: null, ownerId } satisfies ChangeEvent);
  }
  setChanged(collection: "ipsets" | "tuples", doc: IPSetDoc): void {
    this.emit("change", { collection, id: doc._id, doc, ownerId: doc.ownerId } as ChangeEvent);
  }
  setRemoved(collection: "ipsets" | "tuples", id: string, ownerId: string): void {
    this.emit("change", { collection, id, doc: null, ownerId } as ChangeEvent);
  }
  userChanged(doc: UserDoc): void {
    this.setAdmin(doc._id, doc.group === "admin");
    this.emit("change", { collection: "users", id: doc._id, doc } satisfies ChangeEvent);
  }
  userRemoved(id: string): void {
    this.emit("change", { collection: "users", id, doc: null } satisfies ChangeEvent);
  }
  configChanged(doc: ConfigDoc): void {
    this.emit("change", { collection: "config", id: doc._id, doc } satisfies ChangeEvent);
  }

  // ------------------------------------------------------------ connections

  add(socket: LiveSocket, info: { userId: string; sessionId: string; isAdmin: boolean }): () => void {
    const conn: Connection = { socket, ...info };
    this.connections.add(conn);
    send(socket, { type: "hello", userId: info.userId, serverTime: new Date().toISOString() });
    return () => this.connections.delete(conn);
  }

  get size(): number {
    return this.connections.size;
  }

  /** Logout: close this session's sockets with 4401. */
  closeSession(sessionId: string): void {
    this.closeWhere((c) => c.sessionId === sessionId, LiveCloseCode.Unauthorized, "Logged out");
  }

  /** User deleted (or every session revoked): close with 4401. */
  closeUser(userId: string, exceptSessionId?: string): void {
    this.closeWhere(
      (c) => c.userId === userId && c.sessionId !== exceptSessionId,
      LiveCloseCode.Unauthorized,
      "Session ended",
    );
  }

  /** Server shutdown. */
  closeAll(): void {
    this.closeWhere(() => true, LiveCloseCode.GoingAway, "Server shutting down");
  }

  private setAdmin(userId: string, isAdmin: boolean): void {
    for (const c of this.connections) if (c.userId === userId) c.isAdmin = isAdmin;
  }

  private closeWhere(pred: (c: Connection) => boolean, code: number, reason: string): void {
    for (const c of [...this.connections]) {
      if (!pred(c)) continue;
      this.connections.delete(c);
      try {
        c.socket.close(code, reason);
      } catch {
        /* already closed */
      }
    }
  }

  private fanOut(e: ChangeEvent): void {
    const message = (collection: LiveCollection, doc: unknown): LiveServerMessage =>
      ({ type: "changed", collection, id: e.id, doc }) as LiveServerMessage;
    switch (e.collection) {
      case "queries":
      case "ipsets":
      case "tuples": {
        const msg = JSON.stringify(message(e.collection, e.doc));
        for (const c of this.connections) if (c.userId === e.ownerId) sendRaw(c.socket, msg);
        break;
      }
      case "users": {
        const msg = JSON.stringify(message("users", e.doc ? toUserDto(e.doc) : null));
        for (const c of this.connections) if (c.userId === e.id || c.isAdmin) sendRaw(c.socket, msg);
        break;
      }
      case "config": {
        const msg = JSON.stringify(message("config", e.doc));
        for (const c of this.connections) if (c.isAdmin) sendRaw(c.socket, msg);
        break;
      }
    }
  }
}

function sendRaw(socket: LiveSocket, data: string): void {
  if (socket.readyState !== OPEN) return;
  try {
    socket.send(data);
  } catch {
    /* the close handler removes it */
  }
}

export function send(socket: LiveSocket, msg: LiveServerMessage): void {
  sendRaw(socket, JSON.stringify(msg));
}
