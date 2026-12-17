// Parity adapter for Plan B's server (apps/server ExecutionService) on top of
// the @flowbat/core adapter. Requires the built packages:
//   npm run build -w @flowbat/core && npm run build -w @flowbat/server
// Run from the repo root (or `npm run parity`):
//   node test/parity/verify.mjs test/parity/adapters/server.mjs --allow test/parity/deviations/server.json
//
// runExecution drives the real ExecutionService with an in-memory repository,
// a recording file writer and a scripted shell runner (README "Adapter
// interface"). Deliberate differences are listed in deviations/server.json.

import * as core from "../../../packages/core/dist/index.js";
import { ExecutionService } from "../../../apps/server/dist/services/execution.js";

export * from "./core.mjs";

export const name = "@flowbat/server ExecutionService (TypeScript, Plan B)";

export function setup(env) {
  core.setDefaultIdentityFile(env.pwd + "/settings/identity");
}

const clone = (v) => structuredClone(v);

export async function runExecution(scenario) {
  const trace = { exec: [], writes: [], dbUpdates: [] };
  const responses = (scenario.responses || []).map((r) => ({ ...r, left: r.times ?? Infinity }));
  // Deterministic Random.id() like the reference sandbox: RandomId000000001, ...
  let counter = 0;
  const nextId = () => "RandomId" + String(++counter).padStart(9, "0");

  const queries = new Map();
  const sets = { ipsets: new Map(), tuples: new Map() };
  const userId = scenario.userId || scenario.query?.ownerId;
  const profiles = new Map([[userId, clone(scenario.profile)]]);
  if (scenario.query) queries.set(scenario.query._id, clone(scenario.query));
  for (const d of scenario.ipsets || []) sets.ipsets.set(d._id, clone(d));
  for (const d of scenario.tuples || []) sets.tuples.set(d._id, clone(d));

  const repo = {
    getConfig: async () => clone(scenario.config),
    getQuery: async (id) => (queries.has(id) ? clone(queries.get(id)) : null),
    getProfile: async (id) => (profiles.has(id) ? clone(profiles.get(id)) : null),
    getSet: async (collection, id) => (sets[collection].has(id) ? clone(sets[collection].get(id)) : null),
    updateQuery: async (id, $set) => {
      trace.dbUpdates.push({ op: "update", collection: "queries", _id: id, modifier: { $set: clone($set) } });
      if (queries.has(id)) Object.assign(queries.get(id), clone($set));
    },
    updateSet: async (collection, id, $set) => {
      trace.dbUpdates.push({ op: "update", collection, _id: id, modifier: { $set: clone($set) } });
      if (sets[collection].has(id)) Object.assign(sets[collection].get(id), clone($set));
    },
  };

  const run = async (command) => {
    trace.exec.push(command);
    const r = responses.find((x) => x.left > 0 && command.includes(x.match));
    if (!r) return { stdout: "", stderr: "", code: 0 };
    r.left -= 1;
    return { stdout: (r.stdout ?? "").trim(), stderr: (r.stderr ?? "").trim(), code: r.err ? r.err.code : 0 };
  };

  const exec = new ExecutionService({
    repo,
    run,
    writeFile: async (file, data) => {
      trace.writes.push({ file, data });
    },
    createQuery: async (owner, fields) => {
      const doc = core.applyQueryDefaults({ ...fields }, { userId: owner, existingNameCount: 0, generateId: nextId });
      trace.dbUpdates.push({ op: "insert", collection: "queries", _id: doc._id });
      queries.set(doc._id, clone(doc));
      return doc;
    },
    downloadDir: "/tmp",
    generateToken: nextId,
  });

  let outcome;
  try {
    let returned;
    switch (scenario.entry) {
      case "afterUpdate":
        if (core.shouldExecuteAfterUpdate(scenario.query)) await exec.load(scenario.query);
        returned = undefined;
        break;
      case "loadDataForCSV":
        returned = (await exec.csv(scenario.query)).result;
        break;
      case "getRwfToken":
        returned = await exec.rwfToken(scenario.query);
        break;
      case "checkConnection":
        returned = await exec.checkConnection(userId);
        break;
      default:
        throw new Error("unknown entry " + scenario.entry);
    }
    outcome = { returned };
  } catch (e) {
    outcome = { thrown: e && e.message !== undefined ? e.message : String(e) };
  }
  return { ...trace, outcome };
}
