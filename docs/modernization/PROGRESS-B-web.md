# Plan B web (apps/web) progress — branch `modernize/b-web`, worktree `~/src/FlowBAT-B-web`

Status: **WIP, not yet typechecked/built.** Last checkpoint: infrastructure, stores, router, editors and builder done; views, table/chart, mock backend, tests not yet written.

## Decisions
- Libraries (exact, in apps/web/package.json): bootstrap 5.3.9 (CSS only, no Bootstrap JS; dropdowns/modals/popovers are Vue: `lib/dropdown.ts`, `components/layout/ModalDialog.vue`, `HelpPopover.vue`), tom-select 2.7.0, sortablejs 1.15.7, chart.js 4.6.3 + vue-chartjs 5.3.7 (category x axis, no date adapter), vue-i18n 11.5.2, @fontsource/lato 5.3.1, @fortawesome/fontawesome-free 6.7.2 (v6 icon names). Dev: @vue/test-utils 2.6.0, happy-dom 21.0.4, @playwright/test 1.66.0, fastify 5.12.10 + @fastify/websocket 11.3.8 (mock server), tsx.
- No MSW: plan is ONE in-memory mock backend (`mock/backend.ts`, framework-agnostic `handle(method,path,body,cookie)` built on core: applyQueryDefaults, planQueryUpdate, executeQuerySet, executionResultSet, planSetUpdate, inputCommand/outputCommand for preview, toUserDto, zod schemas) used by (a) Vitest via a fetch stub passed to `configureApi({fetch})`, (b) `mock/server.ts` Fastify + websocket on port 3199 for Playwright/dev (`FLOWBAT_API_URL=http://127.0.0.1:3199 npm run dev`). Fake SiLK output generated for rwcut/rwstats/rwcount.
- Guards: `gateFor()` in `src/router.ts`; App.vue renders the gate view in place of RouterView (original kept URL). `/reset-password/:token` is public.
- i18n: `src/i18n/en.ts` (i18next `$t()` -> `@:`), `fieldLabel()`/`fieldDefinition()` in `src/i18n/index.ts`.
- CSRF: client refetches token after login/logout and retries once on 403 (assumption for server: session regeneration may rotate the CSRF secret).
- Optimistic PATCH (`lib/modifier.ts`); live messages held back while a PATCH is in flight, then the doc is re-GET (`stores/collection.ts`).
- CSV/rwf errors shown in the query error panel from a local ref (`lib/useQueryActions.ts` `actionError`), not written to query.error.
- Name maps generated into `src/lib/names.ts` from table.js.coffee + countryCodesMap.js.

## Files done
src/main.ts, App.vue, router.ts, api/client.ts, api/live.ts, stores/{collection,queries,sets,users,config,session}.ts, i18n/*, lib/{format,names,autocomplete,modifier,sorting,chart,dropdown,useQueryActions}.ts, styles/theme.css, components/layout/{AppNavbar,AppFooter,LoadingView,HelpPopover,ModalDialog}.vue, components/editors/{AutocompleteInput,EditorInput,EditorTextarea,EditorCheckbox,EditorRadio,EditorDate,EditorSelect}.vue, components/results/{ExecutingIntervalModal,ResultsControls,BuilderField,OutputField,PresentationFieldset,FinalQuery,FieldCheckboxes,BuilderFieldsets}.vue, views/NotFoundView.vue. `src/views/help-body.html.txt` = help page HTML converted from jade (wrap into HelpView.vue).

## Next steps (in order)
1. components/results: CmdFieldsets.vue (cmd input w/ RWFILTER_SOURCE, exclusionsCmd, OutputField, rwstatsCmd/rwcountCmd inputs with RWSTATS_SOURCE/RWCOUNT_SOURCE, PresentationFieldset, FinalQuery), ResultsTable.vue (parseTableResult, formatCell, sort click via lib/sorting nextSorting for rwcut/rwcount, Sortable on rwcut header -> reorderFields, pivot dropdown per cell per table.html.jade incl. robtex/isc links and before/after time), ResultsChart.vue (parseChartResult, nonNumberColumn, buildChartModel, Bar indexAxis y for BarChart, Bar for ColumnChart, Pie, Line; log scale; legend click -> toggleSeriesModifier), QueryResults.vue (port results.html.jade: name editor + delete, controls, UTC clock toggle, error panel, pager w/ numRecs select -> session.updateProfile + PATCH isOutputStale, chartHeight, CSV via buildCsv, rwf via rwfToken, display fields, dashboard mode).
2. Views referenced in router.ts: Dashboard, QueryCreate, QueryList (preview per query), Query, Remove(kind), SetCreate/SetList/SetView(kind ipset|tuple), Config (+ forms/ConfigForm.vue shared with SetupConfigView), Help, Users, NewUser (+ forms/NewUserForm.vue shared with SetupAdminView), User, Profile (+ forms/PasswordChangeField.vue), ResetPassword, Welcome (with forgot-password dialog), SetupAdmin, SetupConfig.
3. vite.config.ts: proxy target `process.env.FLOWBAT_API_URL ?? http://127.0.0.1:3100`; vitest env happy-dom, exclude test/e2e. Delete test/core-link.test.ts or keep.
4. mock/backend.ts, mock/server.ts; scripts `mock`, `e2e` in package.json; playwright.config.ts (webServer: mock + vite).
5. Vitest: stores, gateFor, sorting, autocomplete, chart, format, live backoff, client CSRF retry, components (EditorInput, QueryResults table/pager, BuilderFieldsets).
6. Playwright specs test/e2e covering PLAN.md 3.1–3.12 with data-testid; tag real-backend-only ones (3.12 SSH, rwf download content).
7. `npm run typecheck && npm run lint && npm test && npm run build`; record bundle size; update docs/modernization/PROGRESS-B.md B4 row.
