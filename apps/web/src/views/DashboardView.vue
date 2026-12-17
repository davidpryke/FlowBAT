<script setup lang="ts">
// Port of client/templates/dashboard.
import { computed, ref } from "vue";
import { useRouter } from "vue-router";
import { queryDisplayName } from "@flowbat/core";
import { errorMessage } from "../api/client.js";
import AutocompleteInput from "../components/editors/AutocompleteInput.vue";
import QueryResults from "../components/results/QueryResults.vue";
import { RWFILTER_SOURCE } from "../lib/autocomplete.js";
import { useDropdown } from "../lib/dropdown.js";
import { useQueriesStore } from "../stores/queries.js";
import { useSessionStore } from "../stores/session.js";

const session = useSessionStore();
const queries = useQueriesStore();
const router = useRouter();
const quick = ref("");
const exclusions = ref("");
const error = ref("");
const quickInput = ref<InstanceType<typeof AutocompleteInput> | null>(null);
const menuRoot = ref<HTMLElement | null>(null);
const menu = useDropdown(menuRoot);

const dashboardIds = computed(() => session.user?.profile.dashboardQueryIds ?? []);
const onDashboard = computed(() =>
  dashboardIds.value.map((id) => queries.get(id)).filter((q) => q && !q.isQuick) as NonNullable<
    ReturnType<typeof queries.get>
  >[],
);
const notOnDashboard = computed(() => queries.saved.filter((q) => !dashboardIds.value.includes(q._id)));

async function submitQuick(): Promise<void> {
  const cmd = quick.value.trim();
  if (!cmd) {
    quickInput.value?.focus();
    return;
  }
  try {
    const q = await queries.create({ isQuick: true, interface: "cmd", cmd, exclusionsCmd: exclusions.value.trim() });
    await queries.execute(q._id);
    await router.push("/query/" + q._id);
  } catch (e) {
    error.value = errorMessage(e);
  }
}

async function add(id: string): Promise<void> {
  menu.close();
  await session.addToDashboard(id);
}

async function insertQuery(): Promise<void> {
  menu.close();
  const q = await queries.create({});
  await session.addToDashboard(q._id);
}
</script>

<template>
  <div class="container-fluid dashboard" data-testid="dashboard">
    <div class="row">
      <div class="col-12">
        <form class="quick-query-form panel" @submit.prevent="submitQuick">
          <div class="panel-heading">
            <div class="input-group mb-2">
              <button class="btn btn-default equiwidth" type="submit" data-testid="quick-execute">
                <i class="fa-solid fa-fw fa-magnifying-glass" /> Execute
              </button>
              <AutocompleteInput
                ref="quickInput"
                v-model="quick"
                :source="RWFILTER_SOURCE"
                class="quick-query"
                name="query"
                placeholder="Quick query"
                data-testid="quick-query"
                @enter="submitQuick"
              />
            </div>
            <div class="input-group exclusion">
              <span class="input-group-text equiwidth">Exclusions</span>
              <AutocompleteInput
                v-model="exclusions"
                :source="RWFILTER_SOURCE"
                placeholder='Use "OR" to separate exclusions, for example: --type=7 OR --dport=80'
                data-testid="quick-exclusions"
                @enter="submitQuick"
              />
            </div>
            <div v-if="error" class="text-danger mt-2">{{ error }}</div>
          </div>
        </form>
        <QueryResults v-for="q in onDashboard" :id="q._id" :key="q._id" is-dashboard />
        <div class="panel">
          <div class="panel-body">
            <div ref="menuRoot" class="btn-group">
              <button class="btn btn-default btn-xs dropdown-toggle" type="button" data-testid="add-to-dashboard" @click="menu.toggle()">
                <i class="fa-solid fa-fw fa-plus" /> Add query to dashboard
              </button>
              <ul class="dropdown-menu" :class="{ show: menu.open.value }" role="menu" style="top: 100%">
                <li><a class="dropdown-item insert-query" href="#" data-testid="insert-query" @click.prevent="insertQuery">Add new query</a></li>
                <li v-if="notOnDashboard.length"><hr class="dropdown-divider" /></li>
                <li v-for="q in notOnDashboard" :key="q._id">
                  <a class="dropdown-item add-query" href="#" :data-testid="'add-query-' + q._id" @click.prevent="add(q._id)">{{
                    queryDisplayName(q)
                  }}</a>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
