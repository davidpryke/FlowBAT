// /api/auth/* and /api/setup/* (API.md §2.1, §2.2).

import {
  ForgotPasswordSchema,
  LoginSchema,
  ProfileUpdateSchema,
  ResetPasswordSchema,
  SetupAdminSchema,
} from "@flowbat/core";
import type { ResponseOf } from "@flowbat/core/api";
import { toUserDto } from "@flowbat/core/api";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";

import { KeyedRateLimiter, pathId, requireAdmin, requireLogin } from "../auth.js";
import type { Context } from "../context.js";
import { conflict, unauthorized } from "../errors.js";

export async function logIn(req: FastifyRequest, userId: string): Promise<void> {
  await req.session.regenerate();
  req.session.set("userId", userId);
  await req.session.save();
}

export function authRoutes(app: FastifyInstance, ctx: Context): void {
  const { users, config, live } = ctx;
  const limit = ctx.settings.loginRateLimit;
  const perEmail = new KeyedRateLimiter(limit);
  const rateLimit = { max: limit, timeWindow: 60 * 1000 };

  app.get("/api/auth/csrf", async (_req, reply): Promise<ResponseOf<"GET /api/auth/csrf">> => {
    return { token: reply.generateCsrf() };
  });

  app.get("/api/auth/me", async (req): Promise<ResponseOf<"GET /api/auth/me">> => {
    return { user: req.user ? toUserDto(req.user) : null };
  });

  app.post("/api/auth/login", { config: { rateLimit } }, async (req): Promise<ResponseOf<"POST /api/auth/login">> => {
    const body = LoginSchema.parse(req.body);
    perEmail.hit(body.email);
    const user = await users.authenticate(body.email, body.password);
    if (!user) throw unauthorized("Incorrect email or password");
    await logIn(req, user._id);
    return { user: toUserDto(user) };
  });

  app.post("/api/auth/logout", async (req, reply: FastifyReply) => {
    const sid = req.session.sessionStoreId;
    await req.session.destroy();
    live.closeSession(sid);
    return reply.code(204).send();
  });

  app.post("/api/auth/forgot-password", { config: { rateLimit } }, async (req, reply) => {
    const body = ForgotPasswordSchema.parse(req.body);
    perEmail.hit(body.email);
    await users.forgotPassword(body.email);
    return reply.code(204).send();
  });

  app.post(
    "/api/auth/reset-password",
    { config: { rateLimit } },
    async (req): Promise<ResponseOf<"POST /api/auth/reset-password">> => {
      const body = ResetPasswordSchema.parse(req.body);
      const user = await users.resetPassword(body.token, body.password);
      await logIn(req, user._id);
      return { user: toUserDto(user) };
    },
  );

  app.patch("/api/auth/me/profile", async (req): Promise<ResponseOf<"PATCH /api/auth/me/profile">> => {
    const me = requireLogin(req);
    const body = ProfileUpdateSchema.parse(req.body ?? {});
    return { user: toUserDto(await users.updateProfile(me._id, body)) };
  });

  app.put<{ Params: { queryId: string } }>(
    "/api/auth/me/dashboard/:queryId",
    async (req): Promise<ResponseOf<"PUT /api/auth/me/dashboard/:queryId">> => {
      const me = requireLogin(req);
      return { user: toUserDto(await users.addToDashboard(me._id, pathId(req.params.queryId))) };
    },
  );

  app.delete<{ Params: { queryId: string } }>(
    "/api/auth/me/dashboard/:queryId",
    async (req): Promise<ResponseOf<"DELETE /api/auth/me/dashboard/:queryId">> => {
      const me = requireLogin(req);
      return { user: toUserDto(await users.removeFromDashboard(me._id, pathId(req.params.queryId))) };
    },
  );

  // ------------------------------------------------------------ setup

  app.get("/api/setup/status", async (): Promise<ResponseOf<"GET /api/setup/status">> => config.status());

  app.post("/api/setup/admin", { config: { rateLimit } }, async (req): Promise<ResponseOf<"POST /api/setup/admin">> => {
    const status = await config.status();
    if (status.isSetupComplete || status.hasUsers) throw conflict("Setup has already been done");
    const body = SetupAdminSchema.parse(req.body);
    const user = await users.create({ ...body, group: "admin" });
    await logIn(req, user._id);
    return { user: toUserDto(user) };
  });

  app.post("/api/setup/complete", async (req): Promise<ResponseOf<"POST /api/setup/complete">> => {
    requireAdmin(req);
    return config.completeSetup();
  });
}
