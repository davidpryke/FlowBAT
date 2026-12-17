// Port of client/pivoting.coffee: clicking a result cell adds it to the query.
// Returns the `$set` to PATCH; the browser sends it to /api/queries/:id.

import { reformatSilkDate, parseSilkDateDetailed, formatUtc, SILK_DATETIME_FORMAT } from "./dates.js";
import type { QueryDoc } from "./types.js";

/** Result field -> builder property (share.Pivoting.fields2properties). */
export const PIVOT_FIELDS_TO_PROPERTIES: Readonly<Record<string, string>> = {
  sIP: "saddress",
  dIP: "daddress",
  aIP: "anyAddress", // proxy
  sPort: "sport",
  dPort: "dport",
  aPort: "aport", // proxy
  protocol: "protocol",
  flags: "flagsAll",
  sTime: "startDate",
  eTime: "endDate",
  aTime: "activeTime", // auxiliary
  sensor: "sensor",
  scc: "scc",
  dcc: "dcc",
  // The original mapped "type" to a non-existent "type" property, which the
  // server's update check rejected; the query field is "types".
  type: "types",
};

/** Result field -> rwfilter option (share.Pivoting.fields2options). */
export const PIVOT_FIELDS_TO_OPTIONS: Readonly<Record<string, string>> = {
  sIP: "saddress",
  dIP: "daddress",
  aIP: "any-address",
  sPort: "sport",
  dPort: "dport",
  aPort: "aport",
  protocol: "protocol",
  pro: "protocol",
  packets: "packets",
  bytes: "bytes",
  flags: "flags-all",
  duration: "duration",
  dur: "duration",
  sTime: "start-date",
  eTime: "end-date",
  aTime: "active-time",
  sensor: "sensor",
  sen: "sensor",
  class: "class",
  scc: "scc",
  dcc: "dcc",
  initialFlags: "flags-initial",
  sessionFlags: "flags-session",
  application: "application",
  type: "type",
  "sTime+msec": "start-date",
  "eTime+msec": "end-date",
  "dur+msec": "duration",
  iType: "icmp-type",
  iCode: "icmp-code",
};

/** share.Pivoting.replace: set `--option=value` in a command line, replacing an existing one. */
export function replaceOption(cmd: string, option: string | undefined, value: string): string {
  const regexp = new RegExp("--" + String(option) + "=[^\\s]+", "i");
  const replacement = "--" + String(option) + "=" + value;
  return regexp.test(cmd) ? cmd.replace(regexp, () => replacement) : cmd + " " + replacement;
}

/** share.Pivoting.execute(query, field, value) without the side effect: returns the $set. */
export function pivotSet(
  query: Pick<QueryDoc, "interface" | "cmd" | "additionalParameters">,
  field: string,
  rawValue: string,
): Record<string, unknown> {
  let value: string | string[] = rawValue;
  switch (field) {
    case "flags":
    case "initialFlags":
    case "sessionFlags":
      value = rawValue + "/" + rawValue;
      break;
    case "sTime":
    case "eTime":
      value = reformatSilkDate(rawValue, "YYYY/MM/DD:HH");
      break;
    case "type":
    case "scc":
    case "dcc":
      value = [rawValue];
      break;
  }
  const $set: Record<string, unknown> = {};
  if (query.interface === "builder") {
    let property = PIVOT_FIELDS_TO_PROPERTIES[field];
    if (!property) {
      property = "additionalParameters";
      value = replaceOption(query.additionalParameters ?? "", PIVOT_FIELDS_TO_OPTIONS[field], String(value));
    }
    $set[property + "Enabled"] = true;
    $set[property] = value;
  } else {
    $set.cmd = replaceOption(query.cmd ?? "", PIVOT_FIELDS_TO_OPTIONS[field], String(value));
  }
  return $set;
}

/**
 * "click .add-to-query-as-before-after-time": pivot on a time window of
 * +-spreadMs around a timestamp. Returns the three successive $sets the original
 * applied (sTime, eTime, aTime); apply them in order, each to the updated query.
 */
export function timeWindowPivots(value: string, spreadMs: number): { field: string; value: string }[] {
  const parsed = parseSilkDateDetailed(value);
  const fmt = (d: Date): string => (parsed.isValid ? formatUtc(d, SILK_DATETIME_FORMAT) : "Invalid date");
  const s = fmt(new Date(parsed.date.getTime() - spreadMs));
  const e = fmt(new Date(parsed.date.getTime() + spreadMs));
  return [
    { field: "sTime", value: s },
    { field: "eTime", value: e },
    { field: "aTime", value: s + "-" + e },
  ];
}
