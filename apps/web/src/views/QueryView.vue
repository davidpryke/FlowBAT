<script setup lang="ts">
import { computed } from "vue";
import { useRoute } from "vue-router";
import QueryResults from "../components/results/QueryResults.vue";
import { useQueriesStore } from "../stores/queries.js";
import NotFoundView from "./NotFoundView.vue";

const route = useRoute();
const queries = useQueriesStore();
const id = computed(() => String(route.params._id));
</script>

<template>
  <div v-if="queries.get(id)" class="container-fluid query">
    <div class="row">
      <div class="col-12"><QueryResults :id="id" /></div>
    </div>
  </div>
  <NotFoundView v-else />
</template>
