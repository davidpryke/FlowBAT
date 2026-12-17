#!/usr/bin/env node
// Generate test/parity/golden.json from cases.json using the ORIGINAL FlowBAT code.
//   node generate.mjs [--out <file>]
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { PARITY_DIR, FROZEN_TIME_ISO, FROZEN_TIME_MS, FAKE_PWD, SOURCE_FILES, EXECUTION_FILE, sourceHashes } from "./lib/original.mjs";
import { buildInputs, runAll } from "./lib/runner.mjs";
import * as reference from "./adapters/original.mjs";

const require = createRequire(import.meta.url);
const args = process.argv.slice(2);
const outIdx = args.indexOf("--out");
const outFile = outIdx >= 0 ? path.resolve(args[outIdx + 1]) : path.join(PARITY_DIR, "golden.json");

function silkAvailable() {
  try {
    execFileSync("sh", ["-c", "command -v rwcut"], { stdio: "pipe" });
    return true;
  } catch {
    return false;
  }
}

const cases = JSON.parse(fs.readFileSync(path.join(PARITY_DIR, "cases.json"), "utf8"));
const inputs = await buildInputs(cases, reference);
const results = await runAll(reference, inputs);

const golden = {
  meta: {
    description: "FlowBAT SiLK command/parsing parity fixtures generated from the ORIGINAL CoffeeScript (v1.5.3). Do not edit by hand; run `node generate.mjs`.",
    frozenTime: FROZEN_TIME_ISO,
    frozenTimeMs: FROZEN_TIME_MS,
    processEnvPWD: FAKE_PWD,
    meteorSettingsPublicIsDebug: false,
    sources: [...SOURCE_FILES, EXECUTION_FILE],
    sourceSha256: sourceHashes(),
    tooling: {
      coffeescript: require("coffeescript/package.json").version,
      underscore: require("underscore/package.json").version,
      moment: "2.7.0 (lib/compatibility/moment.js)",
    },
    parseFixturesSource: silkAvailable() ? "handwritten (rwcut present on generating host; see README to add captured cases)" : "handwritten to match SiLK 3.x --delimited output (rwcut not installed on generating host)",
    encoding: "Dates {$date}, NaN/Infinity {$number}, undefined {$undefined}, exceptions {$error,message} - see lib/canon.mjs",
    counts: Object.fromEntries(Object.entries(inputs).map(([k, v]) => [k, v.length])),
  },
};
for (const section of Object.keys(inputs)) {
  golden[section] = inputs[section].map((c, i) => {
    const r = results[section][i];
    if (r.id !== c.id) throw new Error("ordering mismatch");
    return { ...c, expected: r.actual };
  });
}

const json = JSON.stringify(golden, null, 2) + "\n";
fs.writeFileSync(outFile, json);
const total = Object.values(golden.meta.counts).reduce((a, b) => a + b, 0);
console.log(`wrote ${outFile}: ${total} cases ${JSON.stringify(golden.meta.counts)}`);
