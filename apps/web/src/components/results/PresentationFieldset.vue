<script setup lang="ts">
import { computed } from "vue";
import { availableChartTypes } from "@flowbat/core";
import type { QueryDto } from "@flowbat/core/api";
import { useQueryActions } from "../../lib/useQueryActions.js";

const props = defineProps<{ query: QueryDto }>();
const actions = useQueryActions(props.query._id);
const chartTypes = computed(() => availableChartTypes(props.query.output) ?? []);
const CHART_BUTTONS = [
  { value: "LineChart", label: "Line chart", icon: "fa-chart-line" },
  { value: "BarChart", label: "Bar chart", icon: "fa-chart-bar" },
  { value: "ColumnChart", label: "Column chart", icon: "fa-chart-column" },
  { value: "PieChart", label: "Pie chart", icon: "fa-chart-pie" },
] as const;
</script>

<template>
  <fieldset>
    <legend>Presentation</legend>
    <div class="row">
      <div class="col-6">
        <div class="btn-group">
          <button
            class="btn btn-default"
            :class="{ active: query.presentation === 'table' }"
            type="button"
            data-testid="presentation-table"
            @click="actions.setProperty('presentation', 'table')"
          >
            <i class="fa-solid fa-bars" /> Table
          </button>
          <button
            class="btn btn-default"
            :class="{ active: query.presentation === 'chart' }"
            type="button"
            data-testid="presentation-chart"
            @click="actions.setProperty('presentation', 'chart')"
          >
            <i class="fa-solid fa-chart-line" /> Chart
          </button>
        </div>
      </div>
    </div>
    <div v-if="query.presentation === 'chart' && chartTypes.length > 1" class="row mt-2">
      <div class="col-6">
        <div class="btn-group">
          <template v-for="b in CHART_BUTTONS" :key="b.value">
            <button
              v-if="chartTypes.includes(b.value)"
              class="btn btn-default"
              :class="{ active: query.chartType === b.value }"
              type="button"
              :data-testid="'chart-type-' + b.value"
              @click="actions.setProperty('chartType', b.value)"
            >
              <i class="fa-solid" :class="b.icon" /> {{ b.label }}
            </button>
          </template>
        </div>
      </div>
    </div>
  </fieldset>
</template>
