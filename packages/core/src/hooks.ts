// The collection-hook state machine of FlowBAT 1.5.3, as pure functions.
//
// Original hooks (in Meteor load order) and where they went:
//   common/queries.defaults.coffee    Queries.before.update  -> updatedAt            (planQueryUpdate)
//   common/queries.hooks.coffee       Queries.before.update  -> isOutputStale, blank (planQueryUpdate)
//   server/executingAt.query.hooks    Queries.before.update  -> executingAt          (planQueryUpdate)
//   common/queries.hooks.coffee       Queries.after.update   -> chartType fix        (planQueryUpdate, merged)
//   server/execution.coffee           Queries.after.update   -> isInputStale         (planQueryUpdate, merged)
//   server/execution.coffee           Queries.after.update   -> run the query        (shouldExecuteAfterUpdate)
//   server/executingAt.query.hooks    Queries.after.update   -> scheduler reset      (plan.resetSchedule)
//   common/ipsets|tuples.*            before.update          -> updatedAt, isOutputStale on contents (planSetUpdate)
//   common/configs.defaults.coffee    Configs.before.update  -> updatedAt            (planConfigUpdate)
//   server/configs.hooks.coffee       Configs.after.update   -> every ipset/tuple isOutputStale (CONFIG_AFTER_UPDATE)
//   server/queries.hooks.coffee       Queries.after.remove   -> pull from dashboards (documented in API.md)
//   server/cleanup.coffee             Queries.after.remove   -> rm -f <id>.rwf       (execCommands.removeRwfCommand)
// docs/modernization/API.md ("Stale-flag state machine") describes the service order.

import { AVAILABLE_CHART_TYPES, INPUT_FIELDS } from "./constants.js";
import { now as clock } from "./dates.js";
import { queryBlankValues } from "./defaults.js";
import type { QueryDoc } from "./types.js";

export interface Modifier {
  $set?: Record<string, unknown>;
  $addToSet?: Record<string, unknown>;
  $pull?: Record<string, unknown>;
}

/** Fields whose change makes the displayed output stale (common/queries.hooks.coffee). */
export const OUTPUT_STALE_FIELDS = [
  "output",
  "presentation",
  "startRecNum",
  "sortField",
  "sortReverse",
  "fields",
  "fieldsOrder",
] as const;

/** Fields whose change clears result/error (queryBlankValues). */
export const BLANKING_FIELDS = ["interface", "output", "presentation"] as const;

/**
 * Every field read by inputCommand/outputCommand, plus the stale flags. An update
 * touching one of these while a query is running makes that run's result
 * obsolete (see API.md, "Concurrent execution"). Not an original concept.
 */
export const EXECUTION_RELEVANT_FIELDS: readonly string[] = [
  ...INPUT_FIELDS,
  ...OUTPUT_STALE_FIELDS,
  "startDateType",
  "startDateOffsetEnabled",
  "startDateOffset",
  "rwstatsDirection",
  "rwstatsMode",
  "rwstatsCountModeValue",
  "rwstatsThresholdModeValue",
  "rwstatsPercentageModeValue",
  "rwstatsBinTimeEnabled",
  "rwstatsBinTime",
  "rwstatsFields",
  "rwstatsFieldsOrder",
  "rwstatsValues",
  "rwstatsValuesOrder",
  "rwstatsPrimaryValue",
  "rwstatsCmd",
  "rwcountBinSizeEnabled",
  "rwcountBinSize",
  "rwcountLoadSchemeEnabled",
  "rwcountLoadScheme",
  "rwcountSkipZeroes",
  "rwcountCmd",
  "isInputStale",
  "isOutputStale",
];

/**
 * matb33:collection-hooks getFields(): the top-level field names touched by a
 * modifier, across all operators ("profile.numRecs" -> "profile"), de-duplicated.
 * The original computed these ONCE from the caller's modifier, before any
 * before-hook ran, and passed the same list to the after-hooks.
 */
export function modifierFieldNames(modifier: Modifier): string[] {
  const out: string[] = [];
  for (const params of Object.values(modifier)) {
    if (!params || typeof params !== "object") continue;
    for (const key of Object.keys(params)) {
      const top = key.includes(".") ? key.slice(0, key.indexOf(".")) : key;
      if (!out.includes(top)) out.push(top);
    }
  }
  return out;
}

const touches = (fieldNames: readonly string[], list: readonly string[]): boolean =>
  fieldNames.some((f) => list.includes(f));

function cloneModifier(modifier: Modifier): Modifier & { $set: Record<string, unknown> } {
  const out: Modifier & { $set: Record<string, unknown> } = { $set: { ...(modifier.$set ?? {}) } };
  if (modifier.$addToSet) out.$addToSet = { ...modifier.$addToSet };
  if (modifier.$pull) out.$pull = { ...modifier.$pull };
  return out;
}

export interface QueryUpdatePlan {
  /** The single modifier to write (original + every before-hook + the merged after-hook $sets). */
  modifier: Modifier & { $set: Record<string, unknown> };
  /** Field names of the CALLER's modifier (what the original hooks saw). */
  fieldNames: string[];
  /** executingAt was (re)computed: the scheduler must re-arm (see API.md). */
  resetSchedule: boolean;
  /** The update touches a field in EXECUTION_RELEVANT_FIELDS. */
  isExecutionRelevant: boolean;
}

/**
 * Apply the Queries before.update hooks, and fold in the two after.update hooks
 * that only issued a follow-up `$set` (chartType fix, isInputStale), so the
 * service performs ONE write. `current` is the document before the update.
 *
 *  - $set.updatedAt = now (unless the caller set one)
 *  - output/presentation/startRecNum/sortField/sortReverse/fields/fieldsOrder touched
 *      -> $set.isOutputStale = true
 *  - interface/output/presentation touched -> $set.result = "", $set.error = ""
 *  - $set has executingInterval -> $set.executingAt = interval ? now + interval : null
 *  - output touched and the resulting chartType is not available for the new output
 *      -> $set.chartType = first available chart type or ""
 *  - any INPUT_FIELDS touched -> $set.isInputStale = true
 */
export function planQueryUpdate(
  current: Pick<QueryDoc, "output" | "chartType">,
  modifier: Modifier,
  at: Date = clock(),
): QueryUpdatePlan {
  const fieldNames = modifierFieldNames(modifier);
  const mod = cloneModifier(modifier);
  const $set = mod.$set;

  // common/queries.defaults.coffee
  if (!$set.updatedAt) $set.updatedAt = at;
  // common/queries.hooks.coffee (before)
  if (touches(fieldNames, OUTPUT_STALE_FIELDS)) $set.isOutputStale = true;
  if (touches(fieldNames, BLANKING_FIELDS)) Object.assign($set, queryBlankValues());
  // server/executingAt.query.hooks.coffee (before)
  let resetSchedule = false;
  if (Object.prototype.hasOwnProperty.call($set, "executingInterval")) {
    const interval = Number($set.executingInterval);
    $set.executingAt = interval ? new Date(at.getTime() + interval) : null;
    resetSchedule = true;
  } else if (Object.prototype.hasOwnProperty.call($set, "executingAt")) {
    resetSchedule = true;
  }
  // common/queries.hooks.coffee (after): keep chartType valid for the new output
  if (fieldNames.includes("output")) {
    const output = String($set.output ?? current.output);
    const available: readonly string[] =
      (AVAILABLE_CHART_TYPES as Record<string, readonly string[] | undefined>)[output] ?? [];
    const chartType = String($set.chartType ?? current.chartType);
    if (!available.includes(chartType)) $set.chartType = available[0] ?? "";
  }
  // server/execution.coffee (after, first hook)
  if (touches(fieldNames, INPUT_FIELDS)) $set.isInputStale = true;

  return {
    modifier: mod,
    fieldNames,
    resetSchedule,
    isExecutionRelevant: touches(fieldNames, EXECUTION_RELEVANT_FIELDS),
  };
}

/** server/execution.coffee (after, second hook): any update that leaves the query output-stale runs it. */
export function shouldExecuteAfterUpdate(updated: Pick<QueryDoc, "isOutputStale">): boolean {
  return updated.isOutputStale === true;
}

/** The `$set` of the "submit .options-form" (Execute) button in results.js.coffee. */
export function executeQuerySet(): Record<string, unknown> {
  return {
    isInputStale: true,
    isOutputStale: true,
    result: "",
    error: "",
    startRecNum: 1,
    sortField: "",
    sortReverse: true,
    chartHiddenFields: [],
  };
}

/** The `$set` periodic execution writes for a due query (server/periodic.execution.coffee). */
export function periodicExecutionSet(
  query: Pick<QueryDoc, "executingInterval">,
  at: Date = clock(),
): Record<string, unknown> {
  return {
    isInputStale: true,
    isOutputStale: true,
    executingAt: new Date(at.getTime() + query.executingInterval),
  };
}

/** The `$set` written when execution finishes (success or failure). */
export function executionResultSet(result: string, error: string, code: number): Record<string, unknown> {
  return { result, error, code, isInputStale: false, isOutputStale: false };
}

/** IPSets/Tuples before.update: updatedAt, and contents -> isOutputStale (the .rws/.tuple must be rebuilt). */
export function planSetUpdate(modifier: Modifier, at: Date = clock()): Modifier & { $set: Record<string, unknown> } {
  const fieldNames = modifierFieldNames(modifier);
  const mod = cloneModifier(modifier);
  if (!mod.$set.updatedAt) mod.$set.updatedAt = at;
  if (fieldNames.includes("contents")) mod.$set.isOutputStale = true;
  return mod;
}

/** Configs before.update: updatedAt. */
export function planConfigUpdate(modifier: Modifier, at: Date = clock()): Modifier & { $set: Record<string, unknown> } {
  const mod = cloneModifier(modifier);
  if (!mod.$set.updatedAt) mod.$set.updatedAt = at;
  return mod;
}

/** Configs after.update (server/configs.hooks.coffee): apply to ALL ipsets and tuples (multi). */
export const CONFIG_AFTER_UPDATE = Object.freeze({ ipsetsAndTuplesSet: { isOutputStale: true } });

/** Scheduler constants (server/periodic.execution.coffee). */
export const SCHEDULER = Object.freeze({
  /** Poll interval when no query is scheduled. */
  idleTimeoutMs: 30 * 1000,
  /** Never schedule sooner than this (protects against executingAt in the past). */
  minTimeoutMs: 1000,
});

/** Delay until the next scheduler tick given the nearest executingAt (or null). */
export function nextSchedulerDelay(nearestExecutingAt: Date | null, at: Date = clock()): number {
  const timeout = nearestExecutingAt ? nearestExecutingAt.getTime() - at.getTime() : SCHEDULER.idleTimeoutMs;
  return Math.max(SCHEDULER.minTimeoutMs, timeout);
}

/** Cleanup ages (server/cleanup.coffee; share.day was undefined there, see constants.DAY). */
export const CLEANUP = Object.freeze({
  intervalMs: 60 * 60 * 1000,
  quickQueryMaxAgeMs: 7 * 24 * 60 * 60 * 1000,
  cachedResultMaxAgeMs: 2 * 24 * 60 * 60 * 1000,
});
