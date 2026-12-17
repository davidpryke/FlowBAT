// The FlowBAT API server (Plan B, stage B3). See docs/modernization/API.md.

import { existsSync } from "node:fs";
import path from "node:path";

import fastifyCookie from "@fastify/cookie";
import fastifyCsrf from "@fastify/csrf-protection";
import fastifyMongo from "@fastify/mongodb";
import fastifyRateLimit from "@fastify/rate-limit";
import fastifySession from "@fastify/session";
import fastifyStatic from "@fastify/static";
import fastifyWebsocket from "@fastify/websocket";
import { setDefaultIdentityFile } from "@flowbat/core";
import type { ResponseOf } from "@flowbat/core/api";
import { SESSION_COOKIE } from "@flowbat/core/api";
import Fastify from "fastify";
import type { FastifyInstance, FastifyServerOptions } from "fastify";
import { MongoClient } from "mongodb";
import type { Transporter } from "nodemailer";

import type { Context } from "./context.js";
import { createContext } from "./context.js";
import { collections, ensureConfig, ensureIndexes } from "./db.js";
import { ApiError, installErrorHandler, notFound } from "./errors.js";
import { adminRoutes } from "./routes/admin.js";
import { authRoutes } from "./routes/auth.js";
import { liveRoutes } from "./routes/live.js";
import { queryRoutes } from "./routes/queries.js";
import { setRoutes } from "./routes/sets.js";
import type { Runner } from "./run.js";
import { createShellRunner } from "./run.js";
import type { Timers } from "./services/scheduler.js";
import { MongoSessionStore } from "./sessionStore.js";
import type { Settings } from "./settings.js";

export const VERSION = "2.0.0-alpha.0";

declare module "fastify" {
  interface FastifyInstance {
    flowbat: Context;
  }
}

export interface AppOptions {
  settings: Settings;
  /** Shell runner (default: /bin/sh -c). Tests inject scripted runners. */
  run?: Runner;
  /** An already connected client (tests share one); otherwise one is created from settings.mongoUrl. */
  mongoClient?: MongoClient;
  /** nodemailer transport override (null = never send). */
  mailTransport?: Transporter | null;
  logger?: FastifyServerOptions["logger"];
  /** Start the scheduler, cleanup and the reload of stale queries on ready (default true). */
  background?: boolean;
  schedulerTimers?: Timers;
  /** Fastify trustProxy (default: loopback, for nginx from flowbat_https.sh). */
  trustProxy?: FastifyServerOptions["trustProxy"];
}

const UNSAFE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export async function buildApp(opts: AppOptions): Promise<FastifyInstance> {
  const { settings } = opts;
  const app = Fastify({
    logger: opts.logger ?? false,
    trustProxy: opts.trustProxy ?? ["127.0.0.1", "::1"],
    bodyLimit: 4 * 1024 * 1024,
  });

  setDefaultIdentityFile(settings.sshIdentity);

  // An empty body on a JSON request is "no body" (POST /logout, /execute, ...), not a 400.
  app.removeContentTypeParser("application/json");
  app.addContentTypeParser("application/json", { parseAs: "string" }, (_req, body, done) => {
    const text = String(body);
    if (!text.trim()) return done(null, undefined);
    try {
      done(null, JSON.parse(text));
    } catch {
      done(new ApiError(400, "bad_request", "Malformed JSON body"), undefined);
    }
  });

  // ---------------------------------------------------------------- MongoDB
  const ownsClient = !opts.mongoClient;
  const client = opts.mongoClient ?? new MongoClient(settings.mongoUrl, { appName: "flowbat" });
  if (ownsClient) await client.connect();
  await app.register(fastifyMongo, { client, forceClose: ownsClient });
  const c = collections(client.db());
  await ensureIndexes(c);
  await ensureConfig(c);

  const ctx = createContext({
    settings,
    c,
    run: opts.run ?? createShellRunner(),
    log: app.log,
    mailTransport: opts.mailTransport,
    timers: opts.schedulerTimers,
  });
  app.decorate("flowbat", ctx);

  // ---------------------------------------------------------------- session, CSRF, rate limit, websocket
  const secure = settings.baseUrl.startsWith("https:");
  await app.register(fastifyCookie, { secret: settings.sessionSecret });
  await app.register(fastifySession, {
    secret: settings.sessionSecret,
    cookieName: SESSION_COOKIE,
    cookie: { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: 14 * 24 * 60 * 60 * 1000 },
    saveUninitialized: false,
    rolling: false,
    store: new MongoSessionStore(c),
  });
  // The CSRF secret lives in its own signed cookie, so it survives the session regeneration at login.
  await app.register(fastifyCsrf, {
    sessionPlugin: "@fastify/cookie",
    cookieKey: "flowbat.csrf",
    cookieOpts: { httpOnly: true, sameSite: "lax", secure, path: "/", signed: true },
  });
  await app.register(fastifyRateLimit, {
    global: false,
    errorResponseBuilder: (_req, rl) => new ApiError(429, "rate_limited", `Too many attempts, try again in ${rl.after}`),
  });
  await app.register(fastifyWebsocket, { options: { maxPayload: 64 * 1024 } });

  installErrorHandler(app);

  app.addHook("onRequest", (req, reply, done) => {
    if (!UNSAFE_METHODS.has(req.method)) return done();
    app.csrfProtection(req, reply, done);
  });

  app.decorateRequest("user", null);
  app.addHook("preHandler", async (req) => {
    const userId = req.session?.get("userId");
    if (!userId) return;
    const user = await ctx.users.findById(userId);
    if (user) req.user = user;
    else await req.session.destroy(); // the user was removed
  });

  // ---------------------------------------------------------------- routes
  app.get("/api/health", async (): Promise<ResponseOf<"GET /api/health">> => ({ ok: true, version: VERSION }));
  authRoutes(app, ctx);
  queryRoutes(app, ctx);
  setRoutes(app, ctx);
  adminRoutes(app, ctx);
  liveRoutes(app, ctx);

  // ---------------------------------------------------------------- the SPA
  const webDist = settings.webDist && existsSync(path.join(settings.webDist, "index.html")) ? settings.webDist : null;
  if (webDist) {
    await app.register(fastifyStatic, {
      root: webDist,
      index: ["index.html"],
      setHeaders: (reply, file) => {
        const immutable = file.includes(`${path.sep}assets${path.sep}`);
        reply.header("cache-control", immutable ? "public, max-age=31536000, immutable" : "no-cache");
      },
    });
  }
  app.setNotFoundHandler((req, reply) => {
    const url = req.url.split("?", 1)[0] ?? "";
    const isApi = url === "/api" || url.startsWith("/api/") || url.startsWith("/dump/");
    if (webDist && !isApi && (req.method === "GET" || req.method === "HEAD")) {
      return reply.header("cache-control", "no-cache").sendFile("index.html");
    }
    return reply.code(404).send(notFound("Route not found").toBody());
  });

  // ---------------------------------------------------------------- lifecycle
  if (opts.background ?? true) {
    app.addHook("onReady", async () => {
      await startBackground(ctx, app.log);
    });
  }
  app.addHook("preClose", async () => {
    ctx.scheduler.stop();
    ctx.cleanup.stop();
    ctx.live.closeAll();
    await Promise.race([ctx.exec.whenIdle(), new Promise((r) => setTimeout(r, 5000).unref())]);
  });

  return app;
}

/** API.md §3.6 "Startup": scheduler, cleanup, and re-run queries left stale by a shutdown. */
export async function startBackground(ctx: Context, log: { info: (o: unknown, m?: string) => void }): Promise<void> {
  ctx.cleanup.start();
  await ctx.scheduler.execute();
  const stale = await ctx.c.queries.find({ isOutputStale: true }).toArray();
  if (stale.length) log.info({ count: stale.length }, "re-running queries left stale at shutdown");
  for (const q of stale) void ctx.exec.load(q);
}
