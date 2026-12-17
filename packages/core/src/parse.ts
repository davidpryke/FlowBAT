// Port of the share.Query constructor's result parsing (lib/transformations.coffee).

import { CHART_FIELD_TYPES, RWCOUNT_FIELDS, splitResult } from "./constants.js";
import { parseSilkDate } from "./dates.js";

export interface HeaderSpec {
  /** Raw column title from SiLK, e.g. "   sIP" or "%Records". Used as the field key. */
  _id: string;
  /** Trimmed title without the "%" prefix and "-D..." distinct suffix. */
  name: string;
  isDistinct: boolean;
  isPercentage: boolean;
  chartType: "number" | "datetime" | "string";
}

/** A table cell. `queryId` lets pivoting find the query the cell came from. */
export interface TableCell {
  _id: string;
  value: string;
  queryId: string;
}

export type ChartCell = number | Date | string;

export interface ParsedResult<Row> {
  header: HeaderSpec[];
  rows: Row[];
}

export interface ParseInput {
  _id: string;
  output?: string;
  presentation?: string;
  result?: string | null;
  /** rwcount chart: only these columns are kept in each row (the header keeps all). */
  rwcountFields?: string[];
}

/** Table presentation: rows of {_id, value, queryId}. */
export function parseTableResult(query: ParseInput): ParsedResult<TableCell[]> {
  return parseResult({ ...query, presentation: "table" }) as ParsedResult<TableCell[]>;
}

/** Chart presentation: rows of raw values (numbers, Dates, strings). */
export function parseChartResult(query: ParseInput): ParsedResult<ChartCell[]> {
  return parseResult({ ...query, presentation: "chart" }) as ParsedResult<ChartCell[]>;
}

/**
 * Split SiLK --delimited output into a header and rows. rwstats output loses its
 * two banner lines; rwcount output (run with --no-titles) gets RWCOUNT_FIELDS as
 * its header. Table rows are lists of {_id, value, queryId}; chart rows are lists
 * of raw values (numbers via parseFloat, Dates for datetime columns).
 * Throws, like the original, if a row has more cells than the header.
 */
export function parseResult(query: ParseInput): ParsedResult<TableCell[]> | ParsedResult<ChartCell[]> {
  const header: HeaderSpec[] = [];
  if (!query.result) return { header, rows: [] };

  const parsed: string[][] = splitResult(query.result);
  if (query.output === "rwstats") {
    // shift-shift outta here, you redundant rows
    parsed.shift();
    parsed.shift();
  }
  if (query.output === "rwcount") parsed.unshift([...RWCOUNT_FIELDS]);
  const rawHeader = parsed.shift();
  if (rawHeader === undefined) throw new TypeError("result has no header row");

  for (const raw of rawHeader) {
    const spec: HeaderSpec = {
      _id: raw,
      name: raw.trim(),
      isDistinct: false,
      isPercentage: false,
      chartType: "string",
    };
    if (spec.name.indexOf("%") === 0) {
      spec.isPercentage = true;
      spec.name = spec.name.substr(1);
    }
    const distinctRegex = /-D.*$/i;
    if (distinctRegex.test(spec.name)) {
      spec.isDistinct = true;
      spec.name = spec.name.replace(distinctRegex, "");
    }
    spec.chartType = spec.isDistinct ? "number" : (CHART_FIELD_TYPES[spec.name] ?? "string");
    header.push(spec);
  }

  const specAt = (index: number): HeaderSpec => {
    const spec = header[index];
    // The original read `spec.name` / `spec._id` of undefined here and threw a TypeError.
    if (!spec) throw new TypeError(`row has more cells than the header (${header.length})`);
    return spec;
  };

  if (query.presentation === "chart") {
    const rows: ChartCell[][] = [];
    const rwcountFields = query.rwcountFields ?? [];
    for (const parsedRow of parsed) {
      const row: ChartCell[] = [];
      parsedRow.forEach((parsedValue, index) => {
        const spec = specAt(index);
        if (query.output === "rwcount" && !rwcountFields.includes(spec.name)) return;
        switch (spec.chartType) {
          case "number":
            row.push(parseFloat(parsedValue));
            break;
          case "datetime":
            row.push(parseSilkDate(parsedValue));
            break;
          default:
            row.push(parsedValue);
        }
      });
      rows.push(row);
    }
    return { header, rows };
  }

  const rows: TableCell[][] = [];
  for (const parsedRow of parsed) {
    rows.push(parsedRow.map((value, index) => ({ _id: specAt(index)._id, value, queryId: query._id })));
  }
  return { header, rows };
}
