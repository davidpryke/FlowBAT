// Minimal replacement for the moment.js 2.7 calls used by the original code:
//   moment.utc()                                   -> now()
//   moment.utc(value, "YYYY/MM/DDTHH:mm:ss.SSS")   -> parseSilkDate(value)
//   m.format("YYYY/MM/DD:HH") etc.                 -> formatUtc(date, pattern)
// parseSilkDate reproduces moment 2.7's forgiving (non-strict) parser, including
// its handling of junk input (e.g. "not-a-date" -> 0000-01-01T00:00:00Z).

export const SILK_DATETIME_FORMAT = "YYYY/MM/DDTHH:mm:ss.SSS";

/** Current time; a function so tests (and the parity harness's frozen Date) control it. */
export function now(): Date {
  return new Date();
}

export interface ParsedDate {
  date: Date;
  /** moment's isValid(): at least one token parsed and no field overflowed. */
  isValid: boolean;
}

// Token regexps for the format "YYYY/MM/DDTHH:mm:ss.SSS" in moment 2.7 non-strict mode.
const TOKENS: { re: RegExp; key: "y" | "M" | "d" | "T" | "h" | "m" | "s" | "ms" }[] = [
  { re: /\d{1,4}/, key: "y" },
  { re: /\d\d?/, key: "M" },
  { re: /\d\d?/, key: "d" },
  { re: /T/i, key: "T" },
  { re: /\d\d?/, key: "h" },
  { re: /\d\d?/, key: "m" },
  { re: /\d\d?/, key: "s" },
  { re: /\d{1,3}/, key: "ms" },
];

/** moment's makeUTCDate: Date.UTC, then fix years < 1970 (Date.UTC maps 0-99 to 1900-1999). */
function makeUtcDate(y: number, mo: number, d: number, h: number, mi: number, s: number, ms: number): Date {
  const date = new Date(Date.UTC(y, mo, d, h, mi, s, ms));
  if (y < 1970) date.setUTCFullYear(y);
  return date;
}

export function parseSilkDateDetailed(value: string): ParsedDate {
  let rest = String(value ?? "");
  const parts: Partial<Record<(typeof TOKENS)[number]["key"], number>> = {};
  let parsedAny = false;
  for (const token of TOKENS) {
    const m = token.re.exec(rest);
    if (!m) continue;
    rest = rest.slice(m.index + m[0].length);
    if (token.key === "T") continue;
    parsedAny = true;
    parts[token.key] = token.key === "ms" ? Math.floor(Number("0." + m[0]) * 1000) : parseInt(m[0], 10);
  }
  const y = parts.y ?? 0;
  const M = (parts.M ?? 1) - 1;
  const d = parts.d ?? 1;
  const h = parts.h ?? 0;
  const mi = parts.m ?? 0;
  const s = parts.s ?? 0;
  const ms = parts.ms ?? 0;
  const date = makeUtcDate(y, M, d, h, mi, s, ms);
  const overflow =
    M < 0 ||
    M > 11 ||
    d < 1 ||
    d > daysInMonth(y, M) ||
    h > 24 ||
    (h === 24 && (mi !== 0 || s !== 0 || ms !== 0)) ||
    mi > 59 ||
    s > 59;
  return { date, isValid: parsedAny && !overflow };
}

/** moment.utc(value, "YYYY/MM/DDTHH:mm:ss.SSS").toDate() */
export function parseSilkDate(value: string): Date {
  return parseSilkDateDetailed(value).date;
}

function daysInMonth(year: number, month: number): number {
  return makeUtcDate(year, month + 1, 0, 0, 0, 0, 0).getUTCDate();
}

const pad = (n: number, width: number): string => {
  const sign = n < 0 ? "-" : "";
  return sign + String(Math.abs(n)).padStart(width, "0");
};

/**
 * Format a Date in UTC with the moment tokens the app uses:
 * YYYY, MM, DD, HH, mm, ss, SSS. Any other character is copied literally
 * (so "T", "/", ":" and "." work as separators).
 */
export function formatUtc(date: Date, pattern: string): string {
  if (Number.isNaN(date.getTime())) return "Invalid date";
  return pattern.replace(/YYYY|MM|DD|HH|mm|ss|SSS/g, (token) => {
    switch (token) {
      case "YYYY":
        return pad(date.getUTCFullYear(), 4);
      case "MM":
        return pad(date.getUTCMonth() + 1, 2);
      case "DD":
        return pad(date.getUTCDate(), 2);
      case "HH":
        return pad(date.getUTCHours(), 2);
      case "mm":
        return pad(date.getUTCMinutes(), 2);
      case "ss":
        return pad(date.getUTCSeconds(), 2);
      default:
        return pad(date.getUTCMilliseconds(), 3);
    }
  });
}

/** Reformat a SiLK timestamp; returns "Invalid date" like moment when the input does not parse. */
export function reformatSilkDate(value: string, pattern: string): string {
  const parsed = parseSilkDateDetailed(value);
  return parsed.isValid ? formatUtc(parsed.date, pattern) : "Invalid date";
}

export function addMilliseconds(date: Date, ms: number): Date {
  return new Date(date.getTime() + ms);
}
