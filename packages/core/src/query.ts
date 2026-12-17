// Port of share.Query's command builders (lib/transformations.coffee).
//
// Output is byte-identical to FlowBAT 1.5.3 for ordinary input (see
// test/parity/golden.json). Deliberate changes, all from the 2026-12-17 security
// addendum, are listed in test/parity/deviations/core.json:
//   1. rwstats builder options now pass through filterOptions.
//   2./3. filterOptions itself (newlines, SiLK prefix matching), see filterOptions.ts.
//   4. config values (siteConfigFile, dataRootdir, dataTempdir, ssh settings) are
//      shell-quoted where they are used, instead of being filtered or left raw.
//   5. ssh remote commands are single-quoted (config.ts wrapCommand).
//   6. ids and the paths built from them are shell-quoted; the rwcount `head`
//      line count is computed from integers.

import { AVAILABLE_CHART_TYPES, QUERY_TYPES, RWCOUNT_FIELDS, RWSTATS_VALUES, intval } from "./constants.js";
import type { ChartType } from "./constants.js";
import { tempdir, wrapCommand } from "./config.js";
import { formatUtc, now } from "./dates.js";
import { filterOptions } from "./filterOptions.js";
import { shellQuote } from "./shellQuote.js";
import type { CommandProfile, ConfigDoc, QueryDoc } from "./types.js";

/** Any query-like object: the builders only read fields, and tolerate missing ones like the original. */
export type QueryLike = Partial<QueryDoc> & { _id: string };

/** underscore _.intersection(a, b): unique items of `a` (in order) that are also in `b`. */
export function intersection<T>(a: readonly T[] | undefined, b: readonly T[] | undefined): T[] {
  const out: T[] = [];
  for (const item of a ?? []) {
    if (!out.includes(item) && (b ?? []).includes(item)) out.push(item);
  }
  return out;
}

/** underscore _.difference(a, b) */
function difference<T>(a: readonly T[], b: readonly T[]): T[] {
  return a.filter((x) => !b.includes(x));
}

const isTrue = (v: unknown): boolean => Boolean(v);
const len = (v: unknown): number => (v as { length?: number } | null | undefined)?.length ?? 0;

/** Path of a file in the SiLK temp directory, shell-quoted. */
function tempPath(config: ConfigDoc, id: string, ext: string): string {
  return shellQuote(tempdir(config) + "/" + id + ext);
}

/** ` --site-config-file=<quoted>` or "" */
function siteConfigOption(config: ConfigDoc): string {
  return config.siteConfigFile ? " --site-config-file=" + shellQuote(config.siteConfigFile) : "";
}

/** query.displayName() */
export function queryDisplayName(query: Pick<QueryLike, "_id" | "isQuick" | "name">): string {
  return query.isQuick ? "Quick query #" + query._id : query.name || "#" + query._id;
}

/** query.path(): the SPA route of the query. */
export function queryPath(query: { _id: string }): string {
  return "/query/" + query._id;
}

/** query.rwstatsCountModeValueIsEnabled() etc. */
export const rwstatsCountModeValueIsEnabled = (q: Pick<QueryLike, "rwstatsMode">): boolean => q.rwstatsMode === "count";
export const rwstatsThresholdModeValueIsEnabled = (q: Pick<QueryLike, "rwstatsMode">): boolean =>
  q.rwstatsMode === "threshold";
export const rwstatsPercentageModeValueIsEnabled = (q: Pick<QueryLike, "rwstatsMode">): boolean =>
  q.rwstatsMode === "percentage";

/** query.availableChartTypes(): undefined for an unknown output, like the original. */
export function availableChartTypes(output: string | undefined): ChartType[] | undefined {
  if (output === "rwcut" || output === "rwstats" || output === "rwcount") return [...AVAILABLE_CHART_TYPES[output]];
  return undefined;
}

/**
 * query.inputOptions(config): the rwfilter selection options, filtered.
 * An empty result means "nothing to run" (execution then just clears the stale flags).
 */
export function inputOptions(query: QueryLike, config: ConfigDoc): string {
  if (query.interface !== "builder") return filterOptions(query.cmd);

  const q = query;
  const parameters: string[] = [];
  // User-supplied parameters are filtered one by one; config-derived paths are quoted.
  const user = (p: string): void => {
    parameters.push(filterOptions(p));
  };
  const setPath = (option: string, id: unknown, ext: string): void => {
    parameters.push("--" + option + "=" + tempPath(config, String(id), ext));
  };

  const types = q.types ?? [];
  const typeValue =
    q.typesEnabled && types.length && difference([...QUERY_TYPES], types).length ? types.join(",") : "all";
  user("--type=" + typeValue);

  if (q.startDateType === "interval") {
    if (q.startDateEnabled && q.startDate) user("--start-date=" + q.startDate);
    if (q.endDateEnabled && q.endDate) user("--end-date=" + q.endDate);
    if (q.activeTimeEnabled && q.activeTime) user("--active-time=" + q.activeTime);
  } else if (q.startDateOffsetEnabled && q.startDateOffset) {
    const offsetMinutes = intval(q.startDateOffset);
    const eTime = now();
    const sTime = new Date(eTime.getTime() - offsetMinutes * 60 * 1000);
    user("--start-date=" + formatUtc(sTime, "YYYY/MM/DD:HH"));
    user("--end-date=" + formatUtc(eTime, "YYYY/MM/DD:HH"));
    user(
      "--active-time=" +
        formatUtc(sTime, "YYYY/MM/DDTHH:mm:ss.SSS") +
        "-" +
        formatUtc(eTime, "YYYY/MM/DDTHH:mm:ss.SSS"),
    );
  }
  if (q.sensorEnabled && q.sensor) user("--sensor=" + q.sensor);
  if (q.daddressEnabled && q.daddress) user("--daddress=" + q.daddress);
  if (q.saddressEnabled && q.saddress) user("--saddress=" + q.saddress);
  if (q.anyAddressEnabled && q.anyAddress) user("--any-address=" + q.anyAddress);
  if (q.dipSetEnabled && q.dipSet) setPath("dipset", q.dipSet, ".rws");
  if (q.sipSetEnabled && q.sipSet) setPath("sipset", q.sipSet, ".rws");
  if (q.anySetEnabled && q.anySet) setPath("anyset", q.anySet, ".rws");
  if (q.tupleFileEnabled && q.tupleFile) setPath("tuple-file", q.tupleFile, ".tuple");
  if (q.tupleDirectionEnabled && q.tupleDirection) user("--tuple-direction=" + q.tupleDirection);
  if (q.tupleDelimiterEnabled && q.tupleDelimiter) user("--tuple-delimiter=" + q.tupleDelimiter);
  if (q.tupleFieldsEnabled && q.tupleFields) user("--tuple-fields=" + q.tupleFields);
  if (q.dportEnabled && q.dport) user("--dport=" + q.dport);
  if (q.sportEnabled && q.sport) user("--sport=" + q.sport);
  if (q.aportEnabled && q.aport) user("--aport=" + q.aport);
  if (q.dccEnabled && len(q.dcc)) user("--dcc=" + (q.dcc ?? []).join(","));
  if (q.sccEnabled && len(q.scc)) user("--scc=" + (q.scc ?? []).join(","));
  if (q.protocolEnabled && q.protocol) user("--protocol=" + q.protocol);
  if (q.flagsAllEnabled && q.flagsAll) user("--flags-all=" + q.flagsAll);
  if (q.additionalParametersEnabled && q.additionalParameters) user(q.additionalParameters);
  return parameters.join(" ");
}

/** query.inputExclusions(): each exclusion becomes a `rwfilter --fail=stdout` stage. */
export function inputExclusions(query: QueryLike): string[] {
  let exclusionsCmd: string | undefined = "";
  if (query.interface === "builder") {
    if (query.additionalExclusionsCmdEnabled) exclusionsCmd = query.additionalExclusionsCmd;
  } else {
    exclusionsCmd = query.exclusionsCmd;
  }
  const filtered = filterOptions(exclusionsCmd);
  return filtered.split(/\s+(?:OR|\|\|)\s+/i).filter((x) => Boolean(x));
}

/** query.inputCommand(config, profile, isPresentation): the rwfilter pipeline writing <tempdir>/<id>.rwf. */
export function inputCommand(
  query: QueryLike,
  config: ConfigDoc,
  _profile?: CommandProfile,
  isPresentation = false,
): string {
  let command = "rwfilter";
  command += " " + inputOptions(query, config);
  // defaults to having --type=all as the standard instead of the SiLK default.
  if (query.interface === "cmd") {
    if (command.search(/--type/i) < 0) command += " --type=all ";
  }
  command += siteConfigOption(config);
  // rwf and pcap integration
  if (command.search(/ (\/|\w)+(\/|\w|-)*\.(rwf|rw)/i) < 0) {
    if (command.search(/ (\/|\w)+(\/|\w|-)*\.(pcap)/i) >= 0) {
      const pcapFile = command.match(/(\/|\w)+(\/|\w|-)*\.(pcap)/i)![0];
      command += " --input-pipe=stdin";
      command = command.replace(pcapFile, "");
      command = "rwp2yaf2silk --in=" + pcapFile + " --out=- |" + command;
    } else if (config.dataRootdir) {
      command += " --data-rootdir=" + shellQuote(config.dataRootdir);
    }
  }
  command += " --pass=stdout";
  for (const exclusion of inputExclusions(query)) {
    command += " | rwfilter --input-pipe=stdin";
    command += " " + exclusion;
    command += siteConfigOption(config);
    // config.dataRootdir shouldn't be used with exclusions
    command += " --fail=stdout";
  }
  command += " > " + tempPath(config, query._id, ".rwf");
  if (config.isSSH && !isPresentation) command = wrapCommand(config, command);
  return command;
}

/** query.outputCommand(...): undefined for an unknown output type, like the original. */
export function outputCommand(
  query: QueryLike,
  config: ConfigDoc,
  profile: CommandProfile,
  isPresentation = false,
): string | undefined {
  switch (query.output) {
    case "rwcut":
      return outputRwcutCommand(query, config, profile, isPresentation);
    case "rwstats":
      return outputRwstatsCommand(query, config, profile, isPresentation);
    case "rwcount":
      return outputRwcountCommand(query, config, profile, isPresentation);
    default:
      return undefined;
  }
}

export function outputRwcutCommand(
  query: QueryLike,
  config: ConfigDoc,
  profile: CommandProfile,
  isPresentation = false,
): string {
  const commands: string[] = [];
  if (query.sortField) {
    const rwsortOptions = ["--fields=" + query.sortField];
    if (query.sortReverse) rwsortOptions.push("--reverse");
    commands.push("rwsort " + filterOptions(rwsortOptions.join(" ")) + siteConfigOption(config));
  }
  const rwcutOptions = [
    "--num-recs=" + String(profile.numRecs),
    "--start-rec-num=" + String(query.startRecNum),
    "--delimited",
  ];
  if (len(query.fields)) rwcutOptions.push("--fields=" + intersection(query.fieldsOrder, query.fields).join(","));
  commands.push("rwcut " + filterOptions(rwcutOptions.join(" ")) + siteConfigOption(config));
  commands[0] += " " + tempPath(config, query._id, ".rwf");
  let command = commands.join(" | ");
  if (config.isSSH && !isPresentation) command = wrapCommand(config, command);
  return command;
}

export function outputRwstatsCommand(
  query: QueryLike,
  config: ConfigDoc,
  _profile: CommandProfile,
  isPresentation = false,
): string {
  const defaultRwstatsOptions = ["--delimited"];
  let rwstatsOptionsString: string;
  if (query.interface === "builder") {
    const rwstatsOptions = [...defaultRwstatsOptions];
    if (len(query.rwstatsFields)) {
      rwstatsOptions.push("--fields=" + intersection(query.rwstatsFieldsOrder, query.rwstatsFields).join(","));
    }
    const rwstatsValues = [...(query.rwstatsValues ?? [])];
    const rwstatsValuesOrder = [...(query.rwstatsValuesOrder ?? [])];
    if (query.rwstatsPrimaryValue) {
      rwstatsValues.unshift(query.rwstatsPrimaryValue);
      rwstatsValuesOrder.unshift(query.rwstatsPrimaryValue);
    }
    if (rwstatsValues.length) {
      const standard: readonly string[] = RWSTATS_VALUES;
      const values = intersection(rwstatsValuesOrder, rwstatsValues).map((v) =>
        standard.includes(v) ? v : "distinct:" + v,
      );
      rwstatsOptions.push("--values=" + values.join(","));
      if (!standard.includes(values[0] as string)) rwstatsOptions.push("--no-percents");
    }
    rwstatsOptions.push("--" + String(query.rwstatsDirection));
    switch (query.rwstatsMode) {
      case "count":
        rwstatsOptions.push("--count=" + String(query.rwstatsCountModeValue));
        break;
      case "threshold":
        rwstatsOptions.push("--threshold=" + String(query.rwstatsThresholdModeValue));
        break;
      case "percentage":
        rwstatsOptions.push("--percentage=" + String(query.rwstatsPercentageModeValue));
        break;
    }
    if (query.rwstatsBinTimeEnabled) {
      rwstatsOptions.push(query.rwstatsBinTime ? "--bin-time=" + query.rwstatsBinTime : "--bin-time");
    }
    // Security addendum item 1: the original never filtered rwstats builder options.
    rwstatsOptionsString = filterOptions(rwstatsOptions.join(" ")) + siteConfigOption(config);
  } else {
    rwstatsOptionsString = filterOptions(String(query.rwstatsCmd) + " " + defaultRwstatsOptions.join(" "));
  }
  let command = "rwstats " + rwstatsOptionsString;
  command += " " + tempPath(config, query._id, ".rwf");
  if (config.isSSH && !isPresentation) command = wrapCommand(config, command);
  return command;
}

export function outputRwcountCommand(
  query: QueryLike,
  config: ConfigDoc,
  profile: CommandProfile,
  isPresentation = false,
): string {
  // --no-titles is necessary, because the header is added when parsing
  const defaultRwcountOptions = ["--delimited", "--no-titles"];
  let rwcountOptionsString: string;
  if (query.interface === "builder") {
    const rwcountOptions = [...defaultRwcountOptions];
    if (query.rwcountBinSizeEnabled) rwcountOptions.push("--bin-size=" + String(query.rwcountBinSize));
    if (query.rwcountLoadSchemeEnabled) rwcountOptions.push("--load-scheme=" + String(query.rwcountLoadScheme));
    if (query.rwcountSkipZeroes) rwcountOptions.push("--skip-zeroes");
    rwcountOptionsString = filterOptions(rwcountOptions.join(" ")) + siteConfigOption(config);
  } else {
    rwcountOptionsString = filterOptions(String(query.rwcountCmd) + " " + defaultRwcountOptions.join(" "));
  }
  let command = "rwcount " + rwcountOptionsString;
  command += " " + tempPath(config, query._id, ".rwf");
  if (query.presentation === "table") {
    if (query.sortField) {
      const fieldIndex = (RWCOUNT_FIELDS as readonly string[]).indexOf(query.sortField);
      const sortOptions = filterOptions(
        "--field-separator=\\| --key=+" + (fieldIndex + 1) + "n" + (query.sortReverse ? "r" : ""),
        "\\\\\\|\\+",
      );
      command += " | sort " + sortOptions;
    }
    if (isTrue(profile.numRecs)) {
      // Security addendum item 6: integers, not string concatenation ("5" + 10 - 1 = 509).
      const headOptions = filterOptions("--lines=" + (intval(query.startRecNum) + intval(profile.numRecs) - 1));
      const tailOptions = filterOptions("--lines=" + String(profile.numRecs));
      command += " | head " + headOptions + " | tail " + tailOptions;
    }
  }
  if (config.isSSH && !isPresentation) command = wrapCommand(config, command);
  return command;
}
