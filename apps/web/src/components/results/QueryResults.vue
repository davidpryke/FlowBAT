<script setup lang="ts">
// Port of client/templates/results (results.html.jade / results.js.coffee).
import { computed, ref } from "vue";
import { useRouter } from "vue-router";
import { NUM_RECS_OPTIONS, buildCsv, parseChartResult, parseTableResult, queryDisplayName, queryPath } from "@flowbat/core";
import { errorMessage } from "../../api/client.js";
import { fieldLabel } from "../../i18n/index.js";
import { downloadText, downloadUrl } from "../../lib/download.js";
import { formatClock } from "../../lib/format.js";
import { useNow } from "../../lib/useNow.js";
import { useQueryActions } from "../../lib/useQueryActions.js";
import { useQueriesStore } from "../../stores/queries.js";
import { useSessionStore } from "../../stores/session.js";
import EditorInput from "../editors/EditorInput.vue";
import { useDropdown } from "../../lib/dropdown.js";
import BuilderFieldsets from "./BuilderFieldsets.vue";
import CmdFieldsets from "./CmdFieldsets.vue";
import FieldCheckboxes from "./FieldCheckboxes.vue";
import ResultsChart from "./ResultsChart.vue";
import ResultsControls from "./ResultsControls.vue";
import ResultsTable from "./ResultsTable.vue";

const props = withDefaults(defineProps<{ id: string; isDashboard?: boolean }>(), { isDashboard: false });
const store = useQueriesStore();
const session = useSessionStore();
const router = useRouter();
const actions = useQueryActions(props.id);
const now = useNow();

const query = computed(() => store.get(props.id));
const numRecs = computed(() => session.user?.profile.numRecs ?? 10);
const menuRoot = ref<HTMLElement | null>(null);
const menu = useDropdown(menuRoot);
const csvLoading = ref(false);
const rwfLoading = ref(false);

const parsed = computed(() => {
  const q = query.value;
  if (!q || !q.result) return { table: null, chart: null, parseError: "" };
  try {
    if (q.presentation === "chart") return { table: null, chart: parseChartResult(q), parseError: "" };
    return { table: parseTableResult(q), chart: null, parseError: "" };
  } catch (e) {
    return { table: null, chart: null, parseError: errorMessage(e) };
  }
});

const shownError = computed(() => {
  const q = query.value;
  if (!q) return "";
  return actions.actionError.value || (!q.isOutputStale ? q.error : "") || parsed.value.parseError;
});

const rowCount = computed(() => parsed.value.table?.rows.length ?? 0);

function changePage(direction: -1 | 1): void {
  const q = query.value;
  if (!q || q.isOutputStale) return;
  const startRecNum = Math.max(1, q.startRecNum + direction * numRecs.value);
  if (direction < 0 && q.startRecNum <= 1) return;
  if (direction > 0 && !rowCount.value) return;
  void actions.setProperty("startRecNum", startRecNum);
}

async function changeNumRecs(event: Event): Promise<void> {
  const value = parseInt((event.target as HTMLSelectElement).value, 10) || 10;
  try {
    await session.updateProfile({ numRecs: value });
    await actions.setProperty("isOutputStale", true);
  } catch (e) {
    actions.actionError.value = errorMessage(e);
  }
}

async function downloadCsv(): Promise<void> {
  const q = query.value;
  if (!q || csvLoading.value) return;
  csvLoading.value = true;
  try {
    const { output, result } = await store.csv(q._id);
    if (result) downloadText(buildCsv(output, result, fieldLabel), "export.csv");
  } catch (e) {
    actions.actionError.value = errorMessage(e);
  } finally {
    csvLoading.value = false;
  }
}

async function downloadRwf(): Promise<void> {
  const q = query.value;
  if (!q || rwfLoading.value) return;
  rwfLoading.value = true;
  try {
    const { token, url } = await store.rwfToken(q._id);
    downloadUrl(url, token + ".rwf");
  } catch (e) {
    actions.actionError.value = errorMessage(e);
  } finally {
    rwfLoading.value = false;
  }
}

async function removeFromDashboard(): Promise<void> {
  await session.removeFromDashboard(props.id);
}

function confirmDelete(): void {
  menu.close();
  if (confirm("Are you sure you want to delete this query?")) void router.push("/query/" + props.id + "/remove");
}
</script>

<template>
  <div
    v-if="query"
    class="results panel panel-default"
    :class="{ 'is-simple': isDashboard }"
    :data-testid="isDashboard ? 'dashboard-query-' + query._id : 'results'"
  >
    <div class="panel-heading">
      <form class="options-form" @submit.prevent="actions.execute()">
        <template v-if="!query.isQuick">
          <h3 v-if="isDashboard" class="panel-title">
            <RouterLink :to="queryPath(query)" data-testid="dashboard-query-link">{{ queryDisplayName(query) }}</RouterLink>
            &nbsp;
            <a
              href="#"
              title="Remove query from dashboard (but keep in system)"
              data-testid="remove-from-dashboard"
              @click.prevent="removeFromDashboard"
              ><i class="fa-solid fa-xmark text-muted"
            /></a>
          </h3>
          <div v-else class="form-group">
            <div ref="menuRoot" class="input-group">
              <EditorInput
                :value="query.name"
                placeholder="Query name"
                data-testid="q-name"
                @save="(v: string) => actions.setProperty('name', v)"
              />
              <button class="btn btn-default dropdown-toggle" type="button" data-testid="query-menu" @click="menu.toggle()" />
              <ul class="dropdown-menu dropdown-menu-end" :class="{ show: menu.open.value }" style="right: 0; top: 100%">
                <li>
                  <a class="dropdown-item" href="#" data-testid="delete-query" @click.prevent="confirmDelete">
                    <i class="fa-regular fa-trash-can" /> Delete this query
                  </a>
                </li>
              </ul>
            </div>
          </div>
        </template>
        <div class="results-buttons d-flex justify-content-between flex-wrap">
          <ResultsControls :query="query" :is-dashboard="isDashboard" />
          <div class="btn-group">
            <button
              class="toggle-is-utc btn btn-default"
              :class="{ 'btn-xs': isDashboard }"
              type="button"
              data-testid="toggle-utc"
              @click="actions.setProperty('isUTC', !query.isUTC)"
            >
              <i class="fa-regular fa-fw fa-clock" />
              {{ query.isUTC ? "UTC:" : "Local:" }} {{ formatClock(now, query.isUTC) }}
            </button>
          </div>
        </div>
        <template v-if="!isDashboard">
          <CmdFieldsets v-if="query.interface === 'cmd'" :query="query" />
          <template v-else>
            <BuilderFieldsets :query="query" />
            <div class="secondary-controls">
              <ResultsControls :query="query" secondary />
            </div>
          </template>
        </template>
      </form>
    </div>

    <div v-if="shownError" class="panel-body">
      <div class="alert alert-danger" role="alert" data-testid="query-error">
        <strong>Oh snap!</strong>
        <pre>{{ shownError }}</pre>
      </div>
    </div>

    <template v-if="query.result">
      <div v-if="query.presentation === 'table' && parsed.table" class="results-scroller">
        <ResultsTable :query="query" :header="parsed.table.header" :rows="parsed.table.rows" />
      </div>
      <ResultsChart
        v-else-if="query.presentation === 'chart' && !query.isOutputStale && parsed.chart"
        :query="query"
        :header="parsed.chart.header"
        :rows="parsed.chart.rows"
      />
      <div class="panel-body">
        <ul v-if="query.presentation === 'table' && (query.output === 'rwcut' || query.output === 'rwcount')" class="pager">
          <li :class="{ disabled: query.startRecNum <= 1 || query.isOutputStale }">
            <a href="#" data-testid="page-prev" @click.prevent="changePage(-1)"
              ><i class="fa-solid fa-angle-left" /> Previous</a
            >
          </li>
          <li>
            <select class="num-recs form-select" data-testid="num-recs" :value="numRecs" @change="changeNumRecs">
              <option v-for="n in NUM_RECS_OPTIONS" :key="n" :value="n">{{ n }} per page</option>
            </select>
          </li>
          <li :class="{ disabled: !rowCount || query.isOutputStale }">
            <a href="#" data-testid="page-next" @click.prevent="changePage(1)">Next <i class="fa-solid fa-angle-right" /></a>
          </li>
        </ul>
        <template v-if="!isDashboard">
          <div v-if="query.presentation === 'chart'" class="row justify-content-center mt-3">
            <div class="col-4">
              <div class="input-group">
                <span class="input-group-text">Chart height:</span>
                <EditorInput
                  :value="query.chartHeight"
                  data-testid="q-chartHeight"
                  @save="(v: string) => actions.setNumber('chartHeight', v)"
                />
                <span class="input-group-text">px</span>
              </div>
            </div>
          </div>
          <div class="extras mt-3">
            <a class="download-csv" href="#" data-testid="download-csv" @click.prevent="downloadCsv">
              <i v-if="csvLoading" class="fa-solid fa-spinner fa-spin" />
              <i v-else class="fa-regular fa-file-excel" />
              Download full CSV
            </a>
            <a class="download-rwf" href="#" data-testid="download-rwf" @click.prevent="downloadRwf">
              <i v-if="rwfLoading" class="fa-solid fa-spinner fa-spin" />
              <i v-else class="fa-regular fa-file-zipper" />
              Download full RWF
            </a>
          </div>
          <FieldCheckboxes
            v-if="query.output === 'rwcut'"
            :query="query"
            property="fields"
            order-property="fieldsOrder"
            legend="Display fields"
          />
        </template>
      </div>
    </template>
  </div>
</template>
