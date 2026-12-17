# FlowBAT SiLK parity fixtures

These are golden fixtures produced by the **original** FlowBAT v1.5.3 CoffeeScript. Plan A (Meteor 3) and Plan B (the TypeScript port) must reproduce them exactly, apart from deviations they list on purpose. The fixtures cover:

- every SiLK command string FlowBAT builds:
  - `rwfilter`, `rwp2yaf2silk`, `rwcut`, `rwsort`, `rwstats` and `rwcount`
  - the `sort | head | tail` paging pipeline
  - `ssh`, `scp`, `rwsetbuild`, `rm`, `cat` and `cp`
- result parsing (`share.Query` `header`/`rows`), `availableChartTypes`, `share.filterOptions` and the query insert defaults.

The original files under `lib/`, `common/` and `server/` are only read here, never modified.

## Commands

```sh
cd test/parity
npm ci                                    # coffeescript 2.7.0 + underscore 1.13.7 (Node >= 20)
node generate.mjs                         # (re)writes golden.json from cases.json + original code
node verify.mjs ./adapters/original.mjs   # self-check: must report 0 failed
node verify.mjs <your-adapter.mjs> [--allow deviations.json] [--only <id-prefix>] [--json report.json] [--quiet]
npm run check-determinism                 # two generate runs must be byte-identical
```

`verify.mjs` exits with 0 when every compared field matches or is an allowed deviation. It exits with 1 when there is a mismatch and with 2 on a usage error.

## Files

| File | Purpose |
|---|---|
| `cases.json` | The corpus. It holds named `configs` and `profiles`, plus `commandCases` (query **overrides**), `filterOptionsCases`, `defaultsCases`, `parseCases` and `executionCases`. |
| `golden.json` | Generated output. Each section is an array of `{id, description, input, expected}`. Every `input` is fully specified: query documents have already been filled in by the original defaults hook. |
| `lib/original.mjs` | Compiles and evaluates the original sources in a `vm` sandbox with stubs. |
| `adapters/original.mjs` | The reference adapter, built on that sandbox. |
| `lib/runner.mjs` | Shared case expansion and the run loop. |
| `lib/canon.mjs` | Canonical JSON encoding and comparison. |
| `generate.mjs` / `verify.mjs` | The entry points. |

## How the original code is loaded

- **Files.** These are compiled with npm `coffeescript` (`bare: true`) and run in one `vm` context, in Meteor's load order:
  - `lib/compatibility/moment.js` (the vendored moment 2.7.0)
  - `lib/compatibility/underscore.string.js`
  - `lib/app.coffee`, `lib/regexps.coffee`, `lib/transformations.coffee`
  - `common/*.defaults.coffee` and `common/*.hooks.coffee`

  Execution fixtures also load `server/execution.coffee`.
- **Underscore.** Meteor 1.6 shipped its own fork of underscore 1.x. The harness uses npm `underscore@1.13.7` instead. The functions the code uses behave the same in both: `extend`, `defaults`, `clone`, `intersection`, `difference`, `compact`, `bind` and `each`.
- **Stubs:**
  - `share`
  - `Meteor`:
    - `settings.public.isDebug = false`
    - `isServer: true`
    - `methods`
    - `bindEnvironment` is the identity function
    - `users`
  - `Match`/`check`, which always pass.
  - `Random.id()`, which is deterministic: `RandomId000000001`, and so on.
  - `process.env.PWD = "/opt/flowbat"`
  - In-memory collections that support collection hooks: `share.Queries`, `share.Configs`, `share.IPSets` and `share.Tuples`.
  - `Npm.require` for:
    - `fs.writeFile`, which is recorded
    - `child_process.exec`, which is recorded and answered from the case's scripted `responses`
    - a synchronous `fibers/future`
- **Frozen clock.** `Date` inside the sandbox is frozen at **`2024-03-01T00:30:15.250Z`** (`golden.meta.frozenTime`). This applies to `new Date()`, `Date.now()` and therefore `moment.utc()`. The time was chosen so that the Day/Week/Month offsets cross month and leap-day boundaries. `verify.mjs` freezes the global `Date` in the same way before it imports your adapter. Set `PARITY_NO_FREEZE=1` to opt out.
- **Query ids.** Each query `_id` is a deterministic 17-character Meteor-alphabet id derived from the case id.

## Adapter interface (Plans A and B implement this)

The adapter is an ES module that exports functions, either as named exports or as a default-exported object. Each function receives **one object argument**, which is a decoded golden `input`, so `{$date}` values arrive as real `Date` objects. A function may return a value or a Promise. Throwing is allowed: the error is compared as `{$error}`, and the message itself is ignored.

```ts
type Doc = Record<string, any>;
interface ParityAdapter {
  name?: string;
  setup?(env: { frozenTime: string; frozenTimeMs: number; pwd: string }): void | Promise<void>;
  teardown?(): void | Promise<void>;

  // required
  inputCommand(a: { query: Doc; config: Doc; profile: Doc; isPresentation: boolean }): string;
  outputCommand(a: { query: Doc; config: Doc; profile: Doc; isPresentation: boolean }): string | undefined;
  parseResult(a: { query: Doc /* _id, output, presentation, result?, rwcountFields */ }): { header: HeaderSpec[]; rows: any[][] };
  availableChartTypes(a: { output: string }): string[] | undefined;

  // optional (skipped and reported as "skipped" if missing)
  inputOptions?(a: { query: Doc; config: Doc }): string;
  inputExclusions?(a: { query: Doc }): string[];
  filterOptions?(a: { options: string; additionalPermittedCharacters?: string }): string;
  applyQueryDefaults?(a: { doc: Doc; userId: string }): Doc;      // Queries before.insert hook
  runExecution?(scenario: ExecutionScenario): {
    exec: string[];                                // every shell command, in order
    writes: { file: string; data: string }[];      // local files written (IP set / tuple .txt)
    dbUpdates: { op: "insert" | "update"; collection: string; _id: string; modifier?: Doc }[];
    outcome: { returned?: any } | { thrown: string };
  };
}
interface HeaderSpec { _id: string; name: string; isDistinct: boolean; isPercentage: boolean; chartType: string }
interface ExecutionScenario {
  entry: "afterUpdate" | "loadDataForCSV" | "getRwfToken" | "checkConnection";
  config: Doc; profile: Doc; userId: string; query?: Doc; ipsets: Doc[]; tuples: Doc[];
  responses: { match: string; stdout?: string; stderr?: string; err?: { code: number }; times?: number }[];
}
```

### Notes

- **`config`** is the raw config document. In the original code it is wrapped in `share.Config`, which supplies `wrapCommand`, `getSSHOptions` and `getIdentityFile`.
- **`profile`** is `user.profile`, for example `{numRecs: 10}`.
- **Parsed rows:**
  - In table presentation each row is a list of `{_id, value, queryId}`.
  - In chart presentation each row is a list of raw values: numbers from `parseFloat`, `Date` for `datetime` columns, and strings for everything else.
- **`runExecution`** emulates `server/execution.coffee`:
  - The `"afterUpdate"` entry is the `Queries.after.update` hook that runs a query whose `isOutputStale` is true.
  - The other entries are the Meteor methods of the same name.
  - For every `exec`, use the first entry in `responses` whose `match` is a substring of the command and whose `times` is not used up. If no entry matches, use stdout `""` and stderr `""`.

### Comparison

- Fields are compared as canonical JSON with sorted keys, so key order does not matter.
- `Date` values become `{"$date": ISO}`. `NaN` and infinities become `{"$number": ...}`. `undefined` becomes `{"$undefined": true}`.
- `commandCases` compares these fields:
  - `inputOptions`
  - `inputExclusions`
  - `inputCommand` and `inputCommandPresentation`
  - `outputCommand` and `outputCommandPresentation`

  The `*Presentation` variants use `isPresentation = true`, which means no ssh wrapping.

### Deliberate deviations

List deliberate deviations in a JSON file passed with `--allow`. The file maps a case id to its fields:

```json
{ "quote-unsafe-config-ssh": { "inputCommand": "config values are shell-quoted", "outputCommand": "same" },
  "stats-builder-unfiltered": { "*": "rwstats builder options now pass through filterOptions" } }
```

These deviations are reported as `ALLOWED`. Each plan should keep its own deviations file and link the "Known quoting issues" entry for each one.

## Corpus coverage

There are 173 cases:

| Section | Cases |
|---|---|
| `commandCases` | 113 |
| `filterOptionsCases` | 13 |
| `defaultsCases` | 3 |
| `parseCases` | 27 |
| `executionCases` | 17 |

Each command case yields 6 compared fields.

The cases were chosen by walking every `if`/`switch` in these functions:

- `inputCommand`, `inputOptions` and `inputExclusions`
- `outputCommand` and `outputRwcutCommand`, `outputRwstatsCommand`, `outputRwcountCommand`
- `Config.wrapCommand`/`getSSHOptions`/`getIdentityFile` and `filterOptions`
- the `Query` constructor
- `executeQuery`/`loadQueryResult` and the three methods

Case-id prefixes:

| Prefix | Covers |
|---|---|
| `cmd-*`, `bld-*` | cmd vs builder; every builder field enabled, disabled, and enabled-but-empty |
| `bld-types-*` | the types branches |
| `date-*` | interval, rolling offset Hour/Day/Week/Month/custom/non-numeric/empty, and unknown `startDateType` |
| `set-*`, `tuple-*` | IP sets and tuple files, with and without `dataTempdir` |
| `excl-*` | exclusions: `OR`/`or`/`\|\|` splitting, empty parts, builder enabled/disabled |
| `file-*` | `.rwf`/`.rw` input and the pcap → `rwp2yaf2silk` path |
| `cfg-*`, `ssh-*` | `siteConfigFile`/`dataRootdir`/`dataTempdir` set, unset or empty; SSH vs local; default identity path |
| `cut-*` | rwsort field and reverse; rwcut fields and order; `numRecs`/`startRecNum` |
| `stats-*` | rwstats fields/values order, distinct values, primary value, `--no-percents`, top/bottom, count/threshold/percentage/unknown mode, bin-time, cmd mode |
| `count-*` | rwcount bin size, load scheme, skip-zeroes, cmd mode, table sort/head/tail, chart |
| `out-unknown` | unknown output (returns `undefined`) |
| `quote-*` | the quoting issues below |
| `parse-*` | rwcut/rwstats/rwcount table and chart, padded titles, distinct (`-Distinct`) and `%` columns, bin-time, empty and malformed output, hidden rwcount fields |
| `exec-*` | local and SSH IP-set/tuple rebuild, the "Error opening file" retry, rwsetbuild/rwfilter errors, ignored `Rejected` stderr, CSV export, rwf download token, `checkConnection` |

### Not covered, and why

- **Real SiLK output.** `rwcut` was not installed on the generating host, so every `parseCases` `result` is handwritten to match SiLK 3.x `--delimited` output: `|`-separated, no final delimiter, titles such as `pro`/`dur`/`sen`, and two banner lines for rwstats. To add real captures, put the stdout into a new `parseCases` entry with `"source": "silk"` and regenerate.
- **The `"date"` arm of the chart-type switch.** It is unreachable, because `share.chartFieldTypes` only produces `"datetime"`.
- **Failure paths in `execution.coffee`:**
  - the `fs.writeFile` error branch
  - the `throw "<cmd>: code is …"` branches, which run when the exit code is non-zero and stderr is empty

  In Meteor these throw inside an async callback, outside any request, so there is no meaningful return value to fix as a fixture.
- **Other server code.** `periodic.execution.coffee`, `cleanup.coffee`, `routing.coffee` (`/dump/:token`) and the chartType after-update hook in `common/queries.hooks.coffee` build no SiLK commands. Test them in each plan's own suite.

## Known quoting issues

Neither plan should fix these silently. Each plan should either reproduce them or list them as deliberate deviations.

1. **Config values go into commands unquoted and unfiltered.**
   - In `inputCommand`, `siteConfigFile` and `dataRootdir` are appended *after* `filterOptions`.
   - `> {dataTempdir}/{_id}.rwf` is never filtered in any command.
   - In rwstats builder mode, `siteConfigFile` is never filtered.
   - (In the rwcut/rwsort/rwcount option strings, the same values are filtered, so their characters are silently stripped, for example `silk.conf\`id\`` becomes `silk.confid`.)

   Cases: `quote-unsafe-config-ssh`, `quote-unsafe-config-local`, `quote-unsafe-config-rwstats`, `quote-unsafe-config-rwcount`, `exec-unsafe-config`. Only an admin can set these values.
2. **`Config.wrapCommand` and the scp commands.**
   - `identityFile`, `port`, `user` and `host` are interpolated raw.
   - The remote command is wrapped in `"…"` without escaping `"`, `$`, `` ` `` or `\`. The *local* shell therefore expands `$(…)` before ssh runs, and an embedded `"` breaks out of the quotes.
   - The default identity is `process.env.PWD + "/settings/identity"`, also unquoted.

   Cases: `quote-unsafe-config-ssh`, `stats-builder-unfiltered-ssh`, `exec-unsafe-config`, `ssh-default-identity`, `exec-rwf-token-ssh`.
3. **rwstats builder options are never passed through `filterOptions`. Any analyst can inject commands.** The affected fields are:
   - `rwstatsFields`/`rwstatsFieldsOrder`
   - `rwstatsValues`/`rwstatsValuesOrder` and `rwstatsPrimaryValue`
   - `rwstatsDirection`
   - `rwstatsCountModeValue`, `rwstatsThresholdModeValue` and `rwstatsPercentageModeValue`
   - `rwstatsBinTime`

   These are only `check`ed as `String`. Cases: `stats-builder-unfiltered`, `stats-builder-unfiltered-ssh`.
4. **`filterOptions` lets newlines through.** Its character whitelist includes `\s`, so `\n` survives and acts as a shell command separator, both locally and inside the ssh-quoted string. This applies to every query field, so any analyst can inject commands. Cases: `quote-newline-cmd`, `quote-newline-ssh-exclusion`, `quote-newline-builder-field`, `fo-newlines-tabs`.
5. **The `filterOptions` option blacklist can be bypassed.**
   - SiLK accepts unique option prefixes and aliases such as `--python-ex=`, `--pass=`, `--fail=` and `--all=`. With these, a user can write arbitrary files or run Python.
   - A space-separated value (`--python-file /x.py`) leaves the value behind.

   Cases: `cmd-banned-prefix-bypass`, `fo-banned-prefix`, `fo-banned-space-value`.
6. **Ids are interpolated unquoted.** These are the query `_id` and the IP set or tuple ids: in `--dipset=` and `--tuple-file=` (both filtered), in the output path (unfiltered), and in `execution.coffee`'s `rm`/`rwsetbuild`/`cat`/`scp`/`cp`. In practice the ids are `Random.id()` values, and `Match.App.Id` validates them on insert. Case: `quote-unsafe-id`. That case also shows a false `.rw` match on `"a b.rws"`, which suppresses `--data-rootdir`.
7. **The rwcount `head --lines` value is built by string concatenation when `startRecNum` is a string** (`"5" + 10 - 1` gives `509`). Case: `quote-unsafe-profile`.

## Other original behaviour worth knowing (reproduce it or deviate deliberately)

- **cmd interface and `--type`.** Only `interface === "cmd"` gets ` --type=all ` appended, which leaves a double space. Any other non-builder value is treated as cmd, but does not get `--type`. Case: `cmd-interface-unknown`.
- **`||` exclusions.** `|` is stripped by `filterOptions` *before* the `||` split, so `||` never splits anything. Case: `excl-cmd-pipes`.
- **pcap regexp.** The pcap pattern also matches `x.pcapng`, which leaves a stray `ng`. Case: `file-pcapng-not-matched`.
- **Stale tuple files.** A stale tuple file alone does not trigger a rebuild when `isInputStale` is false: `executeQuery` returns early after the IP-set step. Case: `exec-ssh-default-identity`.
- **`checkConnection` runs no command,** because quick queries default to `isInputStale: false`. Case: `exec-check-connection`.
- **`getRwfToken` without `dataTempdir`** copies from `undefined/<id>.rwf`. Case: `exec-rwf-token-local-min`.
- **Result parsing:**
  - A row longer than the header throws. Cases: `parse-cut-long-row`, and `parse-stats-empty`, which has the banner lines only.
  - A trailing newline adds a 1-cell row (`[NaN]` in chart mode).
  - moment 2.7 parses `not-a-date` as year 0000. Case: `parse-cut-bad-date-chart`. A different date library will likely need an allowed deviation here.
