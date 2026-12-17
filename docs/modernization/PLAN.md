# FlowBAT modernization for Ubuntu 26.04: two competing plans

## Context

FlowBAT v1.5.3 was last updated in March 2018. It is a **Meteor 1.6** app with about 150 CoffeeScript files, 62 Jade templates and 46 Stylus files. The server shells out to SiLK (`rwfilter | rwcut / rwstats / rwcount / rwsort / rwsetbuild`), either locally or over SSH, and stores results in MongoDB, which Meteor pub/sub then pushes live to the browser. It no longer installs or runs on current systems for these reasons:

- **Runtime**: it needs Node 8.9.3 via nvm and `fibers` (`Npm.require('fibers/future')`, used about 45 times, mostly in `server/execution.coffee` and `server/exec/exec.js`). Fibers do not build on modern Node.
- **Database**: the installer runs `apt-get install mongodb-server`, a package Ubuntu has dropped.
- **Packages**: `mquandalle:jade`, `stylus`, `staringatlights:fast-render`, `cmather:handlebars-server` and an old `iron:router` all have no Meteor 3 support. The `packages/*` directories are empty leftovers from Meteorite (`smart.json`).
- **Browser**: `client/templates/layout/layout.html.jade` loads `https://www.google.com/jsapi`, which Google has retired. Charts therefore break.
- **Installer**: `support/install_flowbat_ubuntu.sh` only handles trusty (upstart) and xenial. SiLK scripts pin SiLK 3.16, YAF 2.9.3 and Python 2, use `/etc/rc.local`, and download a dead MaxMind GeoIP URL.
- **Repo clutter**: the committed build output (`private/bundle`, 12 MB) and `private/SO.tar.gz` (18 MB) are stale.

**Goal:** two independent agents each build one approach on its own branch so the results can be compared. Both target Ubuntu 26.04 server, run MongoDB 8 in **Docker**, keep the **existing MongoDB data model** (so old FlowBAT databases can be migrated), and keep every current feature.

**Branches:**
- `modernize/common-silk`: Track C, shared tooling. Do it first or in parallel; both A and B use it.
- `modernize/meteor3`: Plan A.
- `modernize/rewrite-fastify-vue`: Plan B.

Each agent should work in its own git worktree off `master`.

---

## Feature inventory (both plans must keep all of this)

Source of truth: the current code. Key files:

- **Query model and SiLK command building:** `lib/transformations.coffee`
  - `share.Config.wrapCommand/getSSHOptions`
  - `share.Query.inputCommand/outputRwcutCommand/outputRwstatsCommand/outputRwcountCommand`
  - result parsing and `availableChartTypes`
- **Helpers:** `lib/app.coffee`
  - `share.filterOptions` is the option blacklist and character whitelist, and it must be kept.
  - Field lists: `rwcutFields`, `rwstatsValues`, `rwcountFields`, `rwcountLoadSchemes`.
- **Execution pipeline:** `server/execution.coffee`
  1. Write IP sets to `.txt`, then build `.rws` with `rwsetbuild`.
  2. Write tuple files.
  3. Run `rwfilter` into `<tempdir>/<queryId>.rwf`.
  4. Run the output command.
  5. Re-run if the output command reports "Error opening file".
  6. Copy over scp when in SSH mode.

  It also implements the `checkConnection`, `loadDataForCSV` and `getRwfToken` methods.
- **Stale-flag state machine:** the collection hooks in `common/queries.hooks.coffee`, `server/executingAt.query.hooks.coffee` and the top of `server/execution.coffee`. The fields involved are `isInputStale`, `isOutputStale`, `queryBlankValues` and `chartType`.
- **Scheduled re-execution:** `server/periodic.execution.coffee` uses `executingAt` and `executingInterval`.
- **Cleanup:** `server/cleanup.coffee` removes old quick queries and cached `.rwf` files.
- **Downloads:** `server/routing.coffee` serves `/dump/:token` as an rwf download.
- **Security and validation:** `server/security/*.coffee` holds the per-collection `check()` schemas and ownership/admin rules. `lib/security.coffee` defines the admin/analyst roles.
- **Data access:**
  - Publications are in `server/model/publications.coffee`.
  - Fixtures and the first-run setup flow are in `server/fixtures.coffee`, `setupAdminAccount` and `setupConfig`.
- **Users and email:** `server/methods.coffee` handles `addNewUser` and `setPassword`. Email templates are in `server/emailTemplates/*.handlebars`, and the email queue is in `server/startup.coffee`.
- **UI:**
  - Routes are in `client/routing.coffee`.
  - Templates are in `client/templates/**`: dashboard, query builder/cmd, results table/chart/rwstats/rwcount, ipsets, tuples, users, config, help.
  - Behavior code: `client/pivoting.coffee` (click-to-pivot), `client/autocomplete.coffee` and `client/charts.coffee`.

---

## Track C: common SiLK/infra tooling (branch `modernize/common-silk`)

Both plans' installers call these scripts. Delete the legacy files on this branch too.

1. **`support/silk-build.sh`** replaces `silkonabox.sh`, `silkanalysisonly.sh` and `silkonaboxcentos6.sh`.
   - Look up the current versions at `https://tools.netsa.cert.org/releases/` instead of hardcoding them. Expect roughly libfixbuf 3.x, YAF 2.16+/3.x and SiLK 3.23+.
   - Apt build dependencies: `build-essential pkg-config libglib2.0-dev libpcap-dev zlib1g-dev liblzo2-dev libssl-dev python3-dev`. Drop `python-dev`.
   - Build order:
     - libfixbuf, then YAF with `--enable-applabel`.
     - SiLK with `--with-libfixbuf --with-python=python3 --enable-ipv6`.
   - After building: write `/etc/ld.so.conf.d/silk.conf` and run `ldconfig`.
   - Modes: `--analysis-only` (SiLK only) and `--sensor` (adds YAF and rwflowpack).
2. **Flow collection services (sensor mode).** Write systemd units `rwflowpack.service` and `yaf@<iface>.service`, using the same arguments as the old rc.local lines, with data in `/data`. Remove the rc.local editing.
3. **GeoIP.** Build `country_codes.pmap` with `rwgeoip2ccmap` using one of two sources:
   - MaxMind GeoLite2 Country CSV when `MAXMIND_LICENSE_KEY` is set.
   - Otherwise the DB-IP Lite country CSV, which is CC-BY and needs no key.

   Check which input formats the installed `rwgeoip2ccmap` accepts.
4. **`support/mongo-docker.sh`** runs MongoDB 8:
   - Installs `docker.io` from Ubuntu.
   - Runs `docker run -d --name flowbat-mongo --restart unless-stopped -p 127.0.0.1:27017:27017 -v flowbat-mongo:/data/db mongo:8 --replSet rs0 --bind_ip_all`, then `rs.initiate()` so the oplog and change streams are available.
   - Prints `MONGO_URL` and `MONGO_OPLOG_URL`.
   - Adds a `--migrate-from <mongodump dir>` option that runs `mongorestore` for users of old installs. Document the `mongodump` step to run on the old box.
5. **`support/flowbat_https.sh`** is rewritten for current nginx:
   - TLS 1.2/1.3 only.
   - Websocket upgrade headers, which DDP (A) and SSE/WS (B) need.
   - A self-signed certificate by default, with an optional `certbot --nginx` path.
   - Bind FlowBAT itself to 127.0.0.1.
6. **Remove legacy files:**
   - `support/install_flowbat_centos6.sh`, `support/silkonaboxcentos6.sh`
   - `private/SO.tar.gz`, `private/bundle/`
   - `smart.json`, `smart.lock`
   - the empty `packages/*` directories
   - `mup.sample.json`
   - the committed empty `flowbat.log`

   Then add `private/bundle` and `*.log` to `.gitignore`.
7. **SiLK parity fixtures for both plans.** Add `test/parity/`, a Node script that loads the *original* `lib/app.coffee` and `lib/transformations.coffee` using the npm `coffeescript` package, with stubbed `share`, `_` and `moment`. It feeds in a corpus of query documents covering:
   - builder mode and cmd mode
   - IP sets, tuples and exclusions
   - SSH mode and local mode
   - rwcut, rwstats and rwcount

   It writes the generated `inputCommand` and `outputCommand` strings to `test/parity/golden.json`. Both plans must reproduce these strings, apart from deliberate quoting fixes, which must be listed.

---

## Plan A: upgrade in place to Meteor 3 (branch `modernize/meteor3`)

Keep the Meteor, Blaze, CoffeeScript and MongoDB architecture. Change only what Meteor 3 and Node 22 force, plus dead external dependencies.

### A1. Project skeleton
- Create a fresh `.meteor/` with the latest Meteor 3.x release (`meteor create --release 3.x --blaze` in a scratch directory, then copy `.meteor/` over). A stepwise 1.6→2.x→3.x `meteor update` is not worth the effort.
- Packages:
  - Core: `meteor-base`, `mongo`, `blaze-html-templates`, `reactive-var`, `reactive-dict`, `session`, `tracker`, `jquery`
  - Accounts and email: `accounts-password`, `email`, `check`, `random`, `underscore`
  - Build: `coffeescript` (2.x), `standard-minifier-css`, `standard-minifier-js`, `dynamic-import`, `shell-server`
  - Community: `matb33:collection-hooks@2.x`, which has async hooks for Meteor 3.
  - **Router:** use `iron:router` at whichever version declares Meteor 3 compatibility. Check Atmosphere. If no version does, use `ostrio:flow-router-extra` with `blaze-layout`, and port `client/routing.coffee`, including the yield regions in `layout`.
  - **Drop:** `mquandalle:jade`, `stylus`, `staringatlights:fast-render` (and `server/fastrender.coffee`), `cmather:handlebars-server`, `standard-app-packages`, `meteor-platform`
- `package.json`:
  - Dependencies: `@babel/runtime`, `bcrypt@5`, `jquery@3`, `handlebars`.
  - Remove `babel-runtime` and the old `bcrypt@0.8`.
- `share` global: Meteor's coffeescript package still provides file-level `share`. Confirm this early. If it doesn't, add `lib/_share.js` that sets `globalThis.share ?= {}`.

### A2. Templates and styles
- Convert every `*.jade` file to Spacebars `.html`. There are 62, plus `head` in `layout.html.jade`. Conversions:
  - `+tpl(args)` becomes `{{> tpl args}}`.
  - `+yield(region=...)` becomes the router's equivalent.
  - `if` / `each` / `unless` become their Spacebars block forms.
  - Attribute interpolation `#{}` becomes `{{}}`.

  Do this file by file and check each against the original markup. The Jade dialect here is Meteor-specific, so a pug compiler cannot do it.
- Compile each `*.styl` to `.css` once with the npm `stylus` CLI, commit the CSS and delete the `.styl` files.
- `UI.registerHelper` becomes `Template.registerHelper`. `UI.insert` / `UI.renderWithData` become `Blaze.renderWithData`. `Deps.autorun` becomes `Tracker.autorun`. `Template.x.rendered = ` becomes `Template.x.onRendered(...)` (there are about 51), and `created` / `destroyed` change the same way. `Meteor.Collection` becomes `Mongo.Collection`.
- jQuery 3 compatibility: the vendored jQuery UI 1.10.3, chosen, validate and dragtable may need either `jquery-migrate` or jQuery UI 1.13.x. Prefer upgrading jQuery UI to 1.13 in `client/compatibility/`.
- Charts: replace the jsapi `<script>` with `https://www.gstatic.com/charts/loader.js` plus `google.charts.load('current', {packages:['corechart']})`. Gate chart rendering on `google.charts.setOnLoadCallback`, which affects `client/charts.coffee` and `client/templates/results/chart/chart.js.coffee`. Note in the README that charts need internet access.
- Remove Mixpanel/GA/APM settings from `settings/*.json`.

### A3. Server: fibers to async/await (the core of the work)
- Add `server/lib/exec.coffee` with `run(cmd)`, which wraps `child_process.exec` in a Promise returning `{stdout, stderr, code}`. Delete `server/exec/exec.js`, which is unused fibers code.
- Rewrite `server/execution.coffee`:
  - Replace `executeQuery` and `loadQueryResult` with async functions.
  - Replace the Future and `Meteor.bindEnvironment` chains with `await run(...)` and `fs.promises.writeFile`.
  - Build IP sets and tuples with `Promise.all`.
  - Keep the same command sequence and the same error semantics.
  - Methods `checkConnection`, `loadDataForCSV` and `getRwfToken` become `async`.
- All server-side collection calls use the async forms: `findOneAsync`, `insertAsync`, `updateAsync`, `removeAsync`, `countAsync`, `forEachAsync` and `createIndexAsync` (in place of `_ensureIndex`). Files: `server/*.coffee`, `server/security/*`, `server/fixtures.coffee`, `server/cleanup.coffee`, `server/periodic.execution.coffee`. Client code keeps the synchronous minimongo calls.
- Collection hooks in `common/*.hooks.coffee` and `server/*.hooks.coffee`:
  - Make the after-update hooks that run queries `async`.
  - Shared `common/` hooks stay synchronous on the client. Split them into client and server variants where server code needs DB access.
- allow/deny in `server/security/*.coffee`: `share.Security.hasRole` reads `Meteor.users` synchronously, which Meteor 3 rejects on the server. Use the async allow/deny callbacks (`insertAsync` / `updateAsync` / `removeAsync` keys) and add a server `hasRoleAsync`. The client keeps the synchronous `hasRole`.
- Accounts and email:
  - `Accounts.createUser` becomes `createUserAsync`, and `Accounts.setPassword` becomes `setPasswordAsync`.
  - `Email.send` / `sendImmediate` become `Email.sendAsync`.
  - Email templates are compiled with the npm `handlebars` package from `private/emailTemplates/*.handlebars` (move them there and read them with `Assets.getTextAsync`).
- Delete `server/meteor-security-patch.js`, which is obsolete since 1.0.1.
- `/dump/:token` becomes a `WebApp.handlers.get('/dump/:token', ...)` handler (Express in Meteor 3) that streams with `fs.createReadStream`. Validate that `token` matches `/^[A-Za-z0-9]{17}$/`, which closes a path traversal.
- Shell safety: wrap every interpolated value that comes from config or ids in a `shellQuote()` helper in `lib/app.coffee`, alongside the existing `filterOptions`. The SSH `wrapCommand` currently nests in double quotes; switch it to single-quote escaping. Record any change to the golden strings.

### A4. Build and install
- Rewrite `support/install_flowbat_ubuntu.sh` for 26.04 only:
  1. Run Track C `mongo-docker.sh` and, optionally, `silk-build.sh`.
  2. Install Meteor with `npx meteor` (Meteor 3 installs through npm). This needs a bootstrap Node: use Ubuntu's `nodejs` package.
  3. Run `meteor build --directory /opt/flowbat/build`, then `npm ci --omit=dev` in `programs/server`.
  4. Install the Node major that matches `meteor node --version` (NodeSource repo, or a pinned tarball in `/opt/flowbat/node`).
  5. Write a systemd unit at `/etc/systemd/system/flowbat.service` that runs as the install user with `Environment=PORT=1800`, `ROOT_URL`, `MONGO_URL`, `MONGO_OPLOG_URL`, `METEOR_SETTINGS` (read from `/etc/flowbat/settings.json`), and `PATH` including `/usr/local/bin`. Logs go to the journal.
  6. Add `After=docker.service` and an `ExecStartPre` that waits for Mongo.
- Update `bin/run` and the README.

---

## Plan B: rewrite on TypeScript, Fastify and Vue 3 (branch `modernize/rewrite-fastify-vue`)

Replace Meteor entirely. Keep the MongoDB collections and document shapes, including Meteor-style string `_id`s and the Meteor accounts user document, so that a migrated FlowBAT database works unchanged.

### B1. Layout (npm workspaces, Node 22+, ESM, strict TS)
```
apps/server   Fastify API + static hosting of the built SPA
apps/web      Vite + Vue 3 + Vue Router + Pinia
packages/core Shared TS: query model, SiLK command builder, result parser, field lists, zod schemas
```
Remove the Meteor tree (`.meteor`, `client`, `server`, `lib`, `common`, `packages`, `bin`). It stays in git history and on `master` for reference.

### B2. `packages/core` (port of `lib/*.coffee`)
- `config.ts`: `wrapCommand`, `getSSHOptions`, with SSH commands built using proper single-quote escaping.
- `query.ts`: `inputCommand`, `outputCommand` (rwcut/rwstats/rwcount/rwsort), `inputExclusions`, result parsing into header/rows, `availableChartTypes`, plus the defaults from `common/queries.defaults.coffee` and `queryBlankValues`.
- `filterOptions.ts` and `shellQuote.ts`, used together.
- `schemas.ts`: zod schemas that mirror the `check()` patterns in `server/security/*.coffee` and `lib/regexps.coffee`.
- Vitest: `golden.test.ts` must match Track C's `test/parity/golden.json`.

### B3. `apps/server` (Fastify)
- Plugins: `@fastify/mongodb` (official driver), `@fastify/cookie`, `@fastify/session` with a Mongo session store, `@fastify/csrf-protection`, `@fastify/rate-limit` on login, `@fastify/static` for the SPA, `@fastify/websocket`.
- **Auth compatible with existing Meteor users.** Meteor stores `services.password.bcrypt = bcrypt(sha256hex(password))`, so verify with `bcrypt.compare(sha256hex(pw), hash)`. Create users in the same shape (`emails[0].address`, `profile.name`, `group`, `createdAt`), so either app can read the users collection.
- Services replace allow/deny, hooks and methods. Put the stale-flag and executingAt logic in explicit service functions, ported from the hooks:
  - `QueryService.update(userId, id, $set)` applies the before-hooks (`isOutputStale`, `queryBlankValues`, `executingAt`) and then, if the output is stale, calls `ExecutionService.load(query)`. This matches the after-update hook.
  - `ExecutionService`: async port of `server/execution.coffee` using `child_process.execFile('/bin/sh', ['-c', cmd])` and `fs/promises`. Includes `checkConnection`, the CSV loader and the rwf token copy.
  - `Scheduler`: periodic execution, with the same timeout logic as `server/periodic.execution.coffee`, plus hourly cleanup jobs.
  - `MailService`: nodemailer from `MAIL_URL`, using the existing handlebars templates.
- REST API, all ownership- and role-checked:
  - `/api/auth/*`: login, logout, me, password change and reset
  - `/api/setup/*`: first-run admin and config, only while `!config.isSetupComplete`
  - `/api/queries`, `/api/ipsets`, `/api/tuples`: CRUD
  - `/api/queries/:id/csv`, `/api/queries/:id/rwf-token`, `/dump/:token`
  - `/api/config`: admin only
  - `/api/users`: admin only
- Live updates: a WebSocket at `/api/live` pushes `{collection, id, doc}` to the owning user whenever the services write to queries, ipsets or tuples. An in-process EventEmitter is enough for a single process. This replaces DDP pub/sub, so the UI's "running… / results" view updates without polling.
- Config comes from env and `/etc/flowbat/flowbat.env`: `PORT`, `MONGO_URL`, `SESSION_SECRET`, `MAIL_URL`, `BASE_URL`.

### B4. `apps/web` (Vue 3)
- Port every route in `client/routing.coffee` to Vue Router, with guards that reproduce the `onBeforeAction` setup and login redirects.
- Port the templates to SFCs one-to-one: layout/navbar/footer, dashboard, query (builder and cmd), results (table, chart, rwstatsCmd, rwcountCmd, fieldsets, pagination, sort, column reorder), exclusions, ipset and tuple list/create/edit, users, profile, config, setup, help, login, welcome and the modals. Port `client/pivoting.coffee` and `client/autocomplete.coffee` behavior.
- Pinia stores are fed by the REST API plus the `/api/live` socket.
- UI libraries, all bundled with no CDN so it works on air-gapped sensor networks:
  - Bootstrap 5 with self-hosted fonts.
  - Tom Select instead of chosen.
  - SortableJS instead of jquery-ui/dragtable.
  - Chart.js via `vue-chartjs`, replacing Google Charts and covering the same chart types as `availableChartTypes`.
  - No jQuery.
- Reuse the i18n strings from `client/i18n/en.coffee` through `vue-i18n`.

### B5. Build and install
- Build with `npm ci && npm run build`, which produces `apps/server/dist` and `apps/web/dist`, the latter served by the server.
- Use Ubuntu 26.04's own `nodejs` package. There is no version lock to Meteor's Node, so NodeSource is only needed if the distro's Node is older than 22.
- Rewrite `support/install_flowbat_ubuntu.sh`:
  1. Run Track C's scripts.
  2. Install to `/opt/flowbat`.
  3. Generate `SESSION_SECRET`.
  4. Write a systemd unit with `After=docker.service`.
  5. Bind to 127.0.0.1 when HTTPS is set up.
- Rewrite the README.

---

## Verification (both plans, same checklist so they can be compared)

1. **Unit and parity tests:**
   - Track C golden command strings match. A: run a Node harness against the Meteor-loaded `lib`. B: run `vitest`.
   - B only: `tsc --noEmit` is clean.
2. **Fresh Ubuntu 26.04 VM or LXD container:**
   - Run `support/silk-build.sh --sensor` and `support/mongo-docker.sh`.
   - Generate flow data by replaying a sample pcap: `yaf --in sample.pcap --out - | rwflowpack ...`, or `rwp2yaf2silk` then `rwflowappend`. Check `rwfilter --type=all --start-date=... --pass=stdout | rwcut | head` from the shell.
   - Run `support/install_flowbat_ubuntu.sh`.
   - `systemctl status flowbat` is active, and `curl -I http://127.0.0.1:1800` returns 200.
3. **Browser smoke test** (a Playwright script under `test/e2e/`, shared between the plans as far as selectors allow):
   1. First-run setup (admin and config, local mode).
   2. Login and the connection check.
   3. A builder query with rwcut results, pagination, sort, column reorder and a pivot click.
   4. rwstats and rwcount output, with the chart rendering.
   5. A cmd-mode query.
   6. An IP set and a tuple file used in a query.
   7. Exclusions.
   8. CSV export and rwf download.
   9. Periodic execution, with an interval of 1 minute, refreshing results.
   10. Adding an analyst user, who sees no admin pages and none of the admin's queries.
   11. Password change.
   12. SSH mode against a second container running SiLK.
4. **Migration check:** take a `mongodump` from an old FlowBAT install (or seed one with the old fixtures). After `mongo-docker.sh --migrate-from`, existing users can log in and their saved queries open and run.
5. **HTTPS:** run `flowbat_https.sh`. The app works through nginx, and live updates (websocket) work through the proxy.

## Comparison criteria to record at the end of each branch
- Diff size and the number of files touched.
- Remaining deprecation warnings.
- Install time on a fresh VM.
- Smoke-test pass rate.
- Cold start time and memory use.
- Whether it works with no internet access.
- The number and age of third-party dependencies, and how hard future upgrades will be.

---

## Addendum (2026-12-17): required security fixes for both plans

The Track C parity work (`test/parity/README.md`, "Known quoting issues") found that **any authenticated analyst can run arbitrary shell commands** in the original code. Both Plan A and Plan B must close every item below, and record each resulting change to the generated commands in a `--allow` deviations file for `test/parity/verify.mjs`, with a reason:

1. rwstats builder options skip `filterOptions` (cases `stats-builder-unfiltered*`).
2. Newlines pass through `filterOptions` (`quote-newline-*`).
3. A banned option can be given as a prefix, e.g. `--pass=` for `--pass-destination` (`cmd-banned-prefix-bypass`, `fo-banned-prefix`). Match options the way SiLK does, by unambiguous prefix.
4. Config values (host, user, port, identityFile, siteConfigFile, dataRootdir, dataTempdir) are interpolated unquoted and unfiltered (`quote-unsafe-config-*`, `exec-unsafe-config`). Validate them on save and single-quote them when used.
5. `wrapCommand` nests the remote command in unescaped double quotes, so `$(…)` expands locally. Use single-quote escaping.
6. Query and set ids are unquoted (`quote-unsafe-id`), and the rwcount `head` value is built from a profile value by string concatenation (`quote-unsafe-profile`). Validate the format and coerce to an integer.

Add regression cases for each item: after the fix, the injected payload must not reach a shell unquoted.
