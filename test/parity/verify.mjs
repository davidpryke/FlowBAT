#!/usr/bin/env node
// Verify an alternative implementation against golden.json.
//   node verify.mjs <adapter-module> [--golden golden.json] [--allow deviations.json]
//                   [--only <id-prefix>] [--json report.json] [--quiet]
// Exit code: 0 = all compared fields match (or are allowed deviations), 1 = mismatches, 2 = usage error.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { PARITY_DIR } from "./lib/original.mjs";
import { canonEqual, stableStringify } from "./lib/canon.mjs";
import { runAll } from "./lib/runner.mjs";

const argv = process.argv.slice(2);
const opt = (name) => {
  const i = argv.indexOf(name);
  if (i < 0) return undefined;
  const v = argv[i + 1];
  argv.splice(i, 2);
  return v;
};
const goldenPath = path.resolve(opt("--golden") || path.join(PARITY_DIR, "golden.json"));
const allowPath = opt("--allow");
const only = opt("--only");
const jsonOut = opt("--json");
const quiet = argv.includes("--quiet") && argv.splice(argv.indexOf("--quiet"), 1);
const adapterPath = argv[0];
if (!adapterPath) {
  console.error("usage: node verify.mjs <adapter-module> [--golden f] [--allow deviations.json] [--only prefix] [--json out] [--quiet]");
  process.exit(2);
}

const golden = JSON.parse(fs.readFileSync(goldenPath, "utf8"));
const allow = allowPath ? JSON.parse(fs.readFileSync(path.resolve(allowPath), "utf8")) : {};

// Freeze the clock and environment exactly as the golden run saw them, BEFORE
// loading the adapter, so `new Date()`, `Date.now()` and moment/dayjs agree.
const env = { frozenTime: golden.meta.frozenTime, frozenTimeMs: golden.meta.frozenTimeMs, pwd: golden.meta.processEnvPWD };
if (!process.env.PARITY_NO_FREEZE) {
  const RealDate = Date;
  const FIXED = env.frozenTimeMs;
  class FrozenDate extends RealDate {
    constructor(...a) {
      if (a.length === 0) super(FIXED);
      else super(...a);
    }
    static now() {
      return FIXED;
    }
  }
  Object.defineProperty(FrozenDate, "name", { value: "Date" });
  globalThis.Date = FrozenDate;
}
process.env.PWD = env.pwd;
globalThis.__FLOWBAT_PARITY__ = env;

const mod = await import(pathToFileURL(path.resolve(adapterPath)).href);
const adapter = mod.default && typeof mod.default === "object" ? { ...mod, ...mod.default } : mod;
if (typeof adapter.setup === "function") await adapter.setup(env);

const inputs = {};
for (const section of ["commandCases", "filterOptionsCases", "defaultsCases", "parseCases", "executionCases"]) {
  inputs[section] = (golden[section] || []).filter((c) => !only || c.id.startsWith(only));
}
const results = await runAll(adapter, inputs);
if (typeof adapter.teardown === "function") await adapter.teardown();

const report = { adapter: adapter.name || adapterPath, pass: 0, fail: 0, allowed: 0, skipped: 0, failures: [], allowedDeviations: [] };
for (const section of Object.keys(inputs)) {
  inputs[section].forEach((c, i) => {
    const actual = results[section][i].actual;
    for (const field of Object.keys(c.expected)) {
      const exp = c.expected[field];
      const act = actual[field];
      if (act && act.$skipped) {
        report.skipped++;
        continue;
      }
      if (canonEqual(exp, act)) {
        report.pass++;
        continue;
      }
      const reason = allow[c.id] && (allow[c.id][field] || allow[c.id]["*"]);
      const entry = { section, id: c.id, field, expected: exp, actual: act };
      if (reason) {
        report.allowed++;
        report.allowedDeviations.push({ ...entry, reason });
      } else {
        report.fail++;
        report.failures.push(entry);
      }
    }
  });
}

const show = (v) => (typeof v === "string" ? JSON.stringify(v) : stableStringify(v));
if (!quiet) {
  for (const f of report.failures) {
    console.log(`FAIL ${f.section}/${f.id} :: ${f.field}`);
    console.log(`  expected: ${show(f.expected)}`);
    console.log(`  actual:   ${show(f.actual)}`);
  }
  for (const d of report.allowedDeviations) console.log(`ALLOWED ${d.section}/${d.id} :: ${d.field} (${d.reason})`);
}
console.log(
  `${report.adapter}: ${report.pass} passed, ${report.fail} failed, ${report.allowed} allowed deviations, ${report.skipped} skipped (adapter method not implemented)`,
);
if (jsonOut) fs.writeFileSync(path.resolve(jsonOut), JSON.stringify(report, null, 2) + "\n");
process.exit(report.fail ? 1 : 0);
