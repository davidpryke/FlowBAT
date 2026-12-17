<script setup lang="ts">
// The "Final query" panel. The commands come from GET /api/queries/:id/preview
// (built on the server from the admin-only config), re-fetched after each change.
import { onBeforeUnmount, ref, watch } from "vue";
import type { QueryDto } from "@flowbat/core/api";
import { errorMessage } from "../../api/client.js";
import { useQueriesStore } from "../../stores/queries.js";

const props = defineProps<{ query: QueryDto }>();
const store = useQueriesStore();
const preview = ref<{ inputCommand: string | null; outputCommand: string | null } | null>(null);
const error = ref("");
let timer: ReturnType<typeof setTimeout> | null = null;
let seq = 0;

async function load(): Promise<void> {
  const mine = ++seq;
  try {
    const p = await store.preview(props.query._id);
    if (mine === seq) {
      preview.value = p;
      error.value = "";
    }
  } catch (e) {
    if (mine === seq) error.value = errorMessage(e);
  }
}

watch(
  () => props.query.updatedAt,
  () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(load, 300);
  },
  { immediate: true },
);
onBeforeUnmount(() => {
  if (timer) clearTimeout(timer);
});
</script>

<template>
  <fieldset data-testid="final-query">
    <legend>Final query</legend>
    <div class="row">
      <div class="col-12">
        <template v-if="preview && preview.inputCommand">
          <code class="query-display" data-testid="final-input-command">$ {{ preview.inputCommand }}</code>
          <code class="query-display" data-testid="final-output-command">$ {{ preview.outputCommand }}</code>
        </template>
        <code v-else-if="preview" class="query-display"><em>Please set some options to build the query</em></code>
        <code v-else-if="error" class="query-display text-danger">{{ error }}</code>
      </div>
    </div>
  </fieldset>
</template>
