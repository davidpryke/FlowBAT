// Chart data for the "chart" presentation, ported from
// client/templates/results/chart/chart.js.coffee (Google Charts -> Chart.js).
// The first column is the X axis (as a string); every other column is a series
// and must be numeric. rwstats percentage and cumulative columns are skipped.

import type { ChartCell, HeaderSpec } from "@flowbat/core";

export interface ChartSeries {
  field: string;
  label: string;
  data: (number | null)[];
  hidden: boolean;
}

export interface ChartModel {
  labels: string[];
  series: ChartSeries[];
}

/** nonNumberDataColumnSpec: the first non-numeric data column, if any. */
export function nonNumberColumn(header: readonly HeaderSpec[]): HeaderSpec | undefined {
  return header.slice(1).find((spec) => spec.chartType !== "number");
}

const skipped = (output: string, spec: HeaderSpec): boolean =>
  output === "rwstats" && (spec.isPercentage || spec.name === "cumul_%");

export function buildChartModel(
  query: { output: string; chartHiddenFields: readonly string[] },
  header: readonly HeaderSpec[],
  rows: readonly ChartCell[][],
  label: (field: string) => string,
  formatLabel: (cell: ChartCell) => string = (cell) => (cell instanceof Date ? cell.toISOString() : String(cell)),
): ChartModel {
  const columns = header.map((spec, index) => ({ spec, index })).filter(({ spec }) => !skipped(query.output, spec));
  const [xColumn, ...dataColumns] = columns;
  const labels = rows.map((row) => (xColumn ? formatLabel(row[xColumn.index] as ChartCell) : ""));
  const series = dataColumns.map(({ spec, index }) => ({
    field: spec.name,
    label: label(spec.name),
    data: rows.map((row) => {
      const v = row[index];
      return typeof v === "number" && Number.isFinite(v) ? v : null;
    }),
    hidden: query.chartHiddenFields.includes(spec.name),
  }));
  return { labels, series };
}

/** The legend click: hide a visible series ($addToSet) or show a hidden one ($pull). */
export function toggleSeriesModifier(field: string, hidden: boolean) {
  return hidden ? { $pull: { chartHiddenFields: field } } : { $addToSet: { chartHiddenFields: field } };
}
