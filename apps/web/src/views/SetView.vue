<script setup lang="ts">
// ipset / tuple: edit name, note and contents; Save sends them (the original editors
// had saveProperty disabled for sets, so saving was explicit).
import { computed, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { queryDisplayName, queryPath } from "@flowbat/core";
import { errorMessage } from "../api/client.js";
import SetFormFields from "../components/forms/SetFormFields.vue";
import { useDropdown } from "../lib/dropdown.js";
import { useQueriesStore } from "../stores/queries.js";
import { useIPSetsStore, useTuplesStore } from "../stores/sets.js";
import NotFoundView from "./NotFoundView.vue";

const props = defineProps<{ kind: "ipset" | "tuple" }>();
const route = useRoute();
const router = useRouter();
const queries = useQueriesStore();
const id = computed(() => String(route.params._id));
const store = props.kind === "ipset" ? useIPSetsStore() : useTuplesStore();
const doc = computed(() => store.get(id.value));
const draft = ref({ name: doc.value?.name ?? "", note: doc.value?.note ?? "", contents: doc.value?.contents ?? "" });
const saved = ref(false);
const created = computed(() => route.query.created === "1");
const error = ref("");
const menuRoot = ref<HTMLElement | null>(null);
const menu = useDropdown(menuRoot);
const label = props.kind === "ipset" ? "IP Set" : "Tuple file";

const usedBy = computed(() => {
  const field = props.kind === "ipset" ? ["sipSet", "dipSet", "anySet"] : ["tupleFile"];
  return queries.saved.filter((q) => field.some((f) => (q as unknown as Record<string, unknown>)[f] === id.value));
});

async function save(): Promise<void> {
  error.value = "";
  if (!draft.value.name.trim() || !draft.value.contents.trim()) {
    error.value = "Name and contents are required.";
    return;
  }
  try {
    await store.update(id.value, { name: draft.value.name.trim(), note: draft.value.note, contents: draft.value.contents });
    saved.value = true;
    setTimeout(() => (saved.value = false), 2000);
  } catch (e) {
    error.value = errorMessage(e);
  }
}

function confirmDelete(): void {
  menu.close();
  if (confirm(`Are you sure you want to delete this ${label}?`)) void router.push("/" + props.kind + "/" + id.value + "/remove");
}
</script>

<template>
  <div v-if="doc" class="container-fluid set-view" :class="kind" :data-testid="kind + '-page'">
    <div class="row">
      <div class="col-12">
        <form class="panel panel-default" novalidate @submit.prevent="save">
          <SetFormFields v-model="draft" :kind="kind">
            <template #nameAddon>
              <div ref="menuRoot" class="input-group-btn position-relative">
                <button class="btn btn-default dropdown-toggle" type="button" data-testid="set-menu" @click="menu.toggle()" />
                <ul class="dropdown-menu dropdown-menu-end" :class="{ show: menu.open.value }" style="right: 0; top: 100%">
                  <li>
                    <a class="dropdown-item" href="#" data-testid="delete-set" @click.prevent="confirmDelete">
                      <i class="fa-regular fa-trash-can" /> Delete this {{ label }}
                    </a>
                  </li>
                </ul>
              </div>
            </template>
            <template #footer>
              <button class="btn btn-primary" type="submit" data-testid="set-save">Save</button>
              <span v-if="saved" class="notice text-success" data-testid="set-saved">Successfully saved</span>
              <span v-else-if="created" class="notice text-success" data-testid="set-created">Successfully created</span>
              <span v-if="error" class="notice text-danger" data-testid="set-error">{{ error }}</span>
              <template v-if="usedBy.length">
                <hr />
                <h4>Queries using this {{ label }}</h4>
                <ul>
                  <li v-for="q in usedBy" :key="q._id">
                    <RouterLink :to="queryPath(q)">{{ queryDisplayName(q) }}</RouterLink>
                  </li>
                </ul>
              </template>
            </template>
          </SetFormFields>
        </form>
      </div>
    </div>
  </div>
  <NotFoundView v-else />
</template>
