<script setup lang="ts">
// Port of queryList: saved queries with their commands (GET /api/queries/:id/preview).
import { ref, watch } from "vue";
import { queryDisplayName, queryPath } from "@flowbat/core";
import { useQueriesStore } from "../stores/queries.js";

const queries = useQueriesStore();
const previews = ref<Record<string, { inputCommand: string | null; outputCommand: string | null }>>({});

watch(
  () => queries.saved.map((q) => q._id + q.updatedAt).join(),
  () => {
    for (const q of queries.saved) {
      queries.preview(q._id).then(
        (p) => (previews.value = { ...previews.value, [q._id]: p }),
        () => undefined,
      );
    }
  },
  { immediate: true },
);
</script>

<template>
  <div class="container-fluid query-list object-list" data-testid="query-list">
    <div class="row">
      <div class="col-12 col-md-6">
        <div class="panel panel-default panel-alt widget-messaging">
          <div v-if="queries.saved.length" class="panel-body">
            <ul>
              <li v-for="q in queries.saved" :key="q._id">
                <RouterLink :to="queryPath(q)" :data-testid="'query-link-' + q._id">
                  <h4 class="sender">{{ queryDisplayName(q) }}</h4>
                  <template v-if="previews[q._id]?.inputCommand">
                    <code class="query-display">$ {{ previews[q._id]?.inputCommand }}</code>
                    <code class="query-display">$ {{ previews[q._id]?.outputCommand }}</code>
                  </template>
                  <code v-else-if="previews[q._id]" class="query-display">No parameters specified</code>
                </RouterLink>
              </li>
            </ul>
          </div>
          <div class="panel-footer">
            <RouterLink class="btn btn-primary" to="/query/create" data-testid="create-query"
              ><i class="fa-solid fa-plus" /> Create query</RouterLink
            >
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
