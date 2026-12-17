// Auth levels of the Endpoints table (API.md §1).

import type { UserDoc } from "@flowbat/core";
import { hasRole, ID_REGEX } from "@flowbat/core";
import type { Wire } from "@flowbat/core/api";
import type { FastifyRequest } from "fastify";

import { ApiError, forbidden, notFound, unauthorized } from "./errors.js";

declare module "fastify" {
  interface FastifyRequest {
    /** The logged-in user (loaded from the session on every request), or null. */
    user: UserDoc | null;
  }
  interface Session {
    userId?: string;
  }
}

/** Logged in (any or no group): own profile, own password, logout. */
export function requireLogin(req: FastifyRequest): UserDoc {
  if (!req.user) throw unauthorized();
  return req.user;
}

/** `user` level: logged in with a group (admin or analyst). A user without a group only reaches public endpoints and their own profile. */
export function requireUser(req: FastifyRequest): UserDoc {
  const user = requireLogin(req);
  if (!hasRole(user, "analyst")) throw forbidden("Your account has no group");
  return user;
}

/** `admin` level. */
export function requireAdmin(req: FastifyRequest): UserDoc {
  const user = requireLogin(req);
  if (!hasRole(user, "admin")) throw forbidden("Administrators only");
  return user;
}

/** A path id that fails ID_REGEX is a 404 (API.md §1 "Ids"). */
export function pathId(value: string | undefined): string {
  if (!value || !ID_REGEX.test(value)) throw notFound();
  return value;
}

/** Dates become ISO strings when Fastify serialises the document. */
export const wire = <T>(doc: T): Wire<T> => doc as unknown as Wire<T>;

/** A fixed-window counter (per e-mail address) next to @fastify/rate-limit's per-IP limit. */
export class KeyedRateLimiter {
  private readonly hits = new Map<string, { count: number; reset: number }>();

  constructor(
    private readonly max: number,
    private readonly windowMs = 60 * 1000,
  ) {}

  hit(key: string, now = Date.now()): void {
    if (this.hits.size > 10000) {
      for (const [k, v] of this.hits) if (v.reset <= now) this.hits.delete(k);
    }
    const k = key.toLowerCase();
    let entry = this.hits.get(k);
    if (!entry || entry.reset <= now) {
      entry = { count: 0, reset: now + this.windowMs };
      this.hits.set(k, entry);
    }
    entry.count++;
    if (entry.count > this.max) throw new ApiError(429, "rate_limited", "Too many attempts, try again later");
  }
}
