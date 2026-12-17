<script setup lang="ts">
import type { QueryDto } from "@flowbat/core/api";
import { useQueryActions } from "../../lib/useQueryActions.js";

const props = defineProps<{ query: QueryDto }>();
const actions = useQueryActions(props.query._id);
const outputs = [
  { value: "rwcut", label: "Records", icon: "fa-list" },
  { value: "rwstats", label: "Stats", icon: "fa-calculator" },
  { value: "rwcount", label: "Count", icon: "fa-arrow-down-1-9" },
] as const;
</script>

<template>
  <div class="btn-group" role="group">
    <button
      v-for="o in outputs"
      :key="o.value"
      class="btn btn-default"
      :class="{ active: query.output === o.value }"
      type="button"
      :data-testid="'output-' + o.value"
      @click="actions.setProperty('output', o.value)"
    >
      <i class="fa-solid" :class="o.icon" /> {{ o.label }}
    </button>
  </div>
</template>
