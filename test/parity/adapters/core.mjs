// Parity adapter for Plan B's TypeScript port (@flowbat/core).
// Requires the built package:  npm run build -w @flowbat/core
// Run from the repo root:
//   node test/parity/verify.mjs test/parity/adapters/core.mjs --allow test/parity/deviations/core.json
// (or `npm run parity`). Deliberate differences, with reasons, are listed in
// test/parity/deviations/core.json.
//
// runExecution is NOT implemented here: server/execution.coffee is ported by
// apps/server's ExecutionService, which ships its own adapter
// (test/parity/adapters/server.mjs) built on the command builders in
// packages/core/src/execCommands.ts. The 17 executionCases are therefore
// reported as "skipped" by this adapter.

import * as core from "../../../packages/core/dist/index.js";

export const name = "@flowbat/core (TypeScript, Plan B)";

export function setup(env) {
  core.setDefaultIdentityFile(env.pwd + "/settings/identity");
}

export function inputOptions({ query, config }) {
  return core.inputOptions(query, config);
}

export function inputExclusions({ query }) {
  return core.inputExclusions(query);
}

export function inputCommand({ query, config, profile, isPresentation }) {
  return core.inputCommand(query, config, profile, isPresentation);
}

export function outputCommand({ query, config, profile, isPresentation }) {
  return core.outputCommand(query, config, profile, isPresentation);
}

export function filterOptions({ options, additionalPermittedCharacters }) {
  return additionalPermittedCharacters === undefined
    ? core.filterOptions(options)
    : core.filterOptions(options, additionalPermittedCharacters);
}

export function parseResult({ query }) {
  const { header, rows } = core.parseResult(query);
  return { header, rows };
}

export function availableChartTypes({ output }) {
  return core.availableChartTypes(output);
}

export function applyQueryDefaults({ doc, userId }) {
  // The reference harness starts each defaults case with a fresh Random.id()
  // counter and an empty collection (so no "New query (N)" numbering).
  return core.applyQueryDefaults(structuredClone(doc), {
    userId,
    existingNameCount: 0,
    generateId: () => "RandomId000000001",
  });
}
