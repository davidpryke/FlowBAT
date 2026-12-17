// FlowBAT REST + WebSocket API contract: the single source of truth for
// apps/server (implements it) and apps/web (consumes it).
// docs/modernization/API.md explains each endpoint, its auth rule and the Meteor
// code it replaces. Request bodies are validated with the zod schemas in
// schemas.ts (named in each endpoint's `body` comment).
//
// Wire conventions
//  - JSON in and out (`content-type: application/json`), except GET /dump/:token
//    (application/octet-stream).
//  - Dates are ISO-8601 strings on the wire (see `Wire<T>`).
//  - Auth is a session cookie (`flowbat.sid`, httpOnly, SameSite=Lax) set by
//    POST /api/auth/login. Every non-GET request must send the CSRF token from
//    GET /api/auth/csrf in the `x-csrf-token` header.
//  - Errors use ApiErrorBody with the HTTP status in `statusCode`.
//  - Ids are Meteor-style strings (ids.ts).

import type {
  ConfigUpdate,
  Login,
  NewUser,
  ProfileUpdate,
  QueryCreate,
  QueryModifier,
  SetCreate,
  SetPassword,
  SetUpdate,
  SetupAdmin,
  UserUpdate,
} from "./schemas.js";
import type { ConfigDoc, IPSetDoc, QueryDoc, TupleDoc, UserDoc, UserGroup, UserProfile } from "./types.js";

// ============================================================ wire helpers

/** JSON-serialised form of a document: Date -> ISO string, recursively. */
export type Wire<T> = T extends Date
  ? string
  : T extends (infer U)[]
    ? Wire<U>[]
    : T extends object
      ? { [K in keyof T]: Wire<T[K]> }
      : T;

export type QueryDto = Wire<QueryDoc>;
export type IPSetDto = Wire<IPSetDoc>;
export type TupleDto = Wire<TupleDoc>;
/** The config document (admins only). */
export type ConfigDto = Wire<ConfigDoc>;

/**
 * A user as clients see it: the fields the Meteor "currentUser"/"users"
 * publications exposed (group, emails, profile, status, createdAt). Never
 * includes `services` (password hashes, tokens).
 */
export interface UserDto {
  _id: string;
  group?: UserGroup | string;
  emails: { address: string; verified: boolean }[];
  profile: Wire<UserProfile>;
  status?: unknown;
  createdAt: string;
  /** true until the user's first login has been acknowledged (PATCH /api/auth/me/profile {isNew:false}). */
  isNew?: boolean;
}

/** Re-exported request body types (validated by the schemas of the same name + "Schema"). */
export type {
  ConfigUpdate,
  Login,
  NewUser,
  ProfileUpdate,
  QueryCreate,
  QueryModifier,
  SetCreate,
  SetPassword,
  SetUpdate,
  SetupAdmin,
  UserUpdate,
};

// ============================================================ errors

export type ApiErrorCode =
  | "bad_request" // 400: malformed request
  | "validation" // 400: body/params failed a zod schema; see `details`
  | "unauthorized" // 401: not logged in / bad credentials / session expired
  | "forbidden" // 403: logged in but not allowed (not owner, not admin, CSRF failure)
  | "not_found" // 404: no such document, or not visible to this user
  | "conflict" // 409: state does not allow it (e.g. setup already complete, user exists)
  | "rate_limited" // 429: too many login attempts
  | "execution_failed" // 500/502: a SiLK/ssh command failed; `message` is its stderr
  | "internal"; // 500

export interface ApiValidationIssue {
  /** Path into the body, e.g. ["$set", "port"]. */
  path: (string | number)[];
  message: string;
}

/** Every non-2xx JSON response has this body. */
export interface ApiErrorBody {
  statusCode: number;
  code: ApiErrorCode;
  /** Human-readable; for execution_failed it is the command's stderr (shown in <pre> by the UI). */
  message: string;
  details?: ApiValidationIssue[];
}

// ============================================================ endpoint table

/**
 * One entry per route. `params` are path parameters, `query` the querystring,
 * `body` the JSON body, `response` the 2xx JSON body (`void` = 204 No Content).
 * `auth`: "public" | "user" (logged in) | "admin" | "owner" (logged in and owns
 * the document; others get 404) | "setup" (see API.md).
 */
export interface Endpoints {
  // ---------------------------------------------------------- auth
  /** CSRF token for the x-csrf-token header (also (re)issues the CSRF cookie). */
  "GET /api/auth/csrf": { auth: "public"; response: { token: string } };
  /** Who am I? `user: null` when logged out (not a 401, so the SPA can boot). */
  "GET /api/auth/me": { auth: "public"; response: { user: UserDto | null } };
  /** Email + password login. Rate-limited. Sets the session cookie. Body: LoginSchema. */
  "POST /api/auth/login": { auth: "public"; body: Login; response: { user: UserDto } };
  "POST /api/auth/logout": { auth: "public"; response: void };
  /** Sends the reset-password e-mail if the address exists. Always 204. Body: ForgotPasswordSchema. */
  "POST /api/auth/forgot-password": { auth: "public"; body: { email: string }; response: void };
  /** Completes a reset from the e-mailed link and logs the user in. Body: ResetPasswordSchema. */
  "POST /api/auth/reset-password": {
    auth: "public";
    body: { token: string; password: string };
    response: { user: UserDto };
  };
  /** Own profile settings (numRecs, locale, isNew:false). Body: ProfileUpdateSchema. */
  "PATCH /api/auth/me/profile": { auth: "user"; body: ProfileUpdate; response: { user: UserDto } };
  /** Add an own, non-quick query to the dashboard ($addToSet profile.dashboardQueryIds). */
  "PUT /api/auth/me/dashboard/:queryId": { auth: "user"; params: { queryId: string }; response: { user: UserDto } };
  /** Remove a query from the dashboard ($pull). */
  "DELETE /api/auth/me/dashboard/:queryId": {
    auth: "user";
    params: { queryId: string };
    response: { user: UserDto };
  };

  // ---------------------------------------------------------- first-run setup
  /** Drives the router guards: no session needed. */
  "GET /api/setup/status": { auth: "public"; response: SetupStatus };
  /**
   * Create the first admin and log in. Only while !isSetupComplete AND no user
   * exists (409 otherwise). Body: SetupAdminSchema.
   */
  "POST /api/setup/admin": { auth: "setup"; body: SetupAdmin; response: { user: UserDto } };
  /** Mark setup complete (after a successful check-connection). Admin, only while incomplete (409 otherwise). */
  "POST /api/setup/complete": { auth: "admin"; response: SetupStatus };

  // ---------------------------------------------------------- queries
  /** All of the user's queries, including quick ones ("queries" publication). */
  "GET /api/queries": { auth: "user"; response: QueryDto[] };
  /** Insert with defaults (defaults.ts applyQueryDefaults). Never executes. Body: QueryCreateSchema. */
  "POST /api/queries": { auth: "user"; body: QueryCreate; response: QueryDto };
  "GET /api/queries/:id": { auth: "owner"; params: { id: string }; response: QueryDto };
  /**
   * Update with a Mongo-style modifier (QueryModifierSchema), then run the
   * stale-flag logic (API.md). Responds with the updated document immediately;
   * execution results arrive later over /api/live.
   */
  "PATCH /api/queries/:id": { auth: "owner"; params: { id: string }; body: QueryModifier; response: QueryDto };
  /** Delete; also pulls it from every dashboard and removes its cached .rwf. */
  "DELETE /api/queries/:id": { auth: "owner"; params: { id: string }; response: void };
  /** The Execute button: PATCH with hooks.executeQuerySet(). */
  "POST /api/queries/:id/execute": { auth: "owner"; params: { id: string }; response: QueryDto };
  /**
   * The "Final query" panel: commands as shown to the user (isPresentation = true,
   * no ssh wrapper). `inputCommand` is null when there are no input options.
   * Replaces the client-side helper, which needed the admin-only config.
   */
  "GET /api/queries/:id/preview": {
    auth: "owner";
    params: { id: string };
    response: { inputCommand: string | null; outputCommand: string | null };
  };
  /** loadDataForCSV: run with startRecNum=1 and no row limit; returns raw SiLK output for csv.buildCsv. */
  "POST /api/queries/:id/csv": {
    auth: "owner";
    params: { id: string };
    response: { output: string; result: string };
  };
  /** getRwfToken: copy the .rwf for download; then GET `url`. */
  "POST /api/queries/:id/rwf-token": {
    auth: "owner";
    params: { id: string };
    response: { token: string; url: string };
  };

  // ---------------------------------------------------------- ipsets / tuples
  "GET /api/ipsets": { auth: "user"; response: IPSetDto[] };
  /** Body: IPSetCreateSchema. */
  "POST /api/ipsets": { auth: "user"; body: SetCreate; response: IPSetDto };
  "GET /api/ipsets/:id": { auth: "owner"; params: { id: string }; response: IPSetDto };
  /** Body: IPSetUpdateSchema (a plain $set). Changing `contents` marks it isOutputStale. */
  "PATCH /api/ipsets/:id": { auth: "owner"; params: { id: string }; body: SetUpdate; response: IPSetDto };
  "DELETE /api/ipsets/:id": { auth: "owner"; params: { id: string }; response: void };
  "GET /api/tuples": { auth: "user"; response: TupleDto[] };
  /** Body: TupleCreateSchema. */
  "POST /api/tuples": { auth: "user"; body: SetCreate; response: TupleDto };
  "GET /api/tuples/:id": { auth: "owner"; params: { id: string }; response: TupleDto };
  /** Body: TupleUpdateSchema. */
  "PATCH /api/tuples/:id": { auth: "owner"; params: { id: string }; body: SetUpdate; response: TupleDto };
  "DELETE /api/tuples/:id": { auth: "owner"; params: { id: string }; response: void };

  // ---------------------------------------------------------- config
  "GET /api/config": { auth: "admin"; response: ConfigDto };
  /**
   * Body: ConfigUpdateSchema. isSetupComplete only while setup is incomplete.
   * Marks every ipset and tuple isOutputStale.
   */
  "PATCH /api/config": { auth: "admin"; body: ConfigUpdate; response: ConfigDto };
  /**
   * checkConnection: run a quick `--protocol=0-255` query against the SiLK host.
   * 200 {ok:true} on success; 502 execution_failed with stderr in `message`.
   */
  "POST /api/check-connection": { auth: "user"; response: { ok: true } };

  // ---------------------------------------------------------- users (admin)
  "GET /api/users": { auth: "admin"; response: UserDto[] };
  /** addNewUser. Sends the "new user" e-mail. 409 if the e-mail exists. Body: NewUserSchema. */
  "POST /api/users": { auth: "admin"; body: NewUser; response: UserDto };
  "GET /api/users/:id": { auth: "admin"; params: { id: string }; response: UserDto };
  /** Body: UserUpdateSchema. An admin cannot change their own group or e-mail. */
  "PATCH /api/users/:id": { auth: "admin"; params: { id: string }; body: UserUpdate; response: UserDto };
  /**
   * Not yourself. As in 1.5.3 the user's queries, ipsets and tuples are kept, but
   * their scheduled queries are unscheduled (executingInterval 0, executingAt null).
   */
  "DELETE /api/users/:id": { auth: "admin"; params: { id: string }; response: void };
  /**
   * setPassword. Self (currentPassword required) or admin (for anyone; no
   * currentPassword needed for other users). Body: SetPasswordSchema.
   */
  "POST /api/users/:id/password": { auth: "user"; params: { id: string }; body: SetPassword; response: void };

  // ---------------------------------------------------------- downloads
  /**
   * The rwf download. `token` must match DOWNLOAD_TOKEN_REGEX and belong to
   * the logged-in user. Streams application/octet-stream with
   * Content-Disposition: attachment; filename="<token>.rwf"; 404 otherwise.
   */
  "GET /dump/:token": { auth: "user"; params: { token: string }; response: ArrayBuffer };

  // ---------------------------------------------------------- health
  "GET /api/health": { auth: "public"; response: { ok: true; version: string } };
}

export type EndpointKey = keyof Endpoints;
export type Method<K extends EndpointKey> = K extends `${infer M} ${string}` ? M : never;
export type PathOf<K extends EndpointKey> = K extends `${string} ${infer P}` ? P : never;
export type ResponseOf<K extends EndpointKey> = Endpoints[K]["response"];
export type BodyOf<K extends EndpointKey> = Endpoints[K] extends { body: infer B } ? B : undefined;
export type ParamsOf<K extends EndpointKey> = Endpoints[K] extends { params: infer P } ? P : Record<string, never>;

/** Runtime list of every endpoint, for route-coverage tests in apps/server and apps/web. */
export const ENDPOINTS = [
  "GET /api/auth/csrf",
  "GET /api/auth/me",
  "POST /api/auth/login",
  "POST /api/auth/logout",
  "POST /api/auth/forgot-password",
  "POST /api/auth/reset-password",
  "PATCH /api/auth/me/profile",
  "PUT /api/auth/me/dashboard/:queryId",
  "DELETE /api/auth/me/dashboard/:queryId",
  "GET /api/setup/status",
  "POST /api/setup/admin",
  "POST /api/setup/complete",
  "GET /api/queries",
  "POST /api/queries",
  "GET /api/queries/:id",
  "PATCH /api/queries/:id",
  "DELETE /api/queries/:id",
  "POST /api/queries/:id/execute",
  "GET /api/queries/:id/preview",
  "POST /api/queries/:id/csv",
  "POST /api/queries/:id/rwf-token",
  "GET /api/ipsets",
  "POST /api/ipsets",
  "GET /api/ipsets/:id",
  "PATCH /api/ipsets/:id",
  "DELETE /api/ipsets/:id",
  "GET /api/tuples",
  "POST /api/tuples",
  "GET /api/tuples/:id",
  "PATCH /api/tuples/:id",
  "DELETE /api/tuples/:id",
  "GET /api/config",
  "PATCH /api/config",
  "POST /api/check-connection",
  "GET /api/users",
  "POST /api/users",
  "GET /api/users/:id",
  "PATCH /api/users/:id",
  "DELETE /api/users/:id",
  "POST /api/users/:id/password",
  "GET /dump/:token",
  "GET /api/health",
] as const satisfies readonly EndpointKey[];

// Compile-time check that ENDPOINTS lists every key of Endpoints.
type _Missing = Exclude<EndpointKey, (typeof ENDPOINTS)[number]>;
const _allEndpointsListed: _Missing extends never ? true : _Missing = true;
void _allEndpointsListed;

export interface SetupStatus {
  isSetupComplete: boolean;
  /** At least one user exists (POST /api/setup/admin is then refused). */
  hasUsers: boolean;
}

/** Fill `:name` path parameters. */
export function buildPath<K extends EndpointKey>(key: K, params: Record<string, string> = {}): string {
  const path = key.slice(key.indexOf(" ") + 1);
  return path.replace(/:([A-Za-z]+)/g, (_, name: string) => {
    const v = params[name];
    if (v === undefined) throw new Error(`Missing path parameter ${name} for ${key}`);
    return encodeURIComponent(v);
  });
}

// ============================================================ headers / cookies

export const SESSION_COOKIE = "flowbat.sid";
export const CSRF_HEADER = "x-csrf-token";

// ============================================================ /api/live WebSocket

/** WebSocket path. Authenticated by the session cookie on the upgrade request. */
export const LIVE_PATH = "/api/live";

/** Close codes used by the server. */
export const LiveCloseCode = {
  /** No valid session on upgrade, or the session ended (logout, user deleted). */
  Unauthorized: 4401,
  /** Server shutting down; reconnect with backoff. */
  GoingAway: 1001,
} as const;

/** Collections the server pushes. "users" goes to admins (all users) and to each user (own document only). */
export type LiveCollection = "queries" | "ipsets" | "tuples" | "users" | "config";

export interface LiveDocTypes {
  queries: QueryDto;
  ipsets: IPSetDto;
  tuples: TupleDto;
  users: UserDto;
  config: ConfigDto;
}

/** Server -> client messages. */
export type LiveServerMessage =
  /** First message after connecting. */
  | { type: "hello"; userId: string; serverTime: string }
  /**
   * A document the user can see was inserted or changed (`doc` is the full new
   * document) or removed / no longer visible (`doc: null`). Sent after every
   * service write, including execution results, scheduler re-runs and hook side
   * effects (e.g. config change -> every ipset isOutputStale).
   */
  | {
      [C in LiveCollection]: { type: "changed"; collection: C; id: string; doc: LiveDocTypes[C] | null };
    }[LiveCollection]
  | { type: "pong"; id?: string };

/** Client -> server messages. */
export type LiveClientMessage = { type: "ping"; id?: string };

// ============================================================ misc

/** The routes of the SPA (client/routing.coffee), for links in e-mails and server-side fallbacks. */
export const SPA_ROUTES = {
  dashboard: "/",
  createQuery: "/query/create/:isQuick?",
  queryList: "/query/list",
  query: "/query/:_id",
  removeQuery: "/query/:_id/remove",
  createIPSet: "/ipset/create",
  ipsetList: "/ipset/list",
  ipset: "/ipset/:_id",
  removeIPSet: "/ipset/:_id/remove",
  createTuple: "/tuple/create",
  tupleList: "/tuple/list",
  tuple: "/tuple/:_id",
  removeTuple: "/tuple/:_id/remove",
  config: "/config",
  help: "/help",
  users: "/users",
  newUser: "/users/new",
  user: "/users/:_id",
  profile: "/profile",
  setup: "/setup",
  /** New: target of the reset-password e-mail (Meteor used /#/reset-password/:token). */
  resetPassword: "/reset-password/:token",
} as const;

/** Convert a stored user document to its public form. */
export function toUserDto(user: UserDoc): UserDto {
  const dto: UserDto = {
    _id: user._id,
    emails: user.emails ?? [],
    profile: user.profile as Wire<UserProfile>,
    createdAt: user.createdAt instanceof Date ? user.createdAt.toISOString() : String(user.createdAt),
  };
  if (user.group !== undefined) dto.group = user.group;
  if (user.status !== undefined) dto.status = user.status;
  if (user.isNew !== undefined) dto.isNew = user.isNew;
  return dto;
}

/** Re-hydrate dates in a query received over the wire (the web needs Date for executingAt countdowns). */
export function queryFromWire(dto: QueryDto): Omit<QueryDoc, never> {
  return {
    ...(dto as unknown as QueryDoc),
    executingAt: dto.executingAt ? new Date(dto.executingAt) : null,
    updatedAt: new Date(dto.updatedAt),
    createdAt: new Date(dto.createdAt),
  };
}
