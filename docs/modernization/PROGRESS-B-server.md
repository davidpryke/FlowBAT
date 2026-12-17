# Plan B server (B3) progress — branch `modernize/b-server`, worktree `~/src/FlowBAT-B-server`

Instructions: `PROGRESS-B.md` ("Instructions for the server agent"), contract `API.md` + `packages/core/src/api.ts`.

## Status (WIP checkpoint)

Done (typechecks, builds, not yet tested):
- `apps/server/src/settings.ts` env + `/etc/flowbat/flowbat.env` (`FLOWBAT_ENV_FILE`, `FLOWBAT_WEB_DIST`, `FLOWBAT_LOGIN_RATE_LIMIT` extra)
- `errors.ts` (ApiErrorBody mapping), `run.ts` (/bin/sh -c runner), `db.ts` (collections, indexes, ensureConfig),
  `sessionStore.ts` (Mongo store, collection `flowbat_sessions`), `live.ts` (LiveHub), `auth.ts` (guards, per-email limiter),
  `context.ts` (service graph), `app.ts` (`buildApp(opts)` async), `index.ts`
- services: `execution.ts` (ExecutionService, injectable repo/run/writeFile), `repository.ts` (Mongo repo),
  `queries.ts`, `sets.ts`, `config.ts`, `users.ts`, `mail.ts` (+ `apps/server/templates/*.hbs`), `scheduler.ts`, `cleanup.ts`, `downloads.ts`
- routes: `routes/auth.ts` (auth+setup), `queries.ts`, `sets.ts`, `admin.ts` (config, check-connection, users), `live.ts` (/dump, /api/live)
- `test/parity/adapters/server.mjs` written (not yet run)

## Next steps (exact)
1. DONE: parity 759 passed, 0 failed, 84 allowed, 0 skipped (`npm run parity` now uses the server adapter; `parity:core` kept). Needs `cd test/parity && npm ci` once.
2. DONE: `test/parity/deviations/server.json` (core.json + 7 exec entries, each with a reason).
3. DONE: 47 server tests (api 30, silk 11, services 6) pass with `npm test`; typecheck, lint, build clean.
   `MONGO_URL=mongodb://127.0.0.1:27017/flowbat_b?...` (use per-file db names), real SiLK on /data: endpoints, ENDPOINTS coverage,
   Meteor-format login, ownership/admin, CSRF, setup, rwcut/rwstats/rwcount e2e, csv + rwf download, scheduler, websocket (ws pkg).
4. DONE: `apps/server/test/ssh/{Dockerfile,setup.sh}` (image+container `flowbat-b-silk-ssh`, 127.0.0.1:2522, key /tmp/flowbat-b-ssh) + `test/ssh.test.ts` (4 pass; gated by FLOWBAT_TEST_SSH=1; `npm run test:ssh -w @flowbat/server` does up/test/down).
5. B5: systemd unit template, rewrite support/install_flowbat_ubuntu.sh, shellcheck, dry run.
6. Fill "Server notes" in PROGRESS-B.md; lint/typecheck/test/build before commits.

## Design notes for the web agent
- CSRF secret is in its own signed cookie `flowbat.csrf` (survives login session regeneration). Fetch `GET /api/auth/csrf` once at boot; send `x-csrf-token` on every POST/PUT/PATCH/DELETE.
- Empty JSON bodies are accepted (POST without body is fine).
- `user`-level endpoints need a group (admin/analyst); a user with no group gets 403. Admin endpoints give 403 to analysts.
- Wrong `currentPassword` on own password change: 400 `validation`, details path `["currentPassword"]`.
- WebSocket rejects cross-origin `Origin` (closes 4401).
