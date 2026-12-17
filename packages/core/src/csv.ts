// CSV export, ported from the "click .download-csv" handler in
// client/templates/results/results.js.coffee and client/compatibility/csv.js.
// The server returns the raw SiLK output (POST /api/queries/:id/csv); the browser
// builds the file with this function so the column titles can be translated.

import { parseTableResult } from "./parse.js";
import type { HeaderSpec } from "./parse.js";

/**
 * toCSV(values) as the original called it: every value wrapped in double quotes,
 * embedded quotes escaped as \" (csv.js's quirky backslash escape), comma-separated.
 */
export function toCsvRow(values: readonly (string | null | undefined)[]): string {
  return values
    .map((v) => '"' + (v === null || v === undefined ? "" : String(v).split('"').join('\\"')) + '"')
    .join(",");
}

/** Column title: "% " prefix for percentages, " (distinct)" suffix for distinct counts. */
export function csvHeaderTitle(spec: HeaderSpec, label: (fieldName: string) => string): string {
  return (spec.isPercentage ? "% " : "") + label(spec.name) + (spec.isDistinct ? " (distinct)" : "");
}

/**
 * Build the export.csv text. `label` maps a field name to its display title
 * (the original used i18n.t("rwcut.fields." + name)). The header row is NOT
 * quoted (the original joined the header array with Array#toString).
 */
export function buildCsv(output: string, result: string, label: (fieldName: string) => string = (n) => n): string {
  if (!result) return "";
  const parsed = parseTableResult({ _id: "", output, result });
  const lines = [parsed.header.map((spec) => csvHeaderTitle(spec, label)).join(",")];
  for (const row of parsed.rows) lines.push(toCsvRow(row.map((cell) => cell.value)));
  return lines.join("\n");
}
