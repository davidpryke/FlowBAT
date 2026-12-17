<script setup lang="ts">
// ipsetCreate / tupleCreate: a form; "Create" inserts and opens the new object.
import { ref } from "vue";
import { useRouter } from "vue-router";
import { errorMessage } from "../api/client.js";
import SetFormFields from "../components/forms/SetFormFields.vue";
import { useIPSetsStore, useTuplesStore } from "../stores/sets.js";

const props = defineProps<{ kind: "ipset" | "tuple" }>();
const router = useRouter();
const draft = ref({ name: "", note: "", contents: "" });
const error = ref("");

async function create(): Promise<void> {
  error.value = "";
  if (!draft.value.name.trim() || !draft.value.contents.trim()) {
    error.value = "Name and contents are required.";
    return;
  }
  try {
    const store = props.kind === "ipset" ? useIPSetsStore() : useTuplesStore();
    const doc = await store.create({ name: draft.value.name.trim(), note: draft.value.note, contents: draft.value.contents });
    await router.push({ path: "/" + props.kind + "/" + doc._id, query: { created: "1" } });
  } catch (e) {
    error.value = errorMessage(e);
  }
}
</script>

<template>
  <div class="container-fluid set-create" :class="kind + '-create'" :data-testid="kind + '-create'">
    <div class="row">
      <div class="col-12">
        <form class="panel panel-default" novalidate @submit.prevent="create">
          <SetFormFields v-model="draft" :kind="kind">
            <template #footer>
              <button class="btn btn-primary" type="submit" data-testid="set-create">Create</button>
              <span v-if="error" class="notice text-danger" data-testid="set-error">{{ error }}</span>
            </template>
          </SetFormFields>
        </form>
      </div>
    </div>
  </div>
</template>
