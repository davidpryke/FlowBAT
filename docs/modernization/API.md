# FlowBAT 2 (Plan B) REST and WebSocket API

The contract lives in **`packages/core/src/api.ts`** (types, endpoint table, WebSocket messages) and **`packages/core/src/schemas.ts`** (zod request schemas). This document explains each endpoint: who may call it, what it does, and which Meteor code it replaces. When this file and `api.ts` disagree, `api.ts` wins. Fix this file.

- Server agent: implement every key of `Endpoints`. `ENDPOINTS` is the runtime list, so a test can check that every route is registered.
- Web agent: call only these endpoints. The typed helpers are `BodyOf<K>`, `ResponseOf<K>`, `ParamsOf<K>` and `buildPath(K, params)`.

## 1. Conventions

| Topic | Rule |
|---|---|
| Format | JSON in and out. Dates are ISO-8601 strings (`Wire<T>`). Use `queryFromWire()` to turn the date fields of a query back into `Date` objects. |
| Ids | Meteor-style strings. New ids come from `randomId()` (17 characters, the `Random.id()` alphabet). The API accepts any `ID_REGEX` (`/^[A-Za-z0-9]{1,64}$/`), so verbose fixture ids such as `Default` and `ChrisSanders` from migrated databases keep working. A path `:id` that fails `ID_REGEX` gets a **404**. |
| Session | `@fastify/session` with a Mongo store. The cookie is `flowbat.sid` (`SESSION_COOKIE`), `httpOnly`, `SameSite=Lax`, and `Secure` when `BASE_URL` is https. The session stores `userId`. |
| CSRF | `@fastify/csrf-protection`. `GET /api/auth/csrf` returns `{token}`. Every POST, PATCH, PUT and DELETE sends it in `x-csrf-token` (`CSRF_HEADER`). A failure is **403 `forbidden`**. Login and setup need the token too: the SPA fetches it at boot. |
| Errors | Every non-2xx response has the body `ApiErrorBody {statusCode, code, message, details?}`. A zod failure is **400 `validation`**, with `details[] = {path, message}` taken from the zod issues. |
| Ownership | An `owner` route answers **404** (not 403) when the document belongs to someone else, so ids cannot be probed. This matches the old publications, which simply did not publish other users' documents. |
| Roles | `hasRole(user, role)` and `ROLE_GRANTS` in `security.ts`. **admin** is admin plus analyst. **analyst** is analyst only. A user with no `group` has no role and can only reach `public` endpoints and their own profile. See decision D1. |
| Rate limit | `@fastify/rate-limit` on `POST /api/auth/login`, `/forgot-password` and `/reset-password`, for example 10 requests per minute per IP and per e-mail address. The answer is **429 `rate_limited`**. |

Auth levels in `Endpoints`:

- `public`: no session needed.
- `user`: logged in, with any group.
- `admin`: `hasRole(user, "admin")`.
- `owner`: logged in, and `doc.ownerId === userId`.
- `setup`: no session needed, but only while the config has `isSetupComplete === false` **and** the users collection is empty.

## 2. Endpoints

### 2.1 Auth (replaces `accounts-password` on the client: `Meteor.loginWithPassword`, `Meteor.logout`, `Accounts.forgotPassword` and `Accounts.resetPassword`)

| Endpoint | Auth | Behaviour |
|---|---|---|
| `GET /api/auth/csrf` | public | Returns `{token}`. |
| `GET /api/auth/me` | public | Returns `{user: UserDto \| null}`. This replaces the `currentUser` publication (fields `group`, `emails`, `profile`, `status`, `createdAt`). Build the response with `toUserDto()`, which never includes `services`. |
| `POST /api/auth/login` | public | Body `LoginSchema`. Find the user by `emails.address`, case-insensitively (Meteor's `findUserByEmail`). Verify the password with `bcrypt.compare(sha256hex(password), user.services.password.bcrypt)`, because Meteor hashed the SHA-256 hex digest. Regenerate the session. On failure, return **401 `unauthorized`** with "Incorrect email or password". Use the same answer for an unknown e-mail. |
| `POST /api/auth/logout` | public | Destroys the session and returns 204. Also close this session's `/api/live` sockets with code 4401. |
| `POST /api/auth/forgot-password` | public | Body `ForgotPasswordSchema`. If the user exists, store `services.password.reset = {token: randomId(43), email, when: new Date(), reason: "reset"}` (Meteor's shape) and send `resetPasswordSubject`/`resetPasswordHtml` with `url = BASE_URL + "/reset-password/" + token`. Always returns 204. The tokens expire after 3 days, Meteor's default. |
| `POST /api/auth/reset-password` | public | Body `ResetPasswordSchema`. Find the user by `services.password.reset.token`, check that it is less than 3 days old, set the new bcrypt hash, `$unset` the reset token, log in, and return `{user}`. A bad or expired token gives 400 `bad_request` "Request is expired, try again." (the i18n key `forms.login.passwordReset.alert.errors.tokenNotFound`). |
| `PATCH /api/auth/me/profile` | user | Body `ProfileUpdateSchema`. `numRecs` becomes `profile.numRecs` (the results page "rows per page" control), `locale` becomes `profile.locale` (set on first login), and `isNew:false` becomes `isNew` (set one second after the first login). Returns `{user}`. |
| `PUT /api/auth/me/dashboard/:queryId` | user | Replaces `Meteor.users.update(me, {$addToSet: {"profile.dashboardQueryIds": id}})` from `dashboard.js.coffee`. The query must exist, be the caller's, and have `isQuick: false`. Otherwise **404**. |
| `DELETE /api/auth/me/dashboard/:queryId` | user | `$pull`. Returns 200 `{user}` even if the id was not on the dashboard. |

**Change from the original.** In 1.5.3 the `users` allow rule let only admins update users, so the analysts' own `numRecs` and dashboard changes were silently rejected. Those updates were masked only because every grouped user passed `hasRole(…,"admin")` (D1). The profile endpoints make these self-service fields explicit.

**Dropped.**
- `Accounts.createUser` from the browser. The navbar `+login` template allowed open sign-up, with no `forbidClientAccountCreation`. Accounts are now created only by an admin or by first-run setup.
- `Meteor.loginWithGoogle`. The package was not installed.
- The debug `loginWithToken` autologin.

### 2.2 First-run setup (replaces the router guards in `client/routing.coffee`, `addNewUser` while not logged in, and `setupConfig.js.coffee`)

| Endpoint | Auth | Behaviour |
|---|---|---|
| `GET /api/setup/status` | public | Returns `{isSetupComplete, hasUsers}`. Replaces the anonymous `configs` publication, which published the whole config while setup was incomplete. |
| `POST /api/setup/admin` | setup | Body `SetupAdminSchema`. Creates the user exactly like `POST /api/users` with `group: "admin"`, then logs them in and returns `{user}`. Returns **409 `conflict`** if setup is complete or any user exists. **Tightened:** the original let anyone create admins until setup was complete. |
| `POST /api/setup/complete` | admin | Sets `config.isSetupComplete = true` and returns the status. Returns **409** if it is already complete. The SPA calls it after `PATCH /api/config` and then `POST /api/check-connection` succeed, which is the "Finish setup" button. |

On startup the server makes sure the `configs` collection holds a document. If it is empty, the server inserts `initialConfig()` (`{_id: "Default", isSetupComplete: false}`), as `loadFixturesForIncompleteSetup` did.

**SPA guards.** These are the order of the `onBeforeAction` hooks:
1. No session:
   - setup is incomplete and there are no users: render `setupAdminAccount`
   - otherwise: render `welcome`, the login page
2. Logged in and setup is incomplete: render `setupConfig`, except on `/setup`.

### 2.3 Queries (replaces the `queries` publication and the client-side `Queries.insert/update/remove` calls under `server/security/queries.coffee`)

| Endpoint | Auth | Behaviour |
|---|---|---|
| `GET /api/queries` | user | All of the caller's queries, quick ones included: `find({ownerId})`. |
| `POST /api/queries` | user | Body `QueryCreateSchema`, a partial set of fields. The server runs `applyQueryDefaults(body, {userId, existingNameCount})`, where `existingNameCount` counts the owner's queries whose name matches `/^New query/i`. It then validates the result with `QueryDocSchema`, checks the set and tuple references (below), and inserts. **It never executes**, exactly as before: insert hooks did not run queries. Client call sites: `createQuery` route `{isQuick}`, navbar `{isQuick:true}`, dashboard `{}`, `{isQuick:true}` and the quick form, and results "new query" `{isQuick:true}`. |
| `GET /api/queries/:id` | owner | |
| `PATCH /api/queries/:id` | owner | Body `QueryModifierSchema`: `{$set?, $addToSet?, $pull?}`. This is the same shape the Meteor client sent, so the ported UI code keeps its modifiers. See §3 for what happens next. Returns the document as written. Execution results arrive later over `/api/live`. |
| `DELETE /api/queries/:id` | owner | See §3.6. Client: the `removeQuery` route. |
| `POST /api/queries/:id/execute` | owner | The Execute button (`"submit .options-form"`): `PATCH {$set: executeQuerySet()}`. |
| `GET /api/queries/:id/preview` | owner | Returns `{inputCommand, outputCommand}`, built with `isPresentation = true` from the stored config and the owner's profile. `inputCommand` is `null` when `inputOptions()` is empty, which is the UI's "Please set some options to build the query". **New:** the old template helper ran in the browser with `share.Configs.findOne()`, which analysts never received. |
| `POST /api/queries/:id/csv` | owner | `loadDataForCSV`: run the query with `startRecNum = 1` and profile `{numRecs: 0}`, with no DB write, and return `{output, result}`. The browser calls `buildCsv(output, result, i18nLabel)` and downloads `export.csv`. A command error gives **502 `execution_failed`**, and the browser shows `message` in the query's error panel, as the old `Queries.update({error})` did. |
| `POST /api/queries/:id/rwf-token` | owner | `getRwfToken`: run the input stage if it is stale, then `copyRwfForDownloadCommand(config, id, token, DOWNLOAD_DIR)`. Returns `{token, url: "/dump/" + token}`. Record `token → {userId, expires}` (memory is fine, with an expiry of about 1 hour). |
| `GET /dump/:token` | user | Replaces `server/routing.coffee`. `token` must match `DOWNLOAD_TOKEN_REGEX`, otherwise 404, which closes the path traversal. It must also belong to the session user. Stream with `fs.createReadStream` and `Content-Type: application/octet-stream` and `Content-Disposition: attachment; filename="<token>.rwf"`. |

**Reference checks.** Ownership is new; the original only checked existence. On create and on PATCH, every non-null `dipSet`/`sipSet`/`anySet` must be an IP set, and `tupleFile` a tuple file, **owned by the caller**. Otherwise return 400 `validation` with the path. This replaces `Match.App.IPSetId`/`TupleId`.

**`isNew`.** In `$set.isNew`, `isNewUpdateAllowed(old, new)` must hold (`Match.App.isNewUpdate`), otherwise 400.

### 2.4 IP sets and tuple files (replaces the `ipsets`/`tuples` publications and `server/security/{ipsets,tuples}.coffee`)

| Endpoint | Auth | Behaviour |
|---|---|---|
| `GET /api/ipsets` | user | The caller's sets. |
| `POST /api/ipsets` | user | Body `IPSetCreateSchema`: `name` and `contents` must not be empty. Then `applyIPSetDefaults(body, {userId, existingNameCount})` with prefix "New IP Set". The editor's `insertObject` sets `isNew:false` on create, so the server does the same for API inserts, because a create via the form *is* the saved object. |
| `GET /api/ipsets/:id` | owner | |
| `PATCH /api/ipsets/:id` | owner | Body `IPSetUpdateSchema`, which is a plain `$set`. Write `planSetUpdate({$set: body})`: `updatedAt`, plus `isOutputStale: true` when `contents` is present. |
| `DELETE /api/ipsets/:id` | owner | Remove it. **New:** in every query of the owner that references it, set the reference to `null` and the matching `…Enabled` to `false`. Previously `executeQuery` crashed on `set.isOutputStale` of `undefined`. |
| `…/api/tuples…` | same | The same, with the "New Tuple File" prefix and `tupleFile`/`tupleFileEnabled`. |

The ipset page lists the queries that use the set (`{isQuick:false, $or: [{sipSet}, {dipSet}, {anySet}]}`). The SPA filters its own query store for this, so no endpoint is needed.

### 2.5 Config (replaces the `configs` publication, `server/security/configs.coffee` and `server/configs.hooks.coffee`)

| Endpoint | Auth | Behaviour |
|---|---|---|
| `GET /api/config` | admin | The config document. Take the first one, sorted by `createdAt`, as the `config` route did. |
| `PATCH /api/config` | admin | Body `ConfigUpdateSchema` (security addendum item 4). Hosts, ports, users and absolute paths are validated, so a valid config never needs shell quoting, and SSH mode requires host, port and user. `isSetupComplete` is accepted only while the stored config is incomplete; otherwise 400. Write `planConfigUpdate({$set: body})`. **After the write**, set `{isOutputStale: true}` on **all** ipsets and tuples (`CONFIG_AFTER_UPDATE`, multi) and push the changes. |
| `POST /api/check-connection` | user | `checkConnection`. See §3.5. Returns `{ok: true}`, or **502 `execution_failed`** with the stderr in `message`. The UI puts it in the "connection failure" `<pre>`. The client first saves the form with `PATCH /api/config`, as `share.checkConnection` did. |

### 2.6 Users (replaces the `users` publication, `addNewUser`, `setPassword` and `Meteor.users.update/remove` from the users pages)

| Endpoint | Auth | Behaviour |
|---|---|---|
| `GET /api/users` | admin | Every user as `UserDto`, sorted by `createdAt`. |
| `POST /api/users` | admin | Body `NewUserSchema`. If the e-mail exists, case-insensitively, return **409**. Create the user in the Meteor shape: `{_id: randomId(), createdAt, services: {password: {bcrypt: bcrypt(sha256hex(pw), 10)}}, emails: [{address, verified: false}], profile: {name}, group}`, then apply `applyUserDefaults`. Queue the `newUserSubject`/`newUserHtml` e-mail (§4). Returns the `UserDto`. |
| `GET /api/users/:id` | admin | |
| `PATCH /api/users/:id` | admin | Body `UserUpdateSchema`. `email` maps to `emails.0.address`, `name` to `profile.name` (and `applyUserSetHooks` keeps `profile.initials` in sync), and `group` to `group`. An admin may not change their **own** `email` or `group` (403); the form disabled those fields for the current user. A duplicate e-mail gives 409. |
| `DELETE /api/users/:id` | admin | 403 for yourself (`canChangeUserGroupOrRemove`). Remove the user and unschedule their queries. Close their live sockets. |
| `POST /api/users/:id/password` | user | Body `SetPasswordSchema`. Allowed for yourself or for an admin. **Tightened:** changing your *own* password requires `currentPassword`, and the profile page gets a field for it. Admins resetting someone else's password do not need it. Other users get 403. |

## 3. Stale-flag state machine and execution (exact service behaviour)

In 1.5.3 this logic was spread across collection hooks that ran on both the client and the server. In the port it lives in one place:
- **`QueryService.update(userId, id, modifier, opts)`**, built on `planQueryUpdate()`.
- **`ExecutionService`**, which ports `server/execution.coffee`.

The pure functions are in `packages/core/src/hooks.ts` and `execCommands.ts` and are unit-tested.

### 3.1 `QueryService.update`

1. Load `current`, and check ownership (404).
2. `plan = planQueryUpdate(current, modifier, now)`. This applies, in the original order:
   - `updatedAt = now` (`common/queries.defaults.coffee`).
   - `isOutputStale = true` if the caller's modifier touches `output`, `presentation`, `startRecNum`, `sortField`, `sortReverse`, `fields` or `fieldsOrder` (`common/queries.hooks.coffee`). "Touches" uses `modifierFieldNames`: the top-level names across `$set`, `$addToSet` and `$pull`, **taken from the caller's modifier before any hook ran**, exactly as matb33:collection-hooks did.
   - `result = ""`, `error = ""` if it touches `interface`, `output` or `presentation`.
   - When `$set.executingInterval` is present: `executingAt = interval ? now + interval : null` (`server/executingAt.query.hooks.coffee`), and `plan.resetSchedule = true`.
   - When `output` is touched and the resulting `chartType` is not available for the new output: `chartType = availableChartTypes[0] ?? ""`. In the original this was an after-update hook that issued a second `update`.
   - `isInputStale = true` if any `INPUT_FIELDS` field is touched. This was also a second `update`, from the first after-update hook in `execution.coffee`.
3. Write `plan.modifier` in **one** `updateOne` and read the document back with `findOneAndUpdate(..., {returnDocument: "after"})`.
4. Push `{type: "changed", collection: "queries", id, doc}` to the owner.
5. If `plan.resetSchedule` is set and `opts.skipResetSchedule` is not, call `Scheduler.reset()`.
6. If `shouldExecuteAfterUpdate(doc)` (`doc.isOutputStale === true`), call `ExecutionService.load(doc)` **without awaiting it**. The HTTP response does not wait for SiLK.

What differs from 1.5.3 and why:
- The two follow-up `update` calls are merged into the main write. The original's nested updates re-ran the after-hooks, so changing `output` could start **two** executions.
- `Scheduler.reset()` now runs whenever `executingAt` is recomputed. The original's after-hook tested `"executingAt" in fieldNames`. `fieldNames` came from the caller's modifier, and clients only ever set `executingInterval`, so the hook never fired. A newly scheduled query therefore waited for the next 30-second poll or for a later scheduled run.

### 3.2 Concurrent execution (new, required)

The original started a new run on **every** update while `isOutputStale` was true. For example, expanding a fieldset during a long `rwfilter` started a second full run, and whichever run finished last won. `ExecutionService` must instead:

- Allow **at most one run in flight per query id** (an in-memory map).
- Keep a per-query `version` counter. `QueryService.update` increments it when `plan.isExecutionRelevant` is true, meaning the update touched an `EXECUTION_RELEVANT_FIELDS` field.
- If `load()` is called while a run is in flight, mark the query `pending` and return.
- When a run finishes:
  - If the version is unchanged since the run started: write `executionResultSet(result, error, code)` and push it.
  - Otherwise: **discard** the result. Leave the flags alone (`isInputStale` may have been set again), re-read the document, and run again if it is still `isOutputStale`.
  - After either path, if `pending` was set and the run was not discarded, re-read the document and run again if it is still `isOutputStale`.

### 3.3 `ExecutionService.load(query)`: port of the third after-update hook and `loadQueryResult`

```
config  = the config document; profile = owner's user.profile (unschedule + stop if the owner is gone)
if !inputOptions(query, config):                     -> write {isInputStale:false, isOutputStale:false}; done
r = await executeQuery(query, config, profile)       (3.4)
if r.error: write executionResultSet(r.result, r.error, r.code); done
out = run(outputCommand(query, config, profile))
if out.stderr.includes("Error opening file") and retries < 1:   // the cached .rwf was cleaned up
    query.isInputStale = true; retries++; restart from executeQuery
write executionResultSet(out.stdout.trim(), out.stderr.trim(), out.code)
```

The original retried without limit. The port limits it to **one** retry, and a second "Error opening file" is stored as the error.

`run(cmd)` is `child_process.execFile("/bin/sh", ["-c", cmd])` with `maxBuffer` set high (for example 256 MB). It returns `{stdout, stderr, code}`, where `code = err ? err.code : 0`. Both outputs are `.trim()`med, as in the original.

### 3.4 `executeQuery(query, config, profile)`: the input stage

1. **IP sets.** For each of `dipSet`, `sipSet` and `anySet` with `…Enabled` set and a value: load the set. Then:
   - If it is **missing**, record the error "IP set <id> not found". The original threw.
   - If it is `isOutputStale`, mark `isIpsetStale = true` and rebuild it in this order:
     1. Write `setTextFile(id)` with `set.contents`, using `fs/promises`.
     2. In SSH mode, run `scp` (`ipsetRebuildCommands().scp`).
     3. Run `rm`.
     4. Run `build`, which is `rwsetbuild`.
     5. If `build` exits with code 0, write `{isOutputStale: false}` to the set and push it.

     **Await the file write before the scp.** The original started the write and the scp concurrently.

     A non-empty stderr from any step is added to `errors`.
2. If there are any `errors`, return `{result: "", error: errors.join("\n"), code: 255}`.
3. If neither `query.isInputStale` nor `isIpsetStale` is true, return `{"", "", 0}`. The cached `.rwf` is still valid.
4. **Tuple files.** Handle `tupleFile` the same way with `tupleRebuildCommands()`, whose build step is `cat`. Set `isTupleStale`, collect errors, and return them with code 255.
5. If neither `query.isInputStale` nor `isTupleStale` is true, return `{"", "", 0}`.

   ⚠ This reproduces a 1.5.3 bug: a stale **IP set** with fresh input rebuilds the `.rws` but does not re-run `rwfilter` (golden `exec-local-ipsets`). **Recommended fix:** test `!query.isInputStale && !isIpsetStale && !isTupleStale` here, and list `exec-local-ipsets` in the server's deviations file.
6. Run `inputCommand(query, config, profile)`. If stderr contains `"Rejected"`, treat the error as empty, because rwfilter prints that for filtered records. Return `{stdout, stderr, code}`.

### 3.5 Methods that call the input stage directly

- **checkConnection.** Insert a quick query through `QueryService.create` with `{interface:"cmd", cmd:"--protocol=0-255", isQuick:true}`, then run `executeQuery`. If there is an error, return 502 with that error. Otherwise return `{ok: true}`. Quick queries are cleaned up later.

  ⚠ In 1.5.3 the new quick query had `isInputStale: false`, so `executeQuery` returned at step 3 and **nothing ran**: the check always "succeeded" (golden `exec-check-connection`). **Recommended fix:** force `isInputStale = true` on the in-memory query, so that `rwfilter` (local or over ssh) really runs. Record this as a deviation.
- **CSV** (`POST …/csv`): set `query.startRecNum = 1` and `profile = {numRecs: 0}`, then follow §3.3 **without any DB writes** of the result. Return `result`, or throw `error`.
- **rwf token** (`POST …/rwf-token`): run `executeQuery`. On error, return 502. Otherwise run `copyRwfForDownloadCommand`. A non-empty stderr is an error. Return the token.
- `execCommands.ts` uses `tempdir(config)` (`dataTempdir || "/tmp"`) everywhere. The original used `config.dataTempdir` raw, so it built `cp undefined/<id>.rwf` (golden `exec-rwf-token-local-min`). This is a deliberate deviation for the server's parity adapter.

### 3.6 Removal, scheduler, cleanup, startup

**`QueryService.remove(id)`.**
- Delete the query.
- `$pull` it from every user's `profile.dashboardQueryIds` (`server/queries.hooks.coffee`, multi) and push the changed users.
- Run `removeRwfCommand(config, id)`, ignoring errors. This came from the `after.remove` hook in `server/cleanup.coffee`.
- Push `{doc: null}`.

**Scheduler** (`server/periodic.execution.coffee`):
- `execute()`: for every query with `executingAt <= now`, call `QueryService.update(system, id, {$set: periodicExecutionSet(q)}, {skipResetSchedule: true})`. This sets `isOutputStale: true`, so §3.1 step 6 runs the query. Then call `reset()`.
- `reset()`: find the query with the earliest non-null `executingAt`, clear the timer, and set a new one for `nextSchedulerDelay(nearest?.executingAt ?? null)`. That is at least 1 second, or 30 seconds when nothing is scheduled.
- Call `execute()` once at startup.
- The system update bypasses the ownership check.

**Cleanup** (`server/cleanup.coffee`): runs every `CLEANUP.intervalMs`, which is 1 hour.
- Remove (§3.6) every query matching `{isQuick: true, executingInterval: {$lte: 0}, updatedAt: {$lt: now − 7 days}}`.
- For every query matching `{executingInterval: {$lte: 0}, updatedAt: {$lt: now − 2 days}}`, run `removeRwfCommand`. The §3.3 retry rebuilds the file the next time the query runs.
- In 1.5.3 `share.day` was undefined, so the borderline was an Invalid Date and **neither job ever removed anything**. The port implements the evident intent (`CLEANUP` constants).

**Startup:**
- Make sure the config exists (§2.2).
- Create indexes: `queries {ownerId:1}`, `queries {executingAt:1}`, `ipsets {ownerId:1}`, `tuples {ownerId:1}`, and `users {"emails.address":1}` (unique, as Meteor created it).
- Start the scheduler and the cleanup.
- For every query that is still `isOutputStale: true`, call `ExecutionService.load()`. Runs in progress were lost at shutdown. `client/execution.coffee` did this from the first browser that connected.

### 3.7 IP sets, tuples and config

- `PATCH` of an ipset or tuple file writes `planSetUpdate()`. A `contents` change marks it `isOutputStale`, so the next query that uses it rebuilds the `.rws`/`.tuple` (§3.4). **No query is re-run automatically**, as in 1.5.3.
- A `PATCH /api/config` marks every ipset and tuple file `isOutputStale`.

## 4. E-mail (replaces `server/startup.coffee`, `server/cron.coffee`, `server/methods.coffee`'s `Email.send` and `server/emailTemplates`)

- `MailService` uses nodemailer with the transport taken from `MAIL_URL`. If `MAIL_URL` is unset, it logs the message and skips sending.
- Templates: the four handlebars files. Their bodies are the `messages.*` i18n strings in `server/i18n/en.coffee`, so copy those strings into the server's templates. Template context:
  - new user: `{user, email, password, settings: {baseUrl}}`
  - reset: `{user, url, settings}`
- From address: `"Postman (FlowBAT)" <herald@<domain of MAIL_URL's user>>`, as in `share.getMailDomail()`.
- Optional: the `emails` collection queue with its 60-second sender. Sending directly is acceptable, but keep the rule that skips `@flowbat.com` addresses, which belong to the fixtures.

## 5. `/api/live` WebSocket (replaces DDP publications)

- `@fastify/websocket` at `LIVE_PATH`. The upgrade is authenticated by the session cookie. If there is no session, the server accepts and then immediately closes with `4401` (`LiveCloseCode.Unauthorized`).
- On connect, the server sends `{type: "hello", userId, serverTime}`.
- After **every** service write, including execution results, scheduler writes and hook side effects, it sends `{type: "changed", collection, id, doc}` to every socket that can see the document:
  - `queries`, `ipsets`, `tuples`: the owner's sockets.
  - `users`: the user's own sockets (their `UserDto`) and every admin's sockets.
  - `config`: admins' sockets.
- `doc: null` means the document was removed or is no longer visible.
- Clients may send `{type: "ping", id?}`, and the server replies `{type: "pong", id?}`.
- One in-process `EventEmitter` is enough for a single process (PLAN.md B3).
- **SPA contract:**
  - At login or boot, load `GET /api/queries`, `/api/ipsets`, `/api/tuples` and `/api/auth/me` (plus `/api/users` and `/api/config` for admins) into Pinia.
  - Open the socket and apply `changed` messages as upserts or deletes by `_id`.
  - On reconnect, with exponential backoff, re-fetch the lists, because messages sent while disconnected are lost.
  - The "running…" spinner is `query.isOutputStale === true`, as in the Blaze templates.

## 6. Meteor-to-API map (call sites in `client/`)

| Meteor call (file) | API |
|---|---|
| `Meteor.subscribe("currentUser"/"users"/"configs"/"queries"/"ipsets"/"tuples")` (`model.base/subscriptions.coffee`, `server/fastrender.coffee`) | `GET /api/auth/me`, `/api/users`, `/api/config`, `/api/queries`, `/api/ipsets`, `/api/tuples`, plus `/api/live` |
| `Queries.insert({isQuick})` (`routing.coffee` createQuery, `navbar`, `results` new-query, `dashboard`) | `POST /api/queries` |
| `Queries.update(id, {$set})` (editors `checkbox/chosen/date/input/radio/select/objectSelect/textarea`, `results.js.coffee`, `table.js.coffee` sort and drag, `pivoting.coffee`, `inputExecutingIntervalModal`, `dashboard` quick form) | `PATCH /api/queries/:id`. Pivoting builds the `$set` with core `pivotSet()`/`timeWindowPivots()`. |
| `Queries.update(id, {$addToSet/$pull})` (`results` field checkboxes and fieldset toggles, `charts.coffee` hidden series) | `PATCH /api/queries/:id` |
| `submit .options-form` (`results.js.coffee`) | `POST /api/queries/:id/execute` |
| `Queries.remove` (`removeQuery` route) | `DELETE /api/queries/:id` |
| `IPSets/Tuples` editor `insertObject`/`saveObject`/`remove` (`ipsetCreate`, `ipset`, `tupleCreate`, `tuple`, the remove routes) | `POST`/`PATCH`/`DELETE /api/ipsets…`, `/api/tuples…` |
| `Configs.update` (`app.coffee` `share.checkConnection`, `setupConfig`) | `PATCH /api/config`, then `POST /api/setup/complete` |
| `Meteor.call("checkConnection")` | `POST /api/check-connection` |
| `Meteor.call("loadDataForCSV", id)` | `POST /api/queries/:id/csv`, then core `buildCsv()` |
| `Meteor.call("getRwfToken", id)`, then `/dump/:token` | `POST /api/queries/:id/rwf-token`, then `GET /dump/:token` |
| `Meteor.call("addNewUser")` (`newUser`, `setupAdminAccount`) | `POST /api/users`, `POST /api/setup/admin` |
| `Meteor.call("setPassword", id, pw)` (`changePasswordAlertDescription`) | `POST /api/users/:id/password` |
| `Meteor.users.update(id, {$set: {emails.0.address, profile.name, group}})` (`user.js.coffee`) | `PATCH /api/users/:id` |
| `Meteor.users.remove(id)` (`removeUserAlertButtonsPanel`) | `DELETE /api/users/:id` |
| `Meteor.users.update(me, {"profile.numRecs"})` (`results`), `{"profile.locale"}` and `{isNew:false}` (`app.coffee` loginCallback) | `PATCH /api/auth/me/profile` |
| `Meteor.users.update(me, {$addToSet/$pull: dashboardQueryIds})` (`dashboard`) | `PUT`/`DELETE /api/auth/me/dashboard/:queryId` |
| `Meteor.loginWithPassword` (`welcome`, `login`, `setupAdminAccount`), `Meteor.logout` (`navbar`) | `POST /api/auth/login`, `/logout` |
| `Accounts.forgotPassword`, `Accounts.resetPassword` with `Accounts._resetPasswordToken` | `POST /api/auth/forgot-password`, `/reset-password`. The SPA route is `/reset-password/:token`. |
| `$.validator` `uniqueEmail` (looked up `Meteor.users` on the client) | Client-side check against `GET /api/users` (admin). The server still enforces 409. |
| `share.Configs.findOne()` in the "Final query" helper | `GET /api/queries/:id/preview` |

## 7. Decisions and ambiguities resolved

- **D1. Roles.** `share.Security.effectiveRoles` mapped both groups to `["admin","analyst"]`, and `hasRole` indexed it by the user's group. As a result, **every analyst passed every admin check** in 1.5.3: admin menus, the config, user management. The plan's verification step 10 expects analysts to see no admin pages. The port uses `ROLE_GRANTS` (analyst → analyst only) and keeps `hasRoleLegacy` for reference. Migrated analysts lose admin access, which is intended.
- **D2. Open sign-up removed**, and **setup admin** creation is allowed only while there are zero users (§2.1, §2.2).
- **D3. Changing your own password requires `currentPassword`.** New passwords must be at least 4 characters, the old login-form rule.
- **D4. Analysts may edit their own `numRecs`, `locale` and dashboard** (§2.1). Before, only the D1 bug made this possible.
- **D5. Query `$set` validation is tighter:** the enums in `QuerySetSchema`, `executingInterval >= 0`, `startRecNum >= 1`, `executingAt`/`updatedAt` computed by the server, and set and tuple references owned by the caller.
- **D6. Pivoting on `type`** now sets `types`/`typesEnabled`. The original wrote a non-existent `type` field, which the server rejected.
- **D7. Quick queries left behind** were never deleted on route exit in 1.5.3, because `onStop` referenced an undefined `data`. The SPA should keep that behaviour and rely on the 7-day cleanup, so that the browser Back button still works.
- **D8. Bugs whose fixes the server should record as deviations:**
  - the stale IP set rwfilter skip (§3.4 step 5)
  - checkConnection running nothing (§3.5)
  - `undefined/` temp paths (§3.5)
  - the unbounded "Error opening file" retry (§3.3)
  - the cleanup never running (§3.6)
- **D9. Tokens.**
  - Download tokens are tied to the requesting user and expire.
  - `/dump/:token` validates the token format.
  - Reset tokens expire after 3 days.
