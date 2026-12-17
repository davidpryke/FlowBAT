// PLAN.md B2: golden.test.ts must match Track C's test/parity/golden.json, apart
// from the deliberate deviations in test/parity/deviations/core.json.
// (test/parity/verify.mjs runs the same comparison against the built package.)

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import {
  applyQueryDefaults,
  availableChartTypes,
  filterOptions,
  inputCommand,
  inputExclusions,
  inputOptions,
  outputCommand,
  parseResult,
  setDefaultIdentityFile,
} from "../src/index.js";

type Json = unknown;
type Case = { id: string; input: Record<string, Json>; expected: Record<string, Json> };
interface Golden {
  meta: { frozenTime: string; frozenTimeMs: number; processEnvPWD: string };
  commandCases: Case[];
  filterOptionsCases: Case[];
  defaultsCases: Case[];
  parseCases: Case[];
}

const repo = (p: string): string => fileURLToPath(new URL("../../../" + p, import.meta.url));
const golden = JSON.parse(readFileSync(repo("test/parity/golden.json"), "utf8")) as Golden;
const allow = JSON.parse(readFileSync(repo("test/parity/deviations/core.json"), "utf8")) as Record<
  string,
  Record<string, string>
>;

// --- canonical encoding, as in test/parity/lib/canon.mjs
function canon(v: unknown): Json {
  if (v === undefined) return { $undefined: true };
  if (v === null) return null;
  if (typeof v === "number") {
    if (Number.isNaN(v)) return { $number: "NaN" };
    if (!Number.isFinite(v)) return { $number: v > 0 ? "Infinity" : "-Infinity" };
    return v;
  }
  if (typeof v === "string" || typeof v === "boolean") return v;
  if (v instanceof Date) return { $date: Number.isNaN(v.getTime()) ? "Invalid Date" : v.toISOString() };
  if (Array.isArray(v)) return v.map(canon);
  if (typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, canon(x)]));
  return String(v);
}
function decode(v: Json): unknown {
  if (Array.isArray(v)) return v.map(decode);
  if (v && typeof v === "object") {
    const o = v as Record<string, Json>;
    const keys = Object.keys(o);
    if (keys.length === 1 && typeof o.$date === "string") return new Date(o.$date);
    if (keys.length === 1 && typeof o.$number === "string") return Number(o.$number);
    if (keys.length === 1 && o.$undefined === true) return undefined;
    return Object.fromEntries(keys.map((k) => [k, decode(o[k] as Json)]));
  }
  return v;
}
function capture(fn: () => unknown): Json {
  try {
    return canon(fn());
  } catch {
    return { $error: true };
  }
}
const isError = (v: Json): boolean => !!v && typeof v === "object" && (v as { $error?: boolean }).$error === true;

function check(id: string, field: string, expected: Json, actual: Json): void {
  if (allow[id]?.[field] ?? allow[id]?.["*"]) return; // deliberate deviation, see deviations/core.json
  if (isError(expected) && isError(actual)) return;
  const exp = isError(expected) ? { $error: true } : expected;
  expect(actual, `${id} :: ${field}`).toEqual(exp);
}

beforeAll(() => {
  vi.useFakeTimers({ now: new Date(golden.meta.frozenTime), toFake: ["Date"] });
  setDefaultIdentityFile(golden.meta.processEnvPWD + "/settings/identity");
});
afterAll(() => {
  vi.useRealTimers();
  setDefaultIdentityFile(undefined);
});

describe("golden.json commandCases", () => {
  it.each(golden.commandCases.map((c) => [c.id, c] as const))("%s", (_id, c) => {
    const { query, config, profile } = decode(c.input) as {
      query: Parameters<typeof inputCommand>[0];
      config: Parameters<typeof inputCommand>[1];
      profile: Parameters<typeof outputCommand>[2];
    };
    const actual: Record<string, Json> = {
      inputOptions: capture(() => inputOptions(query, config)),
      inputExclusions: capture(() => inputExclusions(query)),
      inputCommand: capture(() => inputCommand(query, config, profile, false)),
      inputCommandPresentation: capture(() => inputCommand(query, config, profile, true)),
      outputCommand: capture(() => outputCommand(query, config, profile, false)),
      outputCommandPresentation: capture(() => outputCommand(query, config, profile, true)),
    };
    for (const field of Object.keys(c.expected)) check(c.id, field, c.expected[field] as Json, actual[field] as Json);
  });
});

describe("golden.json filterOptionsCases", () => {
  it.each(golden.filterOptionsCases.map((c) => [c.id, c] as const))("%s", (_id, c) => {
    const { options, additionalPermittedCharacters } = decode(c.input) as {
      options: string;
      additionalPermittedCharacters?: string;
    };
    const actual = capture(() =>
      additionalPermittedCharacters === undefined
        ? filterOptions(options)
        : filterOptions(options, additionalPermittedCharacters),
    );
    check(c.id, "filterOptions", c.expected.filterOptions as Json, actual);
  });
});

describe("golden.json defaultsCases", () => {
  it.each(golden.defaultsCases.map((c) => [c.id, c] as const))("%s", (_id, c) => {
    const { doc, userId } = decode(c.input) as { doc: Record<string, unknown>; userId: string };
    const actual = capture(() =>
      applyQueryDefaults(structuredClone(doc), { userId, existingNameCount: 0, generateId: () => "RandomId000000001" }),
    );
    check(c.id, "queryDefaults", c.expected.queryDefaults as Json, actual);
  });
});

describe("golden.json parseCases", () => {
  it.each(golden.parseCases.map((c) => [c.id, c] as const))("%s", (_id, c) => {
    const { query } = decode(c.input) as { query: Parameters<typeof parseResult>[0] };
    let header: Json;
    let rows: Json;
    try {
      const parsed = parseResult(query);
      header = canon(parsed.header);
      rows = canon(parsed.rows);
    } catch {
      header = rows = { $error: true };
    }
    check(c.id, "header", c.expected.header as Json, header);
    check(c.id, "rows", c.expected.rows as Json, rows);
    check(
      c.id,
      "availableChartTypes",
      c.expected.availableChartTypes as Json,
      capture(() => availableChartTypes(query.output)),
    );
  });
});
