// Port of the before.insert default hooks in common/*.defaults.coffee.
// The server applies these on insert (they used to run as collection hooks on
// both client and server).

import { RWCOUNT_FIELDS, RWCUT_FIELDS, RWSTATS_VALUES } from "./constants.js";
import { formatUtc, now } from "./dates.js";
import { randomId } from "./ids.js";
import type { ConfigDoc, IPSetDoc, QueryDoc, TupleDoc, UserDoc, UserProfile } from "./types.js";

/** share.queryBlankValues: cleared whenever interface/output/presentation change or a query is re-run. */
export const QUERY_BLANK_VALUES = Object.freeze({ result: "", error: "" });

/** share.queryResetValues: paging/sorting reset when a query is (re-)executed from the form. */
export const QUERY_RESET_VALUES = Object.freeze({
  startRecNum: 1,
  sortField: "",
  sortReverse: true,
  chartHiddenFields: [] as string[],
});

export const queryBlankValues = (): { result: string; error: string } => ({ ...QUERY_BLANK_VALUES });
export const queryResetValues = (): {
  startRecNum: number;
  sortField: string;
  sortReverse: boolean;
  chartHiddenFields: string[];
} => ({
  ...QUERY_RESET_VALUES,
  chartHiddenFields: [],
});

/** Fresh copy of every query default except _id/ownerId/timestamps/name. */
export function queryDefaultValues(at: Date = now()): Omit<QueryDoc, "_id" | "ownerId" | "createdAt" | "updatedAt"> {
  return {
    name: "",
    cmd: "",
    exclusionsCmd: "",
    startDateType: "interval",
    startDateOffsetEnabled: false,
    startDateOffset: "60",
    startDateEnabled: true,
    startDate: formatUtc(at, "YYYY/MM/DD:HH"),
    endDateEnabled: false,
    endDate: "",
    sensorEnabled: false,
    sensor: "",
    typesEnabled: false,
    types: [],
    daddressEnabled: false,
    daddress: "",
    saddressEnabled: false,
    saddress: "",
    anyAddressEnabled: false,
    anyAddress: "",
    dipSetEnabled: false,
    dipSet: null,
    sipSetEnabled: false,
    sipSet: null,
    anySetEnabled: false,
    anySet: null,
    tupleFileEnabled: false,
    tupleFile: null,
    tupleDirectionEnabled: false,
    tupleDirection: "",
    tupleDelimiterEnabled: false,
    tupleDelimiter: "",
    tupleFieldsEnabled: false,
    tupleFields: "",
    dportEnabled: false,
    dport: "",
    sportEnabled: false,
    sport: "",
    aportEnabled: false,
    aport: "",
    dccEnabled: false,
    dcc: [],
    sccEnabled: false,
    scc: [],
    protocolEnabled: true,
    protocol: "0-255",
    flagsAllEnabled: false,
    flagsAll: "",
    activeTimeEnabled: false,
    activeTime: "",
    additionalParametersEnabled: false,
    additionalParameters: "",
    additionalExclusionsCmdEnabled: false,
    additionalExclusionsCmd: "",
    fields: [
      "sIP",
      "dIP",
      "sPort",
      "dPort",
      "protocol",
      "packets",
      "bytes",
      "flags",
      "sTime",
      "duration",
      "eTime",
      "sensor",
    ],
    fieldsOrder: [...RWCUT_FIELDS],
    rwstatsDirection: "top",
    rwstatsMode: "count",
    rwstatsCountModeValue: "10",
    rwstatsThresholdModeValue: "",
    rwstatsPercentageModeValue: "",
    rwstatsBinTimeEnabled: false,
    rwstatsBinTime: "60",
    rwstatsFields: [],
    rwstatsFieldsOrder: [...RWCUT_FIELDS],
    rwstatsValues: [],
    rwstatsValuesOrder: [...RWSTATS_VALUES, ...RWCUT_FIELDS],
    rwstatsPrimaryValue: "",
    rwstatsCmd: "",
    rwcountBinSizeEnabled: false,
    rwcountBinSize: "",
    rwcountLoadSchemeEnabled: false,
    rwcountLoadScheme: "",
    rwcountSkipZeroes: true,
    rwcountFields: [...RWCOUNT_FIELDS],
    rwcountCmd: "",
    interface: "cmd",
    output: "rwcut",
    presentation: "table",
    chartType: "LineChart",
    chartHeight: 400,
    expandedFieldsets: ["time"],
    executingInterval: 0,
    executingAt: null,
    isInputStale: false,
    isOutputStale: false,
    isUTC: true,
    isQuick: false,
    isNew: true,
    ...queryBlankValues(),
    ...queryResetValues(),
  };
}

/** underscore _.defaults: fill keys whose value is `undefined`. Mutates and returns `target`. */
export function fillDefaults<T extends object>(target: T, ...sources: object[]): T {
  const t = target as Record<string, unknown>;
  for (const source of sources) {
    for (const [key, value] of Object.entries(source)) {
      if (t[key] === undefined) t[key] = value;
    }
  }
  return target;
}

/**
 * Default name for a new document: `prefix`, or `prefix (N)` where N is the number
 * of existing documents whose name matches /^prefix/i. The original hook ran first
 * in the browser's minimongo, which only held the user's own documents, so the
 * server should count the OWNER's documents. `existingCount` is supplied by the caller.
 */
export function numberedName(prefix: string, existingCount: number): string {
  return existingCount ? `${prefix} (${existingCount})` : prefix;
}

export const NEW_QUERY_NAME_PREFIX = "New query";
export const NEW_IPSET_NAME_PREFIX = "New IP Set";
export const NEW_TUPLE_NAME_PREFIX = "New Tuple File";

export interface InsertContext {
  userId: string;
  /** Count of existing documents whose name matches /^<prefix>/i (only consulted when the name is empty). */
  existingNameCount?: number;
  /** Id generator for documents without _id (default: randomId()). */
  generateId?: () => string;
  now?: Date;
}

/**
 * Queries before.insert hook: fills every missing field with its default, then
 * names the query "New query" / "New query (N)" if it has no name. Mutates `doc`.
 */
export function applyQueryDefaults(doc: Partial<QueryDoc>, ctx: InsertContext): QueryDoc {
  const at = ctx.now ?? now();
  doc._id = doc._id || (ctx.generateId ?? randomId)();
  fillDefaults(doc, { ...queryDefaultValues(at), ownerId: ctx.userId, updatedAt: at, createdAt: at });
  if (!doc.name) doc.name = numberedName(NEW_QUERY_NAME_PREFIX, ctx.existingNameCount ?? 0);
  return doc as QueryDoc;
}

function applySetDefaults(doc: Partial<IPSetDoc>, ctx: InsertContext, prefix: string): IPSetDoc {
  const at = ctx.now ?? now();
  doc._id = doc._id || (ctx.generateId ?? randomId)();
  fillDefaults(doc, {
    name: "",
    note: "",
    contents: "",
    isOutputStale: true,
    isNew: true,
    ownerId: ctx.userId,
    updatedAt: at,
    createdAt: at,
  });
  if (!doc.name) doc.name = numberedName(prefix, ctx.existingNameCount ?? 0);
  return doc as IPSetDoc;
}

/** IPSets before.insert hook. */
export const applyIPSetDefaults = (doc: Partial<IPSetDoc>, ctx: InsertContext): IPSetDoc =>
  applySetDefaults(doc, ctx, NEW_IPSET_NAME_PREFIX);

/** Tuples before.insert hook. */
export const applyTupleDefaults = (doc: Partial<TupleDoc>, ctx: InsertContext): TupleDoc =>
  applySetDefaults(doc, ctx, NEW_TUPLE_NAME_PREFIX);

/** getInitials (common/users.defaults.coffee): first two letters of one word, else initials of the first two words. */
export function getInitials(name: string): string {
  const firstWords = name.replace(/\s+/g, " ").trim().split(" ").slice(0, 2);
  const letters =
    firstWords.length < 2 ? (firstWords[0] ?? "").substring(0, 2) : firstWords.map((w) => w.charAt(0)).join("");
  return letters.toUpperCase();
}

/** Users before.insert hook. Mutates `user`. */
export function applyUserDefaults(
  user: Partial<Omit<UserDoc, "profile">> & { profile: Partial<UserProfile> },
): UserDoc {
  fillDefaults(user, { isNew: true, isInvitation: false, invitations: [] });
  fillDefaults(user.profile, { numRecs: 10, dashboardQueryIds: [], isRealName: false });
  if (user.profile.name) user.profile.initials = getInitials(user.profile.name);
  return user as unknown as UserDoc;
}

/**
 * Users before.update hook: keeps profile.initials in sync with profile.name in a
 * `$set` (either `profile` as an object or the dotted `profile.name`). Mutates `$set`.
 */
export function applyUserSetHooks($set: Record<string, unknown>): Record<string, unknown> {
  const profile = $set.profile as Partial<UserProfile> | undefined;
  if (profile?.name) profile.initials = getInitials(profile.name);
  const dotted = $set["profile.name"];
  if (typeof dotted === "string" && dotted) $set["profile.initials"] = getInitials(dotted);
  return $set;
}

/** The config document created on first start (server/fixtures.coffee loadFixturesForIncompleteSetup). */
export function initialConfig(): ConfigDoc {
  return { _id: "Default", isSetupComplete: false, isNew: false };
}
