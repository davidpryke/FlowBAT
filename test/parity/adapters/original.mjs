// Reference adapter: runs the ORIGINAL FlowBAT CoffeeScript in a vm sandbox.
// generate.mjs uses it to produce golden.json; `node verify.mjs ./adapters/original.mjs`
// is a self-check. Plans A and B write their own adapter with the same shape
// (see README.md, "Adapter interface").

import { loadOriginal } from "../lib/original.mjs";

let shared;
function sandbox() {
  if (!shared) shared = loadOriginal();
  return shared;
}

function query(sb, doc) {
  return new sb.share.Query(sb.toSandbox(doc));
}
function config(sb, doc) {
  return new sb.share.Config(sb.toSandbox(doc));
}

export const name = "original-coffeescript";

export function inputOptions({ query: q, config: c }) {
  const sb = sandbox();
  return query(sb, q).inputOptions(config(sb, c));
}

export function inputExclusions({ query: q }) {
  const sb = sandbox();
  return query(sb, q).inputExclusions();
}

export function inputCommand({ query: q, config: c, profile, isPresentation }) {
  const sb = sandbox();
  return query(sb, q).inputCommand(config(sb, c), sb.toSandbox(profile), isPresentation);
}

export function outputCommand({ query: q, config: c, profile, isPresentation }) {
  const sb = sandbox();
  return query(sb, q).outputCommand(config(sb, c), sb.toSandbox(profile), isPresentation);
}

export function filterOptions({ options, additionalPermittedCharacters }) {
  const sb = sandbox();
  return additionalPermittedCharacters === undefined
    ? sb.share.filterOptions(options)
    : sb.share.filterOptions(options, additionalPermittedCharacters);
}

export function parseResult({ query: q }) {
  const sb = sandbox();
  const parsed = query(sb, q);
  return { header: parsed.header, rows: parsed.rows };
}

export function availableChartTypes({ output }) {
  const sb = sandbox();
  return query(sb, { output }).availableChartTypes();
}

export function applyQueryDefaults({ doc, userId }) {
  const sb = loadOriginal(); // fresh: Random.id counter starts at 1
  const d = sb.toSandbox(doc);
  for (const hook of sb.share.Queries._hooks.before.insert) hook.call({}, userId, d);
  return d;
}

/**
 * Drive server/execution.coffee with a scripted child_process.exec.
 * Returns {exec, writes, dbUpdates, outcome}.
 */
export function runExecution(scenario) {
  const responses = (scenario.responses || []).map((r) => ({ ...r, left: r.times ?? Infinity }));
  const sb = loadOriginal({
    withExecution: true,
    exec: (cmd) => {
      const r = responses.find((x) => x.left > 0 && cmd.includes(x.match));
      if (!r) return {};
      r.left -= 1;
      return { err: r.err ? { ...r.err } : null, stdout: r.stdout, stderr: r.stderr };
    },
  });
  const s = sb.share;
  const seed = (col, doc) => col._docs.set(doc._id, sb.toSandbox(doc));
  seed(s.Configs, scenario.config);
  const userId = scenario.userId || (scenario.query && scenario.query.ownerId);
  seed(sb.Meteor.users, { _id: userId, profile: scenario.profile });
  if (scenario.query) seed(s.Queries, scenario.query);
  for (const d of scenario.ipsets || []) seed(s.IPSets, d);
  for (const d of scenario.tuples || []) seed(s.Tuples, d);

  let outcome;
  try {
    let returned;
    switch (scenario.entry) {
      case "afterUpdate": {
        const hooks = s.Queries._hooks.after.update;
        if (hooks.length !== 3) throw new Error("parity harness: expected 3 after.update hooks, got " + hooks.length);
        // hooks[0] = common/queries.hooks.coffee (chartType), hooks[1] = execution.coffee
        // (isInputStale on input-field change), hooks[2] = execution.coffee (run query).
        const doc = sb.toSandbox(scenario.query);
        returned = hooks[2].call({}, userId, doc, ["isOutputStale"], { $set: { isOutputStale: true } }, {});
        returned = undefined; // hook return value is incidental
        break;
      }
      case "loadDataForCSV":
      case "getRwfToken":
        returned = sb.methods[scenario.entry].call({ userId, unblock() {} }, scenario.query._id);
        break;
      case "checkConnection":
        returned = sb.methods.checkConnection.call({ userId, unblock() {} });
        break;
      default:
        throw new Error("unknown entry " + scenario.entry);
    }
    outcome = { returned };
  } catch (e) {
    outcome = { thrown: e && e.message !== undefined ? e.message : String(e) };
  }
  return {
    exec: sb.trace.exec,
    writes: sb.trace.writes,
    dbUpdates: sb.trace.db,
    outcome,
  };
}
