<script setup lang="ts">
// The createQuery route action: insert {isQuick} and go to the new query.
import { onMounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { errorMessage } from "../api/client.js";
import LoadingView from "../components/layout/LoadingView.vue";
import { useQueriesStore } from "../stores/queries.js";

const route = useRoute();
const router = useRouter();
const queries = useQueriesStore();
const error = ref("");

onMounted(async () => {
  try {
    const q = await queries.create({ isQuick: Boolean(route.params.isQuick) });
    await router.replace("/query/" + q._id);
  } catch (e) {
    error.value = errorMessage(e);
  }
});
</script>

<template>
  <div v-if="error" class="container alert alert-danger">{{ error }}</div>
  <LoadingView v-else />
</template>
