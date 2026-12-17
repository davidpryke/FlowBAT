// Port of the constant tables and small helpers in lib/app.coffee.

/** share.intval: parseInt(value, 10) || 0 */
export function intval(value: unknown): number {
  return parseInt(String(value), 10) || 0;
}

export const MINUTE = 60 * 1000;
export const HOUR = 60 * MINUTE;
/**
 * share.day was referenced by server/cleanup.coffee but never defined in the
 * original code (so cleanup compared against an Invalid Date and never removed
 * anything). It is defined here so the cleanup jobs work as intended.
 */
export const DAY = 24 * HOUR;

export const DATETIME_FORMAT = "YYYY/MM/DD HH:mm:ss.SSS";

export const RWCUT_FIELDS = [
  "sIP",
  "dIP",
  "sPort",
  "dPort",
  "protocol",
  "packets",
  "bytes",
  "flags",
  "sTime",
  "duration",
  "eTime",
  "sensor",
  "class",
  "scc",
  "dcc",
  "initialFlags",
  "sessionFlags",
  "application",
  "type",
  "icmpTypeCode",
] as const;

export const RWSTATS_VALUES = ["Records", "Packets", "Bytes"] as const;

export const RWCOUNT_FIELDS = ["Date", "Records", "Bytes", "Packets"] as const;

export const RWCOUNT_LOAD_SCHEMES = [
  "",
  "bin-uniform",
  "start-spike",
  "end-spike",
  "middle-spike",
  "time-proportional",
  "maximum-volume",
  "minimum-volume",
] as const;

export const TUPLE_DIRECTIONS = ["", "both", "forward", "reverse"] as const;

export type OutputType = "rwcut" | "rwstats" | "rwcount";
export type ChartType = "BarChart" | "ColumnChart" | "PieChart" | "LineChart";

/** share.availableChartTypes */
export const AVAILABLE_CHART_TYPES: Readonly<Record<OutputType, readonly ChartType[]>> = {
  rwcut: [],
  rwstats: ["BarChart", "ColumnChart", "PieChart"],
  rwcount: ["LineChart"],
};

export type ChartFieldType = "number" | "datetime" | "string";

/** share.chartFieldTypes */
export const CHART_FIELD_TYPES: Readonly<Record<string, ChartFieldType>> = {
  sPort: "number",
  dPort: "number",
  protocol: "number",
  pro: "number",
  packets: "number",
  bytes: "number",
  sTime: "datetime",
  duration: "number",
  dur: "number",
  eTime: "datetime",
  Records: "number",
  Packets: "number",
  Bytes: "number",
  Date: "datetime",
  "cumul_%": "number",
};

/** share.startDateOffsets: offsets in minutes, as strings (they are stored in query.startDateOffset). */
export const START_DATE_OFFSETS: Readonly<Record<"Hour" | "Day" | "Week" | "Month", string>> = {
  Hour: (60).toString(),
  Day: (24 * 60).toString(),
  Week: (7 * 24 * 60).toString(),
  Month: (30 * 24 * 60).toString(),
};

/** share.queryTypes: values of rwfilter --type */
export const QUERY_TYPES = [
  "in",
  "out",
  "inweb",
  "outweb",
  "inicmp",
  "outicmp",
  "innull",
  "outnull",
  "int2int",
  "ext2ext",
  "other",
] as const;

/**
 * share.inputFields: query fields that feed rwfilter. Changing any of them makes
 * the cached .rwf stale (isInputStale = true), see hooks.ts.
 */
export const INPUT_FIELDS = [
  "interface",
  "cmd",
  "exclusionsCmd",
  "startDateEnabled",
  "startDate",
  "endDateEnabled",
  "endDate",
  "sensorEnabled",
  "sensor",
  "typesEnabled",
  "types",
  "daddressEnabled",
  "daddress",
  "saddressEnabled",
  "saddress",
  "anyAddressEnabled",
  "anyAddress",
  "dipSetEnabled",
  "dipSet",
  "sipSetEnabled",
  "sipSet",
  "anySetEnabled",
  "anySet",
  "tupleFileEnabled",
  "tupleFile",
  "tupleDirectionEnabled",
  "tupleDirection",
  "tupleDelimiterEnabled",
  "tupleDelimiter",
  "tupleFieldsEnabled",
  "tupleFields",
  "dportEnabled",
  "dport",
  "sportEnabled",
  "sport",
  "aportEnabled",
  "aport",
  "dccEnabled",
  "dcc",
  "sccEnabled",
  "scc",
  "protocolEnabled",
  "protocol",
  "flagsAllEnabled",
  "flagsAll",
  "activeTimeEnabled",
  "activeTime",
  "additionalParametersEnabled",
  "additionalParameters",
  "additionalExclusionsCmdEnabled",
  "additionalExclusionsCmd",
] as const;

/** share.parseResult: split SiLK --delimited output into rows of cells. */
export function splitResult(result: string): string[][] {
  return result.split("\n").map((row) => row.split("|"));
}
