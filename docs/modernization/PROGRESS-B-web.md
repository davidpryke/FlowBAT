# Plan B web (apps/web) progress: branch `modernize/b-web`, worktree `~/src/FlowBAT-B-web`

Status: **complete.** Every route and template of `client/` is ported; typecheck, lint, Vitest and build are clean; the Playwright smoke test (PLAN.md Verification 3.1-3.12) passes against the real Fastify server.

## Results
- Unit/component tests (Vitest, happy-dom): 18 pass (`apps/web/test/units.test.ts`, `components.test.ts`): sorting, autocomplete, format, modifiers, chart model, collection live hold-back, `gateFor`, live backoff/reconnect/4401, API client CSRF + errors, EditorInput/EditorCheckbox, ResultsTable.
- e2e (`npm run build && npm run e2e -w @flowbat/web`, real server on 3100 serving `apps/web/dist`, database `flowbat_b_e2e` dropped before each run, `test/e2e/smoke.spec.ts`): 3.1-3.11 pass in about 1.2 min (3.9 waits for the 1-minute scheduler). 3.12 (SSH) is skipped unless `FLOWBAT_SSH_HOST` is set; `test/e2e/run-ssh.sh` brings up `flowbat-b-silk-ssh` (apps/server/test/ssh/setup.sh), runs the whole suite with the SSH variables and removes the container afterwards.
- Bundle size (`vite build`): dist 1.9 MB total incl. fonts; entry `index.js` 219 kB (78 kB gzip), `QueryResults` chunk (Chart.js, tom-select, SortableJS, builder) 453 kB (150 kB gzip), `index.css` 321 kB (62 kB gzip); other views are 0.4-22 kB lazy chunks. About 235 kB gzip of JS in total on the query page; no CDN requests.

## Decisions
- Libraries (exact, in apps/web/package.json): bootstrap 5.3.9 (CSS only, no Bootstrap JS; dropdowns/modals/popovers are Vue: `lib/dropdown.ts`, `components/layout/ModalDialog.vue`, `HelpPopover.vue`), tom-select 2.7.0, sortablejs 1.15.7, chart.js 4.6.3 + vue-chartjs 5.3.7 (category x axis, no date adapter), vue-i18n 11.5.2, @fontsource/lato 5.3.1, @fortawesome/fontawesome-free 6.7.2 (v6 icon names). Dev: @vue/test-utils 2.6.0, happy-dom 21.0.4, @playwright/test 1.66.0, fastify 5.12.10 + @fastify/websocket 11.3.8 (mock server), tsx.
- No MSW and no mock backend: Vitest stubs `fetch` through `configureApi({fetch})`; e2e runs against the real server.
- Guards: `gateFor()` in `src/router.ts`; App.vue renders the gate view in place of RouterView (original kept URL). `/reset-password/:token` is public.
- i18n: `src/i18n/en.ts` (i18next `$t()` -> `@:`), `fieldLabel()`/`fieldDefinition()` in `src/i18n/index.ts`.
- CSRF: token fetched once from `GET /api/auth/csrf` and sent as `x-csrf-token` on every non-GET request. The server keeps the secret in its own cookie, so the token survives login/logout and there is no retry logic.
- Optimistic PATCH (`lib/modifier.ts`); live messages held back while a PATCH is in flight, then the doc is re-GET (`stores/collection.ts`).
- CSV/rwf errors shown in the query error panel from a local ref (`lib/useQueryActions.ts` `actionError`), not written to query.error.
- Name maps generated into `src/lib/names.ts` from table.js.coffee + countryCodesMap.js.

## Files
`src/` (all ported): main.ts, App.vue, router.ts, api/{client,live}.ts, stores/*, i18n/*, lib/*, styles/theme.css, components/{layout,editors,results,forms}/*, views/* (Dashboard, QueryCreate/List/Query, Remove, SetCreate/List/View (ipset+tuple), Config, SetupConfig, SetupAdmin, Users, NewUser, User, Profile, Welcome (+ forgot-password dialog), ResetPassword, Help, NotFound). `test/` Vitest; `/test/e2e/` Playwright (`playwright.config.ts` starts the built server, `drop-db.mjs`, `smoke.spec.ts`, `run-ssh.sh`).

## Notes
- The mock backend was not built: the real server exists, so Vitest stubs `fetch` via `configureApi` and e2e uses the real server.
- Set (ipset/tuple) pages save explicitly (Save/Create), like the original, where `saveProperty` was a no-op for sets.
- Config form: the server validates the merged document, so `isSSH: true` is rejected until host, port and user are set (the original allowed ticking first). The form shows the SSH fields when ticked and sends `{isSSH: true, host, port, user}` in one PATCH once all three are filled (`ConfigForm.vue`). Enter in a config field saves the field only; the explicit button saves everything and runs the check.
- e2e sets builder sensor/set/tuple and 3.9 presentation via the API (select editors use tom-select); time range, cmd, rwstats/rwcount commands, sort, paging, drag reorder, pivot, interval dialog, set/tuple forms, users and password dialogs use the UI.
- The SiLK temp directory must exist before "Check connection" (server does not create it); `drop-db.mjs` creates it.
- Chart is Chart.js (canvas) with no CDN; the e2e checks that pixels are painted.

## Server issues
- None blocking. Behaviour to be aware of: `PATCH /api/config {"isSSH":true}` returns 400 `host is required in SSH mode` when host/port/user are not yet stored (intended by `services/config.ts`; the client works around it as above). Query `types` only accepts the individual types ("in", "out", ...), never "all" (all selected = default).


## Verification
`npm run typecheck && npm run lint && npm test && npm run build` pass at the root (test includes parity, which needs `npm ci` in `test/parity` for `coffeescript`). Playwright: 13 passed with `test/e2e/run-ssh.sh` (3.1-3.12 + no client errors).
