# Plan B server (B3 + server parts of B5) — branch `modernize/b-server`, worktree `~/src/FlowBAT-B-server`

Instructions: `PROGRESS-B.md` ("Instructions for the server agent"); contract `API.md` + `packages/core/src/api.ts`.

## Status: complete

| Item | State |
|---|---|
| Every `ENDPOINTS` route + `/api/live` | done (route-coverage test) |
| Services (Query, Execution, Set, Config, User, Mail, Scheduler, Cleanup, LiveHub, DownloadTokens) | done |
| Parity (`npm run parity`, server adapter) | **759 passed, 0 failed, 84 allowed, 0 skipped** |
| Server tests (`npm test -w @flowbat/server`) | 47 pass: `api` 30, `silk` 11 (real SiLK on /data), `services` 6 |
| SSH mode (`npm run test:ssh -w @flowbat/server`) | 4 pass against container `flowbat-b-silk-ssh` (ubuntu:26.04, Track C `silk-build.sh --analysis-only`) |
| typecheck / lint / build | clean |
| B5 server: production build, `support/flowbat.service`, `support/install_flowbat_ubuntu.sh` | done; shellcheck clean; `--dry-run` on this host OK; packaged runtime started from a scratch prefix and served `/api/health`, `/` and the SPA fallback |
| `packages/core` changes | none |

## Layout (`apps/server`)

```
src/settings.ts       env + /etc/flowbat/flowbat.env (FLOWBAT_ENV_FILE overrides the path)
src/app.ts            buildApp(opts) (async): plugins, CSRF hook, user loader, routes, static SPA, lifecycle
src/context.ts        service graph
src/db.ts             collections, indexes, ensureConfig; sessions in `flowbat_sessions`
src/sessionStore.ts   Mongo store for @fastify/session (with compareAndSet)
src/live.ts           LiveHub (EventEmitter + socket fan-out)
src/auth.ts           requireLogin/requireUser/requireAdmin, pathId, per-e-mail limiter
src/errors.ts         ApiError + error handler (zod -> 400 validation, CSRF -> 403, 429)
src/run.ts            /bin/sh -c runner (trimmed stdout/stderr, 256 MB buffer)
src/services/*.ts     execution (injectable repo/run/writeFile), repository (Mongo), queries, sets, config, users, mail, scheduler, cleanup, downloads
src/routes/*.ts       auth (+setup), queries, sets, admin (config, check-connection, users), live (/dump, /api/live)
templates/*.hbs       the four e-mail templates (strings from server/i18n/en.coffee)
test/helpers.ts       real Mongo (db flowbat_b_test_<file>), Meteor-format user insert, cookie/CSRF Agent
test/ssh/             Dockerfile + setup.sh [up|down] for the SSH SiLK host (port 2522, key /tmp/flowbat-b-ssh)
```

Extra settings beyond the spec: `FLOWBAT_ENV_FILE`, `FLOWBAT_WEB_DIST` (`none` disables static hosting), `FLOWBAT_LOGIN_RATE_LIMIT` (default 10/min), `LOG_LEVEL`.

## Deviations (test/parity/deviations/server.json = core.json + 7 exec entries)

ssh single-quoting (`exec-ssh-ipsets-tuples`, `exec-rwf-token-ssh`), `exec-unsafe-config` (quoting), `exec-local-ipsets` (stale IP set re-runs rwfilter),
`exec-ssh-default-identity` (stale tuple file rebuilt + rwfilter re-run even with fresh input — goes one step beyond API.md §3.4, which kept the step-3 early return),
`exec-rwf-token-local-min` (tempdir fallback), `exec-check-connection` (really runs rwfilter).
Behaviour changes not visible in parity: one "Error opening file" retry; rwf-token re-runs the input stage once if the cached .rwf is gone; missing set => error text; per-query serialisation + versioning (API.md §3.2) with a guard re-marking stale if an update lands during the result write.

## Notes for the web agent / integrator

- **CSRF:** secret is in its own signed cookie `flowbat.csrf` (survives the session regeneration at login/logout). Fetch `GET /api/auth/csrf` once at boot and send `x-csrf-token` on every POST/PUT/PATCH/DELETE (including login and setup). After logout the same token stays valid.
- Session cookie `flowbat.sid`: httpOnly, SameSite=Lax, Secure when BASE_URL is https, 14 days, not rolling.
- Empty bodies are fine (`POST /execute`, `/logout`, `/csv`, `/rwf-token` with or without `content-type: application/json`).
- `user`-level endpoints need a group (admin/analyst): a groupless user gets **403**; analysts get **403** on admin endpoints; anonymous **401**.
- Own password change: wrong/missing `currentPassword` -> **400 validation**, `details[0].path = ["currentPassword"]`. Self change keeps the current session but ends others; an admin reset ends all the target's sessions (their sockets close with 4401).
- PATCH query with a foreign/missing set: 400 validation, path `["$set","dipSet"]` (create: `["dipSet"]`).
- `/api/live`: `hello` first; `changed` messages carry full docs (dates as ISO strings). A query run produces: the PATCH echo (`isOutputStale:true`), then possibly ipset/tuple `isOutputStale:false` updates, then the result doc. Removal = `doc:null`. Cross-origin `Origin` or no session => accepted then closed 4401. Logout closes that session's sockets with 4401.
- rwcount/rwstats in **cmd** mode use `rwcountCmd`/`rwstatsCmd` (builder fields ignored), as in 1.5.3. rwfilter needs a partitioning option (e.g. `--protocol=0-255`).
- `/dump/:token` needs the same logged-in user who requested the token; tokens expire after 1 h (files then deleted by cleanup).
- Dev: `MONGO_URL='mongodb://127.0.0.1:27017/flowbat_b?replicaSet=rs0&directConnection=true' SESSION_SECRET=<32+ chars> PORT=3100 npm run dev -w @flowbat/server` (set `FLOWBAT_ENV_FILE=/dev/null` if /etc/flowbat exists). The `flowbat_b` database currently holds only the initial config.

## Known gaps

- Login rate limit is in-memory (single process), per IP (@fastify/rate-limit) and per e-mail (own counter).
- The `emails` queue collection is not used (mail is sent directly; failures are logged, not retried).
- Installer not run for real (dry run only, as instructed); the Playwright smoke test and README rewrite belong to the integrator (B5).
- `npm ci --omit=dev` in the install prefix still pulls a few non-runtime packages (`esbuild` via the lockfile's workspace graph); harmless (~71 MB node_modules).
