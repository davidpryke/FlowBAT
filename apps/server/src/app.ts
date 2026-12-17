// Placeholder Fastify app (Plan B stage B1). The server agent replaces this with
// the full API defined in @flowbat/core's api.ts (see docs/modernization/API.md).
import Fastify from "fastify";
import type { FastifyInstance } from "fastify";
import type { ResponseOf } from "@flowbat/core/api";

export const VERSION = "2.0.0-alpha.0";

export function buildApp(): FastifyInstance {
  const app = Fastify({ logger: false });
  app.get("/api/health", async (): Promise<ResponseOf<"GET /api/health">> => ({ ok: true, version: VERSION }));
  return app;
}
