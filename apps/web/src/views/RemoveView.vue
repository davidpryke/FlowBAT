<script setup lang="ts">
// removeQuery / removeIPSet / removeTuple route actions: delete, then go to "/".
import { onMounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { errorMessage } from "../api/client.js";
import LoadingView from "../components/layout/LoadingView.vue";
import { useQueriesStore } from "../stores/queries.js";
import { useIPSetsStore, useTuplesStore } from "../stores/sets.js";

const props = defineProps<{ kind: "query" | "ipset" | "tuple" }>();
const route = useRoute();
const router = useRouter();
const error = ref("");

onMounted(async () => {
  const id = String(route.params._id);
  try {
    if (props.kind === "query") await useQueriesStore().remove(id);
    else if (props.kind === "ipset") await useIPSetsStore().remove(id);
    else await useTuplesStore().remove(id);
    await router.replace("/");
  } catch (e) {
    error.value = errorMessage(e);
  }
});
</script>

<template>
  <div v-if="error" class="container alert alert-danger">{{ error }}</div>
  <LoadingView v-else />
</template>
