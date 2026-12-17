// Port of the remaining share.* transformation classes (lib/transformations.coffee):
// share.IPSet, share.Tuple and share.User. Plain functions instead of classes so
// they work on JSON from the API as well as on MongoDB documents.

import type { UserDoc } from "./types.js";

interface Named {
  _id: string;
  name?: string;
}

/** ipset.displayName() / tuple.displayName() */
export const setDisplayName = (doc: Named): string => doc.name || "#" + doc._id;
/** ipset.objectSelectName() / tuple.objectSelectName(): label in the builder's set pickers. */
export const objectSelectName = setDisplayName;
/** ipset.objectSelectValue() / tuple.objectSelectValue() */
export const objectSelectValue = (doc: Named): string => doc._id;
/** ipset.path() */
export const ipsetPath = (doc: { _id: string }): string => "/ipset/" + doc._id;
/** tuple.path() */
export const tuplePath = (doc: { _id: string }): string => "/tuple/" + doc._id;

export interface UserNameParts {
  email: string | undefined;
  name: string;
  firstName: string;
  lastName: string;
}

/** share.User: e-mail and name parts (setupConfig greets the admin by firstName). */
export function userNameParts(user: Pick<UserDoc, "emails" | "profile">): UserNameParts {
  const name = user.profile?.name ?? "";
  const words = name.split(" ");
  return {
    email: user.emails?.[0]?.address,
    name,
    firstName: words.slice(0, 1).join(" "),
    lastName: words.slice(1).join(" "),
  };
}
