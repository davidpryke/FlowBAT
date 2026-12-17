// Port of lib/security.coffee (share.Security). hasRole takes the user document
// instead of reading Meteor.users, so it works on server and client alike.

import type { UserDoc, UserGroup } from "./types.js";

export type Role = "admin" | "analyst";

/**
 * effectiveRoles[role] = the groups that hold `role`.
 * Note the original's naming: it is keyed by ROLE and lists GROUPS, but hasRole
 * indexes it with the user's group (`effectiveRoles[user.group]`) and checks
 * whether the role is in that list. Because both lists are ["admin", "analyst"],
 * that means **any user whose group is "admin" or "analyst" has every role**,
 * including "admin". This file reproduces the original lookup exactly and
 * flags the consequence; see ROLE_MODEL_NOTE.
 */
export const EFFECTIVE_ROLES: Readonly<Record<UserGroup, readonly Role[]>> = {
  admin: ["admin", "analyst"],
  analyst: ["admin", "analyst"],
};

export const ROLE_MODEL_NOTE =
  "In FlowBAT 1.5.3, share.Security.effectiveRoles.analyst = ['admin', 'analyst'], so analysts passed every " +
  "hasRole(userId, 'admin') check. The TypeScript port uses ROLE_GRANTS (admin -> admin+analyst, analyst -> analyst), " +
  "which is what the UI (admin-only menus, analysts see /profile) and the Plan's verification step 10 expect.";

/** Roles granted to each group in the TypeScript port (deliberate fix, see ROLE_MODEL_NOTE). */
export const ROLE_GRANTS: Readonly<Record<UserGroup, readonly Role[]>> = {
  admin: ["admin", "analyst"],
  analyst: ["analyst"],
};

/** share.Security.groups(): the selectable user groups. */
export function groups(): UserGroup[] {
  return Object.keys(ROLE_GRANTS) as UserGroup[];
}

export function isGroup(value: unknown): value is UserGroup {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(ROLE_GRANTS, value);
}

/** share.Security.hasRole(userId, role), given the user document (or null/undefined). */
export function hasRole(user: Pick<UserDoc, "group"> | null | undefined, role: Role): boolean {
  if (!user || !isGroup(user.group)) return false;
  return ROLE_GRANTS[user.group].includes(role);
}

/** The original lookup, kept for reference and tests. */
export function hasRoleLegacy(user: Pick<UserDoc, "group"> | null | undefined, role: Role): boolean {
  if (!user || !isGroup(user.group)) return false;
  return EFFECTIVE_ROLES[user.group].includes(role);
}

/** share.Security.userIdCanChangeUserGroupOrRemove: admins may change/remove anyone but themselves. */
export function canChangeUserGroupOrRemove(
  actor: Pick<UserDoc, "_id" | "group"> | null | undefined,
  target: { _id: string },
): boolean {
  return !!actor && actor._id !== target._id && hasRole(actor, "admin");
}
