# Plan B progress (branch `modernize/rewrite-fastify-vue`, worktree `~/src/FlowBAT-B`)

Plan: `docs/modernization/PLAN.md`, sections B1–B5. API contract: `packages/core/src/api.ts`, explained in `docs/modernization/API.md`.

## Status

| Stage | Owner | Status |
|---|---|---|
| B1 workspace skeleton | core agent | **done** (2026-12-17) |
| B2 `packages/core` + parity | core agent | **done** (2026-12-17) |
| API contract (`api.ts`, `API.md`) | core agent | **done** (2026-12-17) |
| B3 `apps/server` | server agent | **done** (2026-12-17), see `PROGRESS-B-server.md` |
| B4 `apps/web` | web agent | complete: all routes ported, Vitest 18, Playwright 3.1-3.12 pass (see PROGRESS-B-web.md) |
| B5 build and install, README, removal of the Meteor tree | last | server parts done (`support/install_flowbat_ubuntu.sh`, `support/flowbat.service`); README rewrite, Meteor tree removal and e2e smoke test remain |

### Checks at the end of stage B1/B2

```
npm ci
npm run typecheck   # core (tsc), server (tsc), web (vue-tsc): clean
npm run lint        # eslint flat config: clean
npm test            # core 281 tests, server 1, web 1, then parity
npm run build       # core -> dist, server -> dist, web -> dist
npm run parity      # @flowbat/core: 700 passed, 0 failed, 75 allowed deviations, 68 skipped
```

The 68 skipped checks are the 17 `executionCases` × 4 fields (`runExecution`). They belong to the server agent.

## Layout

```
package.json            npm workspaces ["packages/*", "apps/*"]; scripts build/test/typecheck/lint/parity/format
tsconfig.base.json      strict, ESM (NodeNext), ES2023, customConditions ["@flowbat/source"]
eslint.config.js        flat config: typescript-eslint + eslint-plugin-vue + prettier; ignores the Meteor tree
.prettierrc.json / .prettierignore / .editorconfig
packages/core           @flowbat/core: src/*.ts -> dist (tsc); vitest in test/
apps/server             @flowbat/server: Fastify 5 placeholder (src/app.ts buildApp(), src/index.ts listen)
apps/web                @flowbat/web: Vite 8 + Vue 3.5 + vue-router 5 + Pinia 4 placeholder
test/parity/adapters/core.mjs      parity adapter on packages/core/dist
test/parity/deviations/core.json   the deliberate deviations, each with its reason
```

The Meteor tree (`.meteor client server lib common bin public settings private support`) is still present as reference material. ESLint and Prettier ignore it. Delete it in B5, keeping `support/` (the Track C scripts) and `public/` assets that are still in use. The old root `package.json` (Meteor's) was replaced by the workspace root.

### `packages/core` modules

| File | Ports |
|---|---|
| `constants.ts` | `lib/app.coffee` field lists, `intval`, `INPUT_FIELDS`, chart tables, `DAY` |
| `regexps.ts` | `lib/regexps.coffee`, `createTextSearchRegexp`, `escapeRegexp` |
| `types.ts` | MongoDB document shapes (`QueryDoc`, `ConfigDoc`, `IPSetDoc`, `TupleDoc`, `UserDoc`, `EmailDoc`) |
| `ids.ts` | `randomId()` (Meteor `Random.id`), `ID_REGEX`, `METEOR_ID_REGEX` |
| `dates.ts` | the moment 2.7 calls: `parseSilkDate` (forgiving parser, byte-compatible), `formatUtc` |
| `shellQuote.ts` | **new**: POSIX quoting; safe strings are returned unchanged |
| `filterOptions.ts` | `share.filterOptions`, hardened (addendum 2 and 3) |
| `config.ts` | `share.Config` `wrapCommand`, `getSSHOptions`, `getIdentityFile`, `tempdir` (addendum 4 and 5) |
| `query.ts` | `share.Query` `inputOptions`, `inputExclusions`, `inputCommand`, `outputCommand`/rwcut/rwstats/rwcount, `availableChartTypes`, `displayName`, `path`, `rwstats*IsEnabled` |
| `parse.ts` | result parsing from the `Query` constructor: `parseResult`, `parseTableResult`, `parseChartResult` |
| `defaults.ts` | `common/*.defaults.coffee`: `applyQueryDefaults`, `applyIPSetDefaults`, `applyTupleDefaults`, `applyUserDefaults`, `applyUserSetHooks`, `QUERY_BLANK_VALUES`, `QUERY_RESET_VALUES`, `initialConfig` |
| `hooks.ts` | every collection hook as a pure function: `planQueryUpdate`, `shouldExecuteAfterUpdate`, `executeQuerySet`, `periodicExecutionSet`, `executionResultSet`, `planSetUpdate`, `planConfigUpdate`, scheduler and cleanup constants |
| `execCommands.ts` | the inline commands in `server/execution.coffee` and `cleanup.coffee` (scp, rm, rwsetbuild, cat, cp), quoted |
| `entities.ts` | `share.IPSet`, `share.Tuple`, `share.User` helpers |
| `security.ts` | `lib/security.coffee` (see decision D1) |
| `pivot.ts` | `client/pivoting.coffee` → `pivotSet`, `timeWindowPivots` |
| `csv.ts` | the CSV export from `results.js.coffee` and `csv.js` → `buildCsv` |
| `schemas.ts` | zod schemas for every `check()` in `server/security/*`, `methods.coffee` and `execution.coffee`, plus config validation |
| `api.ts` | the REST and WebSocket contract (also exported as `@flowbat/core/api`) |

## Decisions (stage B1/B2)

1. **Toolchain versions, pinned exactly:**
   - TypeScript **6.0.3**, not 7.x, because `typescript-eslint` 8.76 supports `<6.1`.
   - zod 4.6.7, vitest 5.1.2, eslint 10.17, typescript-eslint 8.76, prettier 3.10.3.
   - fastify 5.12.10, vite 8.4.4, vue 3.5.47, vue-router 5.7.3, pinia 4.1.1, vue-tsc 3.4.3, @vitejs/plugin-vue 6.1.1, tsx 4.23.16.
   - @types/node 22.20.8. The runtime is Node ≥ 22.12.

   Add new dependencies with exact versions (`npm i -E`).
2. **Consuming core from source:** `@flowbat/core`'s `exports` has a custom `@flowbat/source` condition that points to `src/*.ts`.
   - Typecheck (`tsconfig.base.json` `customConditions`), Vitest (`resolve.conditions`) and Vite all use it, so the server and web never need a rebuilt core during development.
   - Production builds use `dist`: `apps/server/tsconfig.build.json` clears `customConditions`, and the root `build` builds core first.
   - Node at runtime resolves `dist`. In dev, `tsx --conditions=@flowbat/source` uses the source.
3. **Core is browser-safe:** no Node imports, `lib: ES2023`. `getDefaultIdentityFile()` reads `process.env.PWD` only through `globalThis`. The server must call `setDefaultIdentityFile(path)` at startup, for example from a `FLOWBAT_SSH_IDENTITY` env var defaulting to `/etc/flowbat/identity`.
4. **Security fixes (addendum 1–6), all in core:**
   - `shellQuote` leaves safe strings (`[A-Za-z0-9_@%+=:,./-]`) unquoted, so normal commands are byte-identical to 1.5.3.
   - The ssh remote command is always single-quoted, so every ssh golden string changes from `"…"` to `'…'`.
   - `filterOptions`:
     - runs the character whitelist **before** the blacklist
     - turns any whitespace other than space or tab into a space
     - bans an option when its name is a prefix of a banned option or starts with one (SiLK's getopt_long abbreviation rule)
     - drops the separate value token of a banned option
     - adds `--plugin`, `--pager`, `--output-path` and `--copy-input` to the list

     One consequence: one-letter abbreviations such as `--a`, `--c`, `--d`, `--p` and `--x` are removed. SiLK rejects them anyway as ambiguous.
   - Config values are validated on save (`ConfigUpdateSchema`) and quoted where they are used.
   - Ids are validated (`ID_REGEX`) and quoted.
   - The rwcount `head` count is an integer sum.
   - Regression tests (`packages/core/test/security.test.ts`) run the generated commands through a real `/bin/sh` with stub SiLK, ssh and scp binaries, and fail if any payload executes.
5. **Hooks are pure functions plus explicit service steps.** See API.md §3. The follow-up updates (`chartType`, `isInputStale`) are folded into a single write.
6. **The API keeps Mongo-style modifiers for queries** (`PATCH /api/queries/:id` takes `{$set, $addToSet, $pull}`). The Blaze editors produced exactly these, so the Vue port can keep the same calls. Ipsets, tuples, config and users use plain partial objects.

## Parity result and deviations

`node test/parity/verify.mjs test/parity/adapters/core.mjs --allow test/parity/deviations/core.json` gives **700 passed, 0 failed, 75 allowed, 68 skipped.** Every allowed deviation is a security fix:

| Reason | Cases |
|---|---|
| #5 ssh remote command single-quoted | every ssh `inputCommand`/`outputCommand`: `ssh-*`, `set-ssh`, `stats-ssh`, `stats-fixture`, `count-fixture`, `cmd-fixture-dashboard`, `cut-sort-ssh`, `count-ssh-table`, `excl-cmd-site-config`, `file-pcap-ssh`, `stats-cmd-filtered`, and the ssh fields of the cases below |
| #1 rwstats builder filtered | `stats-builder-unfiltered`, `stats-builder-unfiltered-ssh` |
| #2 newlines | `quote-newline-cmd`, `quote-newline-builder-field`, `quote-newline-ssh-exclusion`, `fo-newlines-tabs` |
| #3 prefix and separate values | `cmd-banned-prefix-bypass`, `fo-banned-prefix`, `fo-banned-space-value`, `bld-additional-params-filtered`, `count-cmd-filtered`, `fo-metachars` (`--a=` is a prefix of `--all-destination`) |
| #4 config quoted | `quote-unsafe-config-ssh`, `-local`, `-rwstats`, `-rwcount` |
| #6 ids and profile | `quote-unsafe-id`, `quote-unsafe-profile` |

`packages/core/test/golden.test.ts` runs the same comparison in Vitest against the source, honouring the same deviations file.

## Ambiguities found in the original, and how they were resolved

The details are in API.md §7.
- **Roles (D1):** analysts were effectively admins (`effectiveRoles.analyst = ["admin","analyst"]`). The port grants analysts only the analyst role.
- **`share.day` is undefined**, so `cleanup.coffee` never removed anything. The port implements the 7-day and 2-day intent.
- **collection-hooks `fieldNames`** come from the caller's modifier, so the `executingAt` after-hook never re-armed the scheduler. The port re-arms whenever `executingAt` changes.
- **The nested after-hook updates could start two executions,** and any update while a query was stale started another. The port uses a single write plus the per-query serialisation and versioning described in API.md §3.2.
- **checkConnection never ran a command;** a stale IP set does not re-run rwfilter; there are `undefined/` temp paths; the "Error opening file" retry is unbounded. These are recommended fixes for the server agent (API.md §3.3–3.5), which records them as server parity deviations.
- **Pivot on `type`** wrote a non-existent field. Fixed in `pivotSet` (sets `types`).
- **Open client sign-up** (`Accounts.createUser` from the navbar) and **repeatable setup-admin creation** are closed.
- **Quick-query removal on leaving the route never worked** (undefined `data`). The SPA should keep relying on cleanup.
- **The analysts' `numRecs` and dashboard updates** were only allowed through the D1 bug. They are now explicit self-service endpoints.
- **`Match.App.Id` allowed verbose fixture ids.** `ID_REGEX` (`^[A-Za-z0-9]{1,64}$`) keeps migrated databases working.
- **moment 2.7's forgiving parser** (`not-a-date` → year 0000) is reproduced exactly by `dates.ts`. No date-library deviation was needed.

---

## Instructions for the server agent (B3: `apps/server`)

Work only in `~/src/FlowBAT-B`. Read `docs/modernization/API.md` in full first. `packages/core` is the source of truth for every command string, hook and schema, so **do not re-implement any of them in the server**. If you find a bug in core, fix it in core with a test, and keep `npm run parity` green.

1. **Plugins:**
   - `@fastify/mongodb` (official driver)
   - `@fastify/cookie`
   - `@fastify/session` with a Mongo session store
   - `@fastify/csrf-protection`
   - `@fastify/rate-limit`
   - `@fastify/static` (serves `apps/web/dist` with an SPA fallback to `index.html` for non-`/api`, non-`/dump` GETs)
   - `@fastify/websocket`
   - `bcrypt` (or `bcryptjs`)
   - `nodemailer`
   - `handlebars`

   Pin exact versions.
2. **Config** comes from the environment, optionally loaded from `/etc/flowbat/flowbat.env`:
   - `PORT` (1800)
   - `HOST` (127.0.0.1)
   - `MONGO_URL`
   - `SESSION_SECRET` (required, at least 32 characters)
   - `MAIL_URL`
   - `BASE_URL`
   - `FLOWBAT_SSH_IDENTITY`
   - `FLOWBAT_DOWNLOAD_DIR` (default `/tmp`)

   Call `setDefaultIdentityFile()` at startup.
3. **Routes:** implement every key in `Endpoints` (`api.ts`), with the auth levels from API.md §1. Validate bodies with the named zod schemas, and turn `ZodError` into `ApiErrorBody` 400 `validation`. Add a test that every `ENDPOINTS` entry is registered.
4. **Services, exactly as in API.md §3:**
   - `QueryService`: `create`/`update`/`remove` using `applyQueryDefaults`, `planQueryUpdate`, `shouldExecuteAfterUpdate`.
   - `ExecutionService`: `load`, `executeQuery`, `csv`, `rwfToken`, `checkConnection`, built on `inputCommand`/`outputCommand` and `execCommands.ts`. Use `execFile("/bin/sh", ["-c", cmd])` behind an injectable `run()` so tests can script responses. Per-query serialisation and versioning are described in §3.2.
   - `SetService` (ipsets and tuples)
   - `ConfigService`
   - `UserService`, including Meteor-compatible bcrypt over sha256hex
   - `MailService`
   - `Scheduler`
   - `Cleanup`
   - `LiveHub` (an EventEmitter plus the WebSocket fan-out, per API.md §5)
5. **Parity:** write `test/parity/adapters/server.mjs`. It should re-export everything from `adapters/core.mjs` and add `runExecution(scenario)`, driving `ExecutionService` with an in-memory repository and a scripted `run()`. Return `{exec, writes, dbUpdates, outcome}` in the order and shapes `README.md` specifies.
   - Put deliberate differences in `test/parity/deviations/server.json`. Start from a copy of `core.json` and add: the ssh-quoted execution commands; `exec-unsafe-config`; `exec-rwf-token-local-min` (tempdir fallback); `exec-check-connection` (now runs rwfilter); `exec-local-ipsets` (if you apply the stale-ipset fix); and anything else, each with its reason.
   - Target: `node test/parity/verify.mjs test/parity/adapters/server.mjs --allow test/parity/deviations/server.json` with 0 failed and 0 skipped. Then point the root `parity` script at the server adapter.
6. **Tests:** Fastify `inject` tests for auth (login with a real Meteor-format hash: `bcrypt(sha256hex("123123"))`), ownership (404 for other users' documents), the analyst-versus-admin checks, CSRF, setup flow, PATCH hook behaviour, scheduler timing (fake timers) and cleanup. For Mongo, use `mongodb-memory-server`, or the running `flowbat-mongo` container (`MONGO_URL=mongodb://127.0.0.1:27017/flowbat_test?replicaSet=rs0&directConnection=true`, through `sg docker -c` if you need the docker CLI).
7. **Do not touch `apps/web`** except to read it. Update this file's B3 row and add a "Server notes" section.

## Server notes (B3)

Full details, deviations and integration notes: **`docs/modernization/PROGRESS-B-server.md`**. In short: every endpoint and `/api/live` implemented; `npm run parity` now uses `test/parity/adapters/server.mjs` with `deviations/server.json` (759 passed, 0 failed, 84 allowed, 0 skipped); 47 server tests against real MongoDB and SiLK, plus 4 SSH-mode tests (`npm run test:ssh -w @flowbat/server`). No `packages/core` changes. CSRF secret lives in the signed cookie `flowbat.csrf`.

## Instructions for the web agent (B4: `apps/web`)

Work only in `~/src/FlowBAT-B/apps/web`, plus i18n assets you create. Read `docs/modernization/API.md` §§1, 2, 5 and 6 first. **Code against `@flowbat/core/api` types only.** The server is being built in parallel, so mock the API in tests (for example `msw`, or a fake `fetch`).

1. **API client:** a small typed `fetch` wrapper:
   - `request<K extends EndpointKey>(key, {params, body})` returning `ResponseOf<K>`, with paths from `buildPath`.
   - It sends `credentials: "same-origin"` and `x-csrf-token` (fetched from `GET /api/auth/csrf` at boot).
   - It throws a typed error carrying the `ApiErrorBody`.
2. **Stores (Pinia):** `session` (me and setup status), `queries`, `ipsets`, `tuples`, `users` (admin), `config` (admin). Load them from the list endpoints, then keep them current from `/api/live` `changed` messages. Re-fetch after a reconnect.
3. **Routes:** port `client/routing.coffee` one-to-one (`SPA_ROUTES` in `api.ts`, plus `/reset-password/:token`). Guards follow API.md §2.2. Admin-only routes show "not found" to non-admins, as `data()` returning null did.
4. **Templates:** port every Jade template to an SFC, per PLAN.md B4 (layout, navbar, footer, dashboard, query builder and cmd, results table/chart/rwstatsCmd/rwcountCmd/fieldsets/pagination/sort/column reorder, exclusions, ipset and tuple list/create/edit, users, profile, config, setup, help, login/welcome, modals).
   - Use core helpers instead of re-deriving logic:
     - `queryDisplayName`, `setDisplayName`
     - `parseTableResult`, `parseChartResult`, `availableChartTypes`
     - `rwstats*IsEnabled`
     - `pivotSet`, `timeWindowPivots`
     - `buildCsv`
     - `RWCUT_FIELDS` and the other field lists
     - `NUM_RECS_OPTIONS`
     - `START_DATE_OFFSETS`
     - `userNameParts`
     - `hasRole`, `groups`
   - The "Final query" panel uses `GET /api/queries/:id/preview`. Re-fetch it after the query changes.
5. **Libraries:** bundle everything, with no CDN. Bootstrap 5 with self-hosted fonts, Tom Select (instead of chosen), SortableJS (instead of dragtable), Chart.js through `vue-chartjs` (instead of Google Charts; chart types from `availableChartTypes`), vue-i18n (with strings from `client/i18n/en.coffee`). No jQuery. Pin exact versions.
6. **Changed behaviour to reflect in the UI:**
   - There is no sign-up form or Google login.
   - The profile page's password change needs the current password.
   - The CSV and rwf errors come back as `ApiErrorBody.message`.
   - Quick queries are not deleted when you leave them (decision D7).
7. **Tests:** Vitest with `@vue/test-utils` and `happy-dom`/`jsdom` for the stores, the router guards and key components. Keep `npm run typecheck` (vue-tsc) and `npm run lint` clean. Update this file's B4 row and add a "Web notes" section.

Both agents: commit at milestones with messages ending in the `Co-Authored-By` line. Never push. Run `npm run typecheck && npm run lint && npm test && npm run build` before each commit.
