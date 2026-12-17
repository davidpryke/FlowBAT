// GET /dump/:token (API.md §2.3) and the /api/live WebSocket (API.md §5).

import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";

import { DOWNLOAD_TOKEN_REGEX, hasRole } from "@flowbat/core";
import type { LiveClientMessage } from "@flowbat/core/api";
import { LIVE_PATH, LiveCloseCode } from "@flowbat/core/api";
import type { FastifyInstance, FastifyRequest } from "fastify";

import { requireUser } from "../auth.js";
import type { Context } from "../context.js";
import { notFound } from "../errors.js";
import { send } from "../live.js";

/** Reject cross-origin WebSocket upgrades (the cookie would otherwise authenticate them). */
function sameOrigin(req: FastifyRequest, baseUrl: string): boolean {
  const origin = req.headers.origin;
  if (!origin) return true; // non-browser clients
  try {
    const o = new URL(origin);
    if (o.host === req.headers.host) return true;
    return o.host === new URL(baseUrl).host;
  } catch {
    return false;
  }
}

export function liveRoutes(app: FastifyInstance, ctx: Context): void {
  app.get<{ Params: { token: string } }>("/dump/:token", async (req, reply) => {
    const me = requireUser(req);
    const token = req.params.token;
    if (!DOWNLOAD_TOKEN_REGEX.test(token) || !ctx.downloads.check(token, me._id)) throw notFound();
    const basename = token + ".rwf";
    const file = path.join(ctx.settings.downloadDir, basename);
    const st = await stat(file).catch(() => null);
    if (!st?.isFile()) throw notFound();
    return reply
      .header("content-type", "application/octet-stream")
      .header("content-length", st.size)
      .header("cache-control", "no-store")
      .header("content-disposition", `attachment; filename="${basename}"`)
      .send(createReadStream(file));
  });

  app.get(LIVE_PATH, { websocket: true }, (socket, req) => {
    const user = req.user;
    if (!user || !sameOrigin(req, ctx.settings.baseUrl)) {
      socket.close(LiveCloseCode.Unauthorized, "Unauthorized");
      return;
    }
    const remove = ctx.live.add(socket, {
      userId: user._id,
      sessionId: req.session.sessionStoreId,
      isAdmin: hasRole(user, "admin"),
    });
    socket.on("message", (raw: Buffer) => {
      let msg: LiveClientMessage | null = null;
      try {
        msg = JSON.parse(raw.toString("utf8")) as LiveClientMessage;
      } catch {
        return;
      }
      if (msg?.type === "ping") send(socket, msg.id === undefined ? { type: "pong" } : { type: "pong", id: msg.id });
    });
    socket.on("close", remove);
    socket.on("error", remove);
  });
}
