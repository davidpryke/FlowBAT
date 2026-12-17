// UserService (API.md §2.1, §2.6): Meteor accounts-password compatible users.
// Meteor stores services.password.bcrypt = bcrypt(sha256hex(password)).

import { createHash } from "node:crypto";

import type { NewUser, ProfileUpdate, SetPassword, UserDoc, UserUpdate } from "@flowbat/core";
import { applyUserDefaults, applyUserSetHooks, escapeRegexp, hasRole, randomId } from "@flowbat/core";
import bcrypt from "bcryptjs";
import type { UpdateFilter } from "mongodb";

import type { Collections } from "../db.js";
import { badRequest, conflict, forbidden, notFound, validation } from "../errors.js";
import type { LiveHub } from "../live.js";
import type { MailService } from "./mail.js";

export const BCRYPT_ROUNDS = 10;
/** Meteor's Accounts._options.passwordResetTokenExpirationInDays default. */
export const RESET_TOKEN_TTL_MS = 3 * 24 * 60 * 60 * 1000;
export const RESET_TOKEN_EXPIRED = "Request is expired, try again.";

export const sha256hex = (password: string): string => createHash("sha256").update(password, "utf8").digest("hex");

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(sha256hex(password), BCRYPT_ROUNDS);
}

export async function verifyPassword(user: Pick<UserDoc, "services">, password: string): Promise<boolean> {
  const hash = user.services?.password?.bcrypt;
  if (!hash) return false;
  return bcrypt.compare(sha256hex(password), hash);
}

const isDuplicateKey = (err: unknown): boolean => (err as { code?: number })?.code === 11000;

export class UserService {
  /** A hash to compare against for unknown e-mails, so timing does not reveal which addresses exist. */
  private readonly dummyHash: Promise<string>;

  constructor(
    private readonly c: Collections,
    private readonly live: LiveHub,
    private readonly mail: MailService,
    private readonly opts: { baseUrl: string; resetSchedule: () => void },
  ) {
    this.dummyHash = hashPassword(randomId());
  }

  list(): Promise<UserDoc[]> {
    return this.c.users.find({}).sort({ createdAt: 1 }).toArray();
  }

  async get(id: string): Promise<UserDoc> {
    const user = await this.c.users.findOne({ _id: id });
    if (!user) throw notFound("User not found");
    return user;
  }

  findById(id: string): Promise<UserDoc | null> {
    return this.c.users.findOne({ _id: id });
  }

  /** Meteor's findUserByEmail: case-insensitive. */
  findByEmail(email: string): Promise<UserDoc | null> {
    return this.c.users.findOne({ "emails.address": { $regex: "^" + escapeRegexp(email.trim()) + "$", $options: "i" } });
  }

  async count(): Promise<number> {
    return this.c.users.countDocuments({});
  }

  /** Login check. Returns the user or null ("Incorrect email or password"). */
  async authenticate(email: string, password: string): Promise<UserDoc | null> {
    const user = await this.findByEmail(email);
    if (!user) {
      await bcrypt.compare(sha256hex(password), await this.dummyHash);
      return null;
    }
    return (await verifyPassword(user, password)) ? user : null;
  }

  /** addNewUser: create in the Meteor shape, then send the "new user" e-mail. */
  async create(body: NewUser): Promise<UserDoc> {
    const email = body.email.toLowerCase();
    if (await this.findByEmail(email)) throw conflict("A user with this e-mail already exists");
    const user = applyUserDefaults({
      _id: randomId(),
      createdAt: new Date(),
      services: { password: { bcrypt: await hashPassword(body.password) } },
      emails: [{ address: email, verified: false }],
      profile: { name: body.name },
      group: body.group,
    });
    try {
      await this.c.users.insertOne(user);
    } catch (err) {
      if (isDuplicateKey(err)) throw conflict("A user with this e-mail already exists");
      throw err;
    }
    this.live.userChanged(user);
    await this.mail.sendNewUser(user, email, body.password);
    return user;
  }

  /** Admin edit (email -> emails.0.address, name -> profile.name (+initials), group). */
  async update(actor: UserDoc, id: string, body: UserUpdate): Promise<UserDoc> {
    const target = await this.get(id);
    const $set: Record<string, unknown> = {};
    if (body.email !== undefined && body.email !== target.emails?.[0]?.address) {
      if (actor._id === id) throw forbidden("You cannot change your own e-mail address");
      const other = await this.findByEmail(body.email);
      if (other && other._id !== id) throw conflict("A user with this e-mail already exists");
      $set["emails.0.address"] = body.email.toLowerCase();
    }
    if (body.group !== undefined && body.group !== target.group) {
      if (actor._id === id) throw forbidden("You cannot change your own group");
      $set.group = body.group;
    }
    if (body.name !== undefined) $set["profile.name"] = body.name;
    applyUserSetHooks($set);
    if (!Object.keys($set).length) return target;
    let user: UserDoc | null;
    try {
      user = await this.c.users.findOneAndUpdate({ _id: id }, { $set }, { returnDocument: "after" });
    } catch (err) {
      if (isDuplicateKey(err)) throw conflict("A user with this e-mail already exists");
      throw err;
    }
    if (!user) throw notFound("User not found");
    this.live.userChanged(user);
    return user;
  }

  /** Remove a user (not yourself). Their documents stay; scheduled queries are unscheduled. */
  async remove(actor: UserDoc, id: string): Promise<void> {
    if (actor._id === id) throw forbidden("You cannot remove yourself");
    await this.get(id);
    await this.c.users.deleteOne({ _id: id });
    const unscheduled = await this.c.queries.updateMany(
      { ownerId: id, $or: [{ executingInterval: { $gt: 0 } }, { executingAt: { $ne: null } }] },
      { $set: { executingInterval: 0, executingAt: null } },
    );
    await this.revokeSessions(id);
    this.live.userRemoved(id);
    if (unscheduled.modifiedCount) this.opts.resetSchedule();
  }

  /** setPassword: yourself (with currentPassword) or an admin for anyone. */
  async setPassword(actor: UserDoc, targetId: string, body: SetPassword, currentSessionId?: string): Promise<void> {
    const self = actor._id === targetId;
    if (!self && !hasRole(actor, "admin")) throw forbidden("Not allowed to change this user's password");
    const target = await this.get(targetId);
    if (self) {
      if (!body.currentPassword || !(await verifyPassword(target, body.currentPassword))) {
        throw validation(["currentPassword"], "Incorrect current password");
      }
    }
    await this.c.users.updateOne(
      { _id: targetId },
      {
        $set: { "services.password.bcrypt": await hashPassword(body.password) },
        $unset: { "services.password.reset": "", "services.resume.loginTokens": "" },
      } as UpdateFilter<UserDoc>,
    );
    // Like Accounts.setPassword: log the user out everywhere else.
    await this.revokeSessions(targetId, self ? currentSessionId : undefined);
  }

  async updateProfile(userId: string, body: ProfileUpdate): Promise<UserDoc> {
    const $set: Record<string, unknown> = {};
    if (body.numRecs !== undefined) $set["profile.numRecs"] = body.numRecs;
    if (body.locale !== undefined) $set["profile.locale"] = body.locale;
    if (body.isNew !== undefined) $set.isNew = body.isNew;
    if (!Object.keys($set).length) return this.get(userId);
    return this.writeAndPush(userId, { $set });
  }

  async addToDashboard(userId: string, queryId: string): Promise<UserDoc> {
    const q = await this.c.queries.countDocuments({ _id: queryId, ownerId: userId, isQuick: false }, { limit: 1 });
    if (!q) throw notFound("Query not found");
    return this.writeAndPush(userId, { $addToSet: { "profile.dashboardQueryIds": queryId } } as UpdateFilter<UserDoc>);
  }

  removeFromDashboard(userId: string, queryId: string): Promise<UserDoc> {
    return this.writeAndPush(userId, { $pull: { "profile.dashboardQueryIds": queryId } } as UpdateFilter<UserDoc>);
  }

  /** Accounts.forgotPassword: store a reset token (Meteor's shape) and e-mail the link. Silent if unknown. */
  async forgotPassword(email: string): Promise<void> {
    const user = await this.findByEmail(email);
    if (!user) return;
    const address = user.emails.find((e) => e.address.toLowerCase() === email.toLowerCase())?.address ?? email;
    const token = randomId(43);
    await this.c.users.updateOne(
      { _id: user._id },
      { $set: { "services.password.reset": { token, email: address, when: new Date(), reason: "reset" } } },
    );
    await this.mail.sendResetPassword(user, address, this.opts.baseUrl + "/reset-password/" + token);
  }

  /** Accounts.resetPassword: returns the user to log in. */
  async resetPassword(token: string, password: string, now: Date = new Date()): Promise<UserDoc> {
    const user = await this.c.users.findOne({ "services.password.reset.token": token });
    const reset = user?.services?.password?.reset;
    if (!user || !reset || !(reset.when instanceof Date) || now.getTime() - reset.when.getTime() > RESET_TOKEN_TTL_MS) {
      throw badRequest(RESET_TOKEN_EXPIRED);
    }
    const $set: Record<string, unknown> = { "services.password.bcrypt": await hashPassword(password) };
    const idx = user.emails.findIndex((e) => e.address === reset.email);
    if (idx >= 0) $set[`emails.${idx}.verified`] = true;
    await this.c.users.updateOne(
      { _id: user._id, "services.password.reset.token": token },
      { $set, $unset: { "services.password.reset": "", "services.resume.loginTokens": "" } } as UpdateFilter<UserDoc>,
    );
    await this.revokeSessions(user._id);
    const updated = await this.get(user._id);
    this.live.userChanged(updated);
    return updated;
  }

  /** Delete the user's stored sessions (except one) and close their live sockets. */
  async revokeSessions(userId: string, exceptSessionId?: string): Promise<void> {
    const filter: Record<string, unknown> = { userId };
    if (exceptSessionId) filter._id = { $ne: exceptSessionId };
    await this.c.sessions.deleteMany(filter);
    this.live.closeUser(userId, exceptSessionId);
  }

  private async writeAndPush(userId: string, update: UpdateFilter<UserDoc>): Promise<UserDoc> {
    const user = await this.c.users.findOneAndUpdate({ _id: userId }, update, { returnDocument: "after" });
    if (!user) throw notFound("User not found");
    this.live.userChanged(user);
    return user;
  }
}
