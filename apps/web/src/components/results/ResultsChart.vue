<script setup lang="ts">
// Port of client/templates/results/chart + client/charts.coffee on Chart.js.
// Google Charts' BarChart is horizontal bars, ColumnChart vertical bars.
// The value axis is logarithmic (vAxis.logScale); clicking a legend entry hides or
// shows the series and stores it in chartHiddenFields.
import { computed } from "vue";
import { Bar, Line, Pie } from "vue-chartjs";
import {
  ArcElement,
  BarElement,
  CategoryScale,
  Chart,
  Legend,
  LineElement,
  LinearScale,
  LogarithmicScale,
  PointElement,
  Tooltip,
} from "chart.js";
import type { ChartOptions, LegendItem } from "chart.js";
import type { ChartCell, HeaderSpec } from "@flowbat/core";
import type { QueryDto } from "@flowbat/core/api";
import { fieldLabel } from "../../i18n/index.js";
import { buildChartModel, nonNumberColumn, toggleSeriesModifier } from "../../lib/chart.js";
import { formatDate } from "../../lib/format.js";
import { useQueryActions } from "../../lib/useQueryActions.js";

Chart.register(
  ArcElement,
  BarElement,
  CategoryScale,
  Legend,
  LineElement,
  LinearScale,
  LogarithmicScale,
  PointElement,
  Tooltip,
);

const props = defineProps<{ query: QueryDto; header: HeaderSpec[]; rows: ChartCell[][] }>();
const actions = useQueryActions(props.query._id);

const PALETTE = ["#3366cc", "#dc3912", "#ff9900", "#109618", "#990099", "#0099c6", "#dd4477", "#66aa00", "#b82e2e"];

const badColumn = computed(() => nonNumberColumn(props.header));
const model = computed(() =>
  buildChartModel(props.query, props.header, props.rows, fieldLabel, (cell) =>
    cell instanceof Date ? formatDate(cell, "YYYY/MM/DD HH:mm:ss", props.query.isUTC) : String(cell),
  ),
);

const chartData = computed(() => {
  const m = model.value;
  if (props.query.chartType === "PieChart") {
    const first = m.series[0];
    return {
      labels: m.labels,
      datasets: first
        ? [{ label: first.label, data: first.data, backgroundColor: m.labels.map((_, i) => PALETTE[i % PALETTE.length]) }]
        : [],
    };
  }
  return {
    labels: m.labels,
    datasets: m.series.map((s, i) => ({
      label: s.label,
      data: s.data,
      hidden: s.hidden,
      backgroundColor: s.hidden ? "#CCCCCC" : PALETTE[i % PALETTE.length],
      borderColor: s.hidden ? "#CCCCCC" : PALETTE[i % PALETTE.length],
      tension: 0.4, // curveType: "function"
      pointRadius: 2,
    })),
  };
});

function onLegendClick(_e: unknown, item: LegendItem): void {
  const series = model.value.series[item.datasetIndex ?? -1];
  if (!series) return;
  void actions.update(toggleSeriesModifier(series.field, series.hidden));
}

const options = computed<ChartOptions<"bar" | "line" | "pie">>(() => {
  const type = props.query.chartType;
  const base = {
    responsive: true,
    maintainAspectRatio: false,
    animation: false as const,
    plugins: {
      legend: { position: "right" as const, ...(type === "PieChart" ? {} : { onClick: onLegendClick }) },
    },
  };
  if (type === "PieChart") return base;
  const valueAxis = { type: "logarithmic" as const };
  if (type === "BarChart") return { ...base, indexAxis: "y" as const, scales: { x: valueAxis } };
  return { ...base, scales: { y: valueAxis } };
});
</script>

<template>
  <div class="chart" :data-id="query._id" data-testid="results-chart">
    <div v-if="badColumn" class="panel-body">
      <div class="alert alert-danger" role="alert">
        <strong>Oh snap!</strong>
        <pre>
Can't build a chart using non-number data column ("{{ badColumn.name }}").

A chart is drawn using the same table you would normally see in its place.
The first column represents X axis. It can be anything: IP, datetime, number.
All other columns represent Y axis. They can only be numbers.
However, "{{ badColumn.name }}" column isn't a number.

To draw a chart, please remove this column from output.</pre
        >
      </div>
    </div>
    <div v-else class="chart-container" :style="{ height: (query.chartHeight || 400) + 'px' }" :data-chart-type="query.chartType">
      <Pie v-if="query.chartType === 'PieChart'" :data="chartData as never" :options="options as never" />
      <Line v-else-if="query.chartType === 'LineChart'" :data="chartData as never" :options="options as never" />
      <Bar v-else :data="chartData as never" :options="options as never" />
    </div>
  </div>
</template>
