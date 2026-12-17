// Meteor-compatible document ids.

/** Meteor Random.id() alphabet ("unmistakable" characters). */
export const UNMISTAKABLE_CHARS = "23456789ABCDEFGHJKLMNPQRSTWXYZabcdefghijkmnopqrstuvwxyz";

/** A Random.id()-style id: 17 characters from UNMISTAKABLE_CHARS. */
export const METEOR_ID_REGEX = /^[23456789ABCDEFGHJKLMNPQRSTWXYZabcdefghijkmnopqrstuvwxyz]{17}$/;

/**
 * Any id the app accepts from a client or finds in a migrated database. Besides
 * Random.id() values, FlowBAT's fixtures used verbose ids ("Default",
 * "ChrisSanders", "Dashboard1"), which Match.App.Id allowed through
 * share.fixtureIds. This pattern admits both while keeping ids shell-safe
 * (security addendum item 6).
 */
export const ID_REGEX = /^[A-Za-z0-9]{1,64}$/;

export function isValidId(value: unknown): value is string {
  return typeof value === "string" && ID_REGEX.test(value);
}

type RandomSource = (bytes: Uint8Array) => Uint8Array;

const defaultRandom: RandomSource = (bytes) => {
  const c = (globalThis as { crypto?: { getRandomValues?: (b: Uint8Array) => Uint8Array } }).crypto;
  if (!c?.getRandomValues) throw new Error("No crypto.getRandomValues available");
  return c.getRandomValues(bytes);
};

/** Generate a Meteor Random.id() compatible id (17 chars, ~99 bits). */
export function randomId(length = 17, random: RandomSource = defaultRandom): string {
  const alphabet = UNMISTAKABLE_CHARS;
  // Rejection sampling: 256 % 55 != 0, so drop bytes >= 220 (= 4 * 55) to avoid bias.
  const limit = Math.floor(256 / alphabet.length) * alphabet.length;
  let id = "";
  while (id.length < length) {
    for (const b of random(new Uint8Array(length * 2))) {
      if (b < limit) id += alphabet[b % alphabet.length];
      if (id.length === length) break;
    }
  }
  return id;
}
