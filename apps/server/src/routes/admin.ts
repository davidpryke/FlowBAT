// /api/config, /api/check-connection, /api/users/* (API.md §2.5, §2.6).

import { ConfigUpdateSchema, NewUserSchema, SetPasswordSchema, UserUpdateSchema } from "@flowbat/core";
import type { ResponseOf } from "@flowbat/core/api";
import { toUserDto } from "@flowbat/core/api";
import type { FastifyInstance } from "fastify";

import { pathId, requireAdmin, requireLogin, requireUser, wire } from "../auth.js";
import type { Context } from "../context.js";
import { executionFailed } from "../errors.js";
import { ExecutionFailure } from "../services/execution.js";

type IdParams = { Params: { id: string } };

export function adminRoutes(app: FastifyInstance, ctx: Context): void {
  const { config, users, exec } = ctx;

  app.get("/api/config", async (req): Promise<ResponseOf<"GET /api/config">> => {
    requireAdmin(req);
    return wire(await config.get());
  });

  app.patch("/api/config", async (req): Promise<ResponseOf<"PATCH /api/config">> => {
    requireAdmin(req);
    return wire(await config.update(ConfigUpdateSchema.parse(req.body ?? {})));
  });

  app.post("/api/check-connection", async (req): Promise<ResponseOf<"POST /api/check-connection">> => {
    const me = requireUser(req);
    try {
      await exec.checkConnection(me._id);
    } catch (err) {
      if (err instanceof ExecutionFailure) throw executionFailed(err.stderr);
      throw err;
    }
    return { ok: true };
  });

  app.get("/api/users", async (req): Promise<ResponseOf<"GET /api/users">> => {
    requireAdmin(req);
    return (await users.list()).map(toUserDto);
  });

  app.post("/api/users", async (req): Promise<ResponseOf<"POST /api/users">> => {
    requireAdmin(req);
    return toUserDto(await users.create(NewUserSchema.parse(req.body ?? {})));
  });

  app.get<IdParams>("/api/users/:id", async (req): Promise<ResponseOf<"GET /api/users/:id">> => {
    requireAdmin(req);
    return toUserDto(await users.get(pathId(req.params.id)));
  });

  app.patch<IdParams>("/api/users/:id", async (req): Promise<ResponseOf<"PATCH /api/users/:id">> => {
    const me = requireAdmin(req);
    const id = pathId(req.params.id);
    return toUserDto(await users.update(me, id, UserUpdateSchema.parse(req.body ?? {})));
  });

  app.delete<IdParams>("/api/users/:id", async (req, reply) => {
    const me = requireAdmin(req);
    await users.remove(me, pathId(req.params.id));
    return reply.code(204).send();
  });

  app.post<IdParams>("/api/users/:id/password", async (req, reply) => {
    const me = requireLogin(req);
    const id = pathId(req.params.id);
    const body = SetPasswordSchema.parse(req.body ?? {});
    await users.setPassword(me, id, body, req.session.sessionStoreId);
    return reply.code(204).send();
  });
}
