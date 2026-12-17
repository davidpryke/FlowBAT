// zod schemas mirroring the check() patterns in server/security/*.coffee,
// server/methods.coffee and server/execution.coffee, plus the validation the
// security addendum adds (item 4: config values; item 6: id formats).
//
// Conventions:
//  - Object patterns in check() reject unknown keys, so these are strictObject.
//  - `updatedAt` / `createdAt` / `ownerId` / `_id` are set by the server, never
//    accepted from clients (the original let the before-hooks add them).
//  - Existence checks (Match.App.UserId/IPSetId/TupleId/QueryId) need the
//    database; the schemas check the FORMAT and the server checks existence and
//    ownership (see API.md).

import { z } from "zod";

import { QUERY_TYPES } from "./constants.js";
import { ID_REGEX } from "./ids.js";
import { EMAIL_REGEX } from "./regexps.js";
import { groups } from "./security.js";

// ---------------------------------------------------------------- primitives

/** Match.App.Id (format only; also admits the verbose fixture ids, see ids.ts). */
export const IdSchema = z.string().regex(ID_REGEX, "Invalid ID");
/** Match.OneOf(null, Match.App.IPSetId) / TupleId: format here, existence on the server. */
export const NullableRefSchema = z.union([z.null(), IdSchema]);
/** Match.App.Email */
export const EmailSchema = z.string().trim().toLowerCase().regex(EMAIL_REGEX, "Invalid email");
/** Match.App.InArray(share.Security.groups()) */
export const GroupSchema = z.enum(groups() as ["admin", "analyst"]);
const Int = z.number().int();
const Str = z.string();
const StrArr = z.array(z.string());

// ---------------------------------------------------------------- queries

export const QueryInterfaceSchema = z.enum(["builder", "cmd"]);
export const QueryOutputSchema = z.enum(["rwcut", "rwstats", "rwcount"]);
export const QueryPresentationSchema = z.enum(["table", "chart"]);

/**
 * Every field a client may $set on a query (server/security/queries.coffee
 * update rule), all optional. Deliberate tightenings, documented in API.md:
 *  - interface/output/presentation/rwstatsDirection/rwstatsMode/startDateType are
 *    enums of the values the UI produces (the original accepted any String).
 *  - executingInterval >= 0; chartHeight >= 0; startRecNum >= 1.
 *  - executingAt and updatedAt are server-computed (not accepted).
 */
export const QuerySetSchema = z
  .strictObject({
    name: Str,
    cmd: Str,
    exclusionsCmd: Str,
    startDateType: z.enum(["interval", "offset"]),
    startDateOffsetEnabled: z.boolean(),
    startDateOffset: Str,
    startDateEnabled: z.boolean(),
    startDate: Str,
    endDateEnabled: z.boolean(),
    endDate: Str,
    sensorEnabled: z.boolean(),
    sensor: Str,
    typesEnabled: z.boolean(),
    types: z.array(z.enum(QUERY_TYPES)),
    daddressEnabled: z.boolean(),
    daddress: Str,
    saddressEnabled: z.boolean(),
    saddress: Str,
    anyAddressEnabled: z.boolean(),
    anyAddress: Str,
    dipSetEnabled: z.boolean(),
    dipSet: NullableRefSchema,
    sipSetEnabled: z.boolean(),
    sipSet: NullableRefSchema,
    anySetEnabled: z.boolean(),
    anySet: NullableRefSchema,
    tupleFileEnabled: z.boolean(),
    tupleFile: NullableRefSchema,
    tupleDirectionEnabled: z.boolean(),
    tupleDirection: Str,
    tupleDelimiterEnabled: z.boolean(),
    tupleDelimiter: Str,
    tupleFieldsEnabled: z.boolean(),
    tupleFields: Str,
    dportEnabled: z.boolean(),
    dport: Str,
    sportEnabled: z.boolean(),
    sport: Str,
    aportEnabled: z.boolean(),
    aport: Str,
    dccEnabled: z.boolean(),
    dcc: StrArr,
    sccEnabled: z.boolean(),
    scc: StrArr,
    protocolEnabled: z.boolean(),
    protocol: Str,
    flagsAllEnabled: z.boolean(),
    flagsAll: Str,
    activeTimeEnabled: z.boolean(),
    activeTime: Str,
    additionalParametersEnabled: z.boolean(),
    additionalParameters: Str,
    additionalExclusionsCmdEnabled: z.boolean(),
    additionalExclusionsCmd: Str,
    fields: StrArr,
    fieldsOrder: StrArr,
    rwstatsDirection: z.enum(["top", "bottom"]),
    rwstatsMode: z.enum(["count", "threshold", "percentage"]),
    rwstatsCountModeValue: Str,
    rwstatsThresholdModeValue: Str,
    rwstatsPercentageModeValue: Str,
    rwstatsBinTimeEnabled: z.boolean(),
    rwstatsBinTime: Str,
    rwstatsFields: StrArr,
    rwstatsFieldsOrder: StrArr,
    rwstatsValues: StrArr,
    rwstatsValuesOrder: StrArr,
    rwstatsPrimaryValue: Str,
    rwstatsCmd: Str,
    rwcountBinSizeEnabled: z.boolean(),
    rwcountBinSize: Str,
    rwcountLoadSchemeEnabled: z.boolean(),
    rwcountLoadScheme: Str,
    rwcountSkipZeroes: z.boolean(),
    rwcountCmd: Str,
    rwcountFields: StrArr,
    result: Str,
    error: Str,
    interface: QueryInterfaceSchema,
    output: QueryOutputSchema,
    presentation: QueryPresentationSchema,
    chartType: Str,
    chartHeight: Int.min(0),
    chartHiddenFields: StrArr,
    expandedFieldsets: StrArr,
    executingInterval: Int.min(0),
    startRecNum: Int.min(1),
    sortField: Str,
    sortReverse: z.boolean(),
    isInputStale: z.boolean(),
    isOutputStale: z.boolean(),
    isUTC: z.boolean(),
    isQuick: z.boolean(),
    /** Match.App.isNewUpdate: the server also rejects false -> true (isNewUpdateAllowed). */
    isNew: z.boolean(),
  })
  .partial();
export type QuerySet = z.infer<typeof QuerySetSchema>;

/** Array fields that accept $addToSet / $pull of a single String. */
export const QUERY_ARRAY_FIELDS = [
  "fields",
  "rwstatsFields",
  "rwstatsValues",
  "rwcountFields",
  "expandedFieldsets",
  "chartHiddenFields",
] as const;

const QueryArrayOpSchema = z
  .strictObject({
    fields: Str,
    rwstatsFields: Str,
    rwstatsValues: Str,
    rwcountFields: Str,
    expandedFieldsets: Str,
    chartHiddenFields: Str,
  })
  .partial();

/** The body of PATCH /api/queries/:id: a MongoDB-style modifier, as the Meteor client sent. */
export const QueryModifierSchema = z
  .strictObject({
    $set: QuerySetSchema.optional(),
    $addToSet: QueryArrayOpSchema.optional(),
    $pull: QueryArrayOpSchema.optional(),
  })
  .refine((m) => Object.values(m).some((op) => op && Object.keys(op).length > 0), {
    message: "Empty modifier", // server/meteor-security-patch.js rejected empty mutators
  });
export type QueryModifier = z.infer<typeof QueryModifierSchema>;

/** POST /api/queries: initial field values (the original client inserted {} or {isQuick}). */
export const QueryCreateSchema = QuerySetSchema;
export type QueryCreate = z.infer<typeof QueryCreateSchema>;

/**
 * The full document after defaults (server/security/queries.coffee insert rule).
 * The server validates the defaulted document with this before inserting.
 */
export const QueryDocSchema = QuerySetSchema.required()
  .extend({
    _id: IdSchema,
    executingAt: z.union([z.null(), z.date()]),
    ownerId: IdSchema,
    updatedAt: z.date(),
    createdAt: z.date(),
  })
  .strict();

// ---------------------------------------------------------------- ipsets / tuples

const nonEmpty = (what: string): z.ZodString => z.string().min(1, `${what} required`);

/** IPSets/Tuples insert rule: name and contents must be non-empty. */
export const SetCreateSchema = z.strictObject({
  name: nonEmpty("Name"),
  note: Str.default(""),
  contents: nonEmpty("Contents"),
});
export type SetCreate = z.infer<typeof SetCreateSchema>;

/** IPSets/Tuples update rule ($set). name/contents, when present, must be non-empty. */
export const SetUpdateSchema = z
  .strictObject({
    name: nonEmpty("Name"),
    note: Str,
    contents: nonEmpty("Contents"),
    isOutputStale: z.boolean(),
    isNew: z.boolean(),
  })
  .partial();
export type SetUpdate = z.infer<typeof SetUpdateSchema>;

export const IPSetCreateSchema = SetCreateSchema;
export const IPSetUpdateSchema = SetUpdateSchema;
export const TupleCreateSchema = SetCreateSchema;
export const TupleUpdateSchema = SetUpdateSchema;

// ---------------------------------------------------------------- config

/**
 * Security addendum item 4: config values are validated on save. Every accepted
 * value is made only of characters shellQuote() leaves unquoted, so a valid
 * config never changes a generated command. Empty strings are allowed where the
 * original allowed them (ssh fields in local mode, identityFile = default key).
 */
export const HOST_REGEX = /^(?:[A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?|\[?[0-9A-Fa-f:.]+\]?)$/;
export const SSH_USER_REGEX = /^[A-Za-z_][A-Za-z0-9._-]{0,31}$/;
export const PORT_REGEX = /^[0-9]{1,5}$/;
export const ABSOLUTE_PATH_REGEX = /^\/[A-Za-z0-9_@%+=:,./-]*$/;

const emptyOr = (schema: z.ZodString): z.ZodUnion<[z.ZodLiteral<"">, z.ZodString]> => z.union([z.literal(""), schema]);

export const HostSchema = z.string().regex(HOST_REGEX, "Invalid host name or address");
export const PortSchema = z
  .string()
  .regex(PORT_REGEX, "Port must be a number")
  .refine((p) => Number(p) >= 1 && Number(p) <= 65535, "Port must be 1-65535");
export const SshUserSchema = z.string().regex(SSH_USER_REGEX, "Invalid user name");
export const AbsolutePathSchema = z
  .string()
  .regex(ABSOLUTE_PATH_REGEX, "Must be an absolute path using only letters, digits and _@%+=:,./-");

/** server/security/configs.coffee update rule ($set), plus value validation. */
export const ConfigUpdateSchema = z
  .strictObject({
    isSSH: z.boolean(),
    host: emptyOr(HostSchema),
    port: emptyOr(PortSchema),
    user: emptyOr(SshUserSchema),
    identityFile: emptyOr(AbsolutePathSchema),
    /** "siteConfigFile required": present => non-empty. */
    siteConfigFile: AbsolutePathSchema,
    /** "dataRootdir required" */
    dataRootdir: AbsolutePathSchema,
    /** "dataTempdir required" */
    dataTempdir: AbsolutePathSchema,
    isNew: z.boolean(),
    /** Only accepted while config.isSetupComplete is false (the server enforces that). */
    isSetupComplete: z.boolean(),
  })
  .partial()
  .superRefine((c, ctx) => {
    if (c.isSSH) {
      for (const key of ["host", "port", "user"] as const) {
        if (c[key] === "") ctx.addIssue({ code: "custom", path: [key], message: `${key} is required in SSH mode` });
      }
    }
  });
export type ConfigUpdate = z.infer<typeof ConfigUpdateSchema>;

// ---------------------------------------------------------------- users / auth

/** Password for a new account or a password change (the login form required >= 4 characters). */
export const NewPasswordSchema = z.string().min(4, "Password should have at least 4 characters").max(1024);

/** addNewUser(newUser) check (server/methods.coffee). */
export const NewUserSchema = z.strictObject({
  email: EmailSchema,
  name: z.string().trim().min(1, "Name is required."),
  password: NewPasswordSchema,
  group: GroupSchema,
});
export type NewUser = z.infer<typeof NewUserSchema>;

/** First-run admin account: addNewUser without `group` (forced to "admin"). */
export const SetupAdminSchema = NewUserSchema.omit({ group: true });
export type SetupAdmin = z.infer<typeof SetupAdminSchema>;

/**
 * Admin edit of a user (client/templates/users/user: emails.0.address, profile.name, group).
 * The original allowed admins ANY modifier; this is the set the UI uses.
 */
export const UserUpdateSchema = z
  .strictObject({
    email: EmailSchema,
    name: z.string().trim().min(1, "Name is required."),
    group: GroupSchema,
  })
  .partial();
export type UserUpdate = z.infer<typeof UserUpdateSchema>;

/** Self-service profile fields (results page numRecs; login locale; first-login isNew). */
export const NUM_RECS_OPTIONS = [5, 10, 25, 50, 100] as const;
export const ProfileUpdateSchema = z
  .strictObject({
    numRecs: Int.min(1).max(100000),
    locale: z.string().regex(/^[A-Za-z]{2,3}(?:[-_][A-Za-z0-9]{2,8})*$/),
    /** Only false is accepted (Match.App.isNewUpdate). */
    isNew: z.literal(false),
  })
  .partial();
export type ProfileUpdate = z.infer<typeof ProfileUpdateSchema>;

/** setPassword(userId, password). `currentPassword` is required when changing your own password. */
export const SetPasswordSchema = z.strictObject({
  password: NewPasswordSchema,
  currentPassword: z.string().optional(),
});
export type SetPassword = z.infer<typeof SetPasswordSchema>;

export const LoginSchema = z.strictObject({
  email: EmailSchema,
  password: z.string().min(1).max(1024),
});
export type Login = z.infer<typeof LoginSchema>;

export const ForgotPasswordSchema = z.strictObject({ email: EmailSchema });
export const ResetPasswordSchema = z.strictObject({
  token: z.string().min(1).max(256),
  password: NewPasswordSchema,
});

// ---------------------------------------------------------------- helpers

/** Match.App.isNewUpdate(oldValue): isNew may go true->false but never false->true. */
export function isNewUpdateAllowed(oldValue: boolean | undefined, newValue: boolean): boolean {
  return !(newValue && !oldValue);
}

/** The original IPSet/Tuple insert check: the server-filled document. */
export const SetDocSchema = z.strictObject({
  _id: IdSchema,
  name: nonEmpty("Name"),
  note: Str,
  contents: nonEmpty("Contents"),
  isOutputStale: z.boolean(),
  isNew: z.boolean(),
  ownerId: IdSchema,
  updatedAt: z.date(),
  createdAt: z.date(),
});
