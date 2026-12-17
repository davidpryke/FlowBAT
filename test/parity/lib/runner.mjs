// Shared logic for generate.mjs and verify.mjs.
import crypto from "node:crypto";
import { capture, canon, decode } from "./canon.mjs";

// Meteor Random.id() alphabet ("23456789ABCDEFGHJKLMNPQRSTWXYZabcdefghijkmnopqrstuvwxyz").
const UNMISTAKABLE = "23456789ABCDEFGHJKLMNPQRSTWXYZabcdefghijkmnopqrstuvwxyz";
export function meteorIdFor(seed) {
  const h = crypto.createHash("sha256").update("flowbat-parity:" + seed).digest();
  let id = "";
  for (let i = 0; i < 17; i++) id += UNMISTAKABLE[h[i] % UNMISTAKABLE.length];
  return id;
}

export const DEFAULT_USER_ID = "ParityUser1";
export const RWCOUNT_FIELDS = ["Date", "Records", "Bytes", "Packets"];

function pick(map, key, kind, caseId) {
  if (typeof key === "object" && key !== null) return key;
  if (!(key in map)) throw new Error(`case ${caseId}: unknown ${kind} "${key}"`);
  return map[key];
}

/**
 * Expand cases.json into fully-specified inputs, using the ORIGINAL defaults
 * hook (via the reference adapter) to fill in query documents.
 */
export async function buildInputs(cases, reference) {
  const fullQuery = async (caseId, overrides = {}) => {
    const doc = { _id: meteorIdFor(caseId), ...overrides };
    const filled = await reference.applyQueryDefaults({ doc, userId: DEFAULT_USER_ID });
    return canon(filled);
  };
  const inputs = { commandCases: [], filterOptionsCases: [], defaultsCases: [], parseCases: [], executionCases: [] };
  const seen = new Set();
  const uniq = (id) => {
    if (seen.has(id)) throw new Error("duplicate case id " + id);
    seen.add(id);
  };

  for (const c of cases.commandCases) {
    uniq(c.id);
    inputs.commandCases.push({
      id: c.id,
      description: c.description,
      input: {
        query: await fullQuery(c.id, c.query),
        config: pick(cases.configs, c.config, "config", c.id),
        profile: pick(cases.profiles, c.profile, "profile", c.id),
      },
    });
  }
  for (const c of cases.filterOptionsCases) {
    uniq(c.id);
    inputs.filterOptionsCases.push({
      id: c.id,
      description: c.description || "",
      input: { options: c.options, additionalPermittedCharacters: c.additional === "" ? undefined : c.additional },
    });
  }
  for (const c of cases.defaultsCases) {
    uniq(c.id);
    inputs.defaultsCases.push({ id: c.id, description: c.description, input: { doc: c.doc, userId: c.userId } });
  }
  for (const c of cases.parseCases) {
    uniq(c.id);
    const q = { _id: meteorIdFor(c.id), rwcountFields: RWCOUNT_FIELDS, ...c.query };
    if (c.result !== null && c.result !== undefined) q.result = c.result;
    inputs.parseCases.push({ id: c.id, description: c.description, source: c.source || "handwritten", input: { query: q } });
  }
  for (const c of cases.executionCases) {
    uniq(c.id);
    const input = {
      entry: c.entry,
      config: pick(cases.configs, c.config, "config", c.id),
      profile: pick(cases.profiles, c.profile, "profile", c.id),
      userId: c.userId || DEFAULT_USER_ID,
      ipsets: (c.ipsets || []).map((d) => ({ name: "", note: "", ownerId: DEFAULT_USER_ID, ...d })),
      tuples: (c.tuples || []).map((d) => ({ name: "", note: "", ownerId: DEFAULT_USER_ID, ...d })),
      responses: c.responses || [],
    };
    if (c.query) input.query = await fullQuery(c.id, c.query);
    inputs.executionCases.push({ id: c.id, description: c.description, input });
  }
  return inputs;
}

const has = (adapter, fn) => typeof adapter[fn] === "function";
const SKIP = { $skipped: true };
// Inputs are stored canonically in golden.json; adapters receive decoded values (real Dates).
const call = async (adapter, fn, args) => (has(adapter, fn) ? capture(() => adapter[fn](decode(args))) : SKIP);

/** Run every case against an adapter; returns {section: [{id, actual:{field: value}}]}. */
export async function runAll(adapter, inputs) {
  const out = { commandCases: [], filterOptionsCases: [], defaultsCases: [], parseCases: [], executionCases: [] };

  for (const c of inputs.commandCases) {
    const { query, config, profile } = c.input;
    const a = {};
    a.inputOptions = await call(adapter, "inputOptions", { query, config });
    a.inputExclusions = await call(adapter, "inputExclusions", { query });
    a.inputCommand = await call(adapter, "inputCommand", { query, config, profile, isPresentation: false });
    a.inputCommandPresentation = await call(adapter, "inputCommand", { query, config, profile, isPresentation: true });
    a.outputCommand = await call(adapter, "outputCommand", { query, config, profile, isPresentation: false });
    a.outputCommandPresentation = await call(adapter, "outputCommand", { query, config, profile, isPresentation: true });
    out.commandCases.push({ id: c.id, actual: a });
  }
  for (const c of inputs.filterOptionsCases) {
    out.filterOptionsCases.push({ id: c.id, actual: { filterOptions: await call(adapter, "filterOptions", c.input) } });
  }
  for (const c of inputs.defaultsCases) {
    out.defaultsCases.push({ id: c.id, actual: { queryDefaults: await call(adapter, "applyQueryDefaults", c.input) } });
  }
  for (const c of inputs.parseCases) {
    const parsed = await call(adapter, "parseResult", c.input);
    const a = {};
    if (parsed.$skipped || parsed.$error) {
      a.header = parsed;
      a.rows = parsed;
    } else {
      a.header = parsed.header;
      a.rows = parsed.rows;
    }
    a.availableChartTypes = await call(adapter, "availableChartTypes", { output: c.input.query.output });
    out.parseCases.push({ id: c.id, actual: a });
  }
  for (const c of inputs.executionCases) {
    const r = await call(adapter, "runExecution", c.input);
    const a = {};
    for (const k of ["exec", "writes", "dbUpdates", "outcome"]) {
      a[k] = r.$skipped || r.$error ? r : r[k] === undefined ? SKIP : r[k];
    }
    out.executionCases.push({ id: c.id, actual: a });
  }
  return out;
}
