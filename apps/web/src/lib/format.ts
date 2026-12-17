// Cell formatting helpers from client/templates/results/table/table.js.coffee,
// client/templates/results/fields/time/time.js.coffee and the results clock.

import { DATETIME_FORMAT, SILK_DATETIME_FORMAT, formatUtc, parseSilkDateDetailed } from "@flowbat/core";
import { APPLICATION_NAMES, COUNTRY_NAMES, PROTOCOL_NAMES } from "./names.js";

export const protocolName = (value: string): string => PROTOCOL_NAMES[value] ?? value;
export const applicationName = (value: string): string => APPLICATION_NAMES[value] ?? value;
export const countryName = (value: string): string => COUNTRY_NAMES[value] ?? value;

const UNITS = ["kB", "MB", "GB", "TB", "PB", "EB", "ZB", "YB"];

/** The bytecalc helper: 1000-based units with two decimals; "N B" otherwise. */
export function byteCalc(raw: string | number): string {
  const value = Number(raw);
  let limit = 1000;
  for (const unit of UNITS) {
    if (value > limit && value < limit * 1000) return (value / limit).toFixed(2) + " " + unit;
    limit *= 1000;
  }
  return String(raw) + " B";
}

/** "+0100" style offset of a Date in the browser's time zone (moment "ZZ"). */
export function zoneOffset(date: Date): string {
  const minutes = -date.getTimezoneOffset();
  const sign = minutes >= 0 ? "+" : "-";
  const abs = Math.abs(minutes);
  return sign + String(Math.floor(abs / 60)).padStart(2, "0") + String(abs % 60).padStart(2, "0");
}

/** Format a Date in UTC or in the browser's local time with a moment-style pattern. */
export function formatDate(date: Date, pattern: string, isUTC: boolean): string {
  if (isUTC) return formatUtc(date, pattern);
  const shifted = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return formatUtc(shifted, pattern);
}

/** The `time` template: a SiLK timestamp shown in UTC, or in local time with its offset. */
export function formatSilkTime(value: string, isUTC: boolean): string {
  const parsed = parseSilkDateDetailed(value.trim());
  if (!parsed.isValid) return value;
  if (isUTC) return formatUtc(parsed.date, DATETIME_FORMAT);
  return formatDate(parsed.date, DATETIME_FORMAT, false) + " " + zoneOffset(parsed.date);
}

/** The results header clock ("UTC: 2026/12/17 10:00"). */
export const formatClock = (now: Date, isUTC: boolean): string => formatDate(now, "YYYY/MM/DD HH:mm", isUTC);

export { SILK_DATETIME_FORMAT };

/** Display value of a table cell, by column (the big if/else in table.html.jade). */
export function formatCell(field: string, value: string, opts: { isUTC: boolean; presentation: string }): string {
  switch (field.trim()) {
    case "sTime":
    case "eTime":
    case "Date":
      return formatSilkTime(value, opts.isUTC);
    case "protocol":
      return protocolName(value.trim());
    case "application":
      return applicationName(value.trim());
    case "scc":
    case "dcc":
      return countryName(value.trim());
    case "bytes":
      return byteCalc(value.trim());
    case "Bytes":
      return opts.presentation === "chart" ? "" : byteCalc(value.trim());
    default:
      return value;
  }
}

/** executingIntervalString in controlsForTheHeartOfTheSun. */
export function executingIntervalString(executingInterval: number): string {
  if (!executingInterval) return "";
  const minutes = Math.ceil(executingInterval / 60_000);
  return minutes === 1 ? "each minute" : "each " + minutes + " minutes";
}
