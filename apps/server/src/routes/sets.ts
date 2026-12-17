// /api/ipsets/* and /api/tuples/* (API.md §2.4).

import { IPSetCreateSchema, IPSetUpdateSchema, TupleCreateSchema, TupleUpdateSchema } from "@flowbat/core";
import type { FastifyInstance } from "fastify";

import { pathId, requireUser, wire } from "../auth.js";
import type { Context } from "../context.js";

type IdParams = { Params: { id: string } };

export function setRoutes(app: FastifyInstance, ctx: Context): void {
  for (const [prefix, service, createSchema, updateSchema] of [
    ["/api/ipsets", ctx.ipsets, IPSetCreateSchema, IPSetUpdateSchema],
    ["/api/tuples", ctx.tuples, TupleCreateSchema, TupleUpdateSchema],
  ] as const) {
    app.get(prefix, async (req) => wire(await service.list(requireUser(req)._id)));

    app.post(prefix, async (req) => {
      const me = requireUser(req);
      return wire(await service.create(me._id, createSchema.parse(req.body ?? {})));
    });

    app.get<IdParams>(prefix + "/:id", async (req) => {
      const me = requireUser(req);
      return wire(await service.get(me._id, pathId(req.params.id)));
    });

    app.patch<IdParams>(prefix + "/:id", async (req) => {
      const me = requireUser(req);
      const id = pathId(req.params.id);
      await service.get(me._id, id);
      return wire(await service.update(me._id, id, updateSchema.parse(req.body ?? {})));
    });

    app.delete<IdParams>(prefix + "/:id", async (req, reply) => {
      const me = requireUser(req);
      await service.remove(me._id, pathId(req.params.id));
      return reply.code(204).send();
    });
  }
}
