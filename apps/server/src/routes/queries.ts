// /api/queries/* (API.md §2.3).

import type { Modifier, QueryDoc } from "@flowbat/core";
import { QueryCreateSchema, QueryModifierSchema } from "@flowbat/core";
import type { ResponseOf } from "@flowbat/core/api";
import type { FastifyInstance } from "fastify";

import { pathId, requireUser, wire } from "../auth.js";
import type { Context } from "../context.js";
import { executionFailed } from "../errors.js";
import { ExecutionFailure } from "../services/execution.js";

type IdParams = { Params: { id: string } };

export function queryRoutes(app: FastifyInstance, ctx: Context): void {
  const { queries, exec } = ctx;

  app.get("/api/queries", async (req): Promise<ResponseOf<"GET /api/queries">> => {
    const me = requireUser(req);
    return wire(await queries.list(me._id));
  });

  app.post("/api/queries", async (req): Promise<ResponseOf<"POST /api/queries">> => {
    const me = requireUser(req);
    const body = QueryCreateSchema.parse(req.body ?? {});
    return wire(await queries.create(me._id, body as Partial<QueryDoc>));
  });

  app.get<IdParams>("/api/queries/:id", async (req): Promise<ResponseOf<"GET /api/queries/:id">> => {
    const me = requireUser(req);
    return wire(await queries.get(me._id, pathId(req.params.id)));
  });

  app.patch<IdParams>("/api/queries/:id", async (req): Promise<ResponseOf<"PATCH /api/queries/:id">> => {
    const me = requireUser(req);
    const id = pathId(req.params.id);
    await queries.get(me._id, id); // 404 before validation errors, so ids cannot be probed
    const modifier = QueryModifierSchema.parse(req.body) as Modifier;
    return wire(await queries.update(me._id, id, modifier));
  });

  app.delete<IdParams>("/api/queries/:id", async (req, reply) => {
    const me = requireUser(req);
    await queries.remove(me._id, pathId(req.params.id));
    return reply.code(204).send();
  });

  app.post<IdParams>("/api/queries/:id/execute", async (req): Promise<ResponseOf<"POST /api/queries/:id/execute">> => {
    const me = requireUser(req);
    return wire(await queries.execute(me._id, pathId(req.params.id)));
  });

  app.get<IdParams>("/api/queries/:id/preview", async (req): Promise<ResponseOf<"GET /api/queries/:id/preview">> => {
    const me = requireUser(req);
    return queries.preview(me._id, pathId(req.params.id));
  });

  app.post<IdParams>("/api/queries/:id/csv", async (req): Promise<ResponseOf<"POST /api/queries/:id/csv">> => {
    const me = requireUser(req);
    const query = await queries.get(me._id, pathId(req.params.id));
    try {
      return await exec.csv(query);
    } catch (err) {
      if (err instanceof ExecutionFailure) throw executionFailed(err.stderr);
      throw err;
    }
  });

  app.post<IdParams>("/api/queries/:id/rwf-token", async (req): Promise<ResponseOf<"POST /api/queries/:id/rwf-token">> => {
    const me = requireUser(req);
    const query = await queries.get(me._id, pathId(req.params.id));
    try {
      const token = await exec.rwfToken(query);
      ctx.downloads.add(token, me._id);
      return { token, url: "/dump/" + token };
    } catch (err) {
      if (err instanceof ExecutionFailure) throw executionFailed(err.stderr);
      throw err;
    }
  });
}
