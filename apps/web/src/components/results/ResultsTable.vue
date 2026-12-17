<script setup lang="ts">
// Port of client/templates/results/table: header with sort carets, cells with
// pivot dropdowns, column sort by click (rwcut, rwcount) and column reorder by
// drag (rwcut, SortableJS instead of dragtable).
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import Sortable from "sortablejs";
import type { HeaderSpec, TableCell } from "@flowbat/core";
import type { QueryDto } from "@flowbat/core/api";
import { fieldLabel } from "../../i18n/index.js";
import { formatCell } from "../../lib/format.js";
import { nextSorting, reorderFields, sameOrder } from "../../lib/sorting.js";
import { useQueryActions } from "../../lib/useQueryActions.js";

const props = defineProps<{ query: QueryDto; header: HeaderSpec[]; rows: TableCell[][] }>();
const actions = useQueryActions(props.query._id);

const headRow = ref<HTMLTableRowElement | null>(null);
const openCell = ref<string | null>(null);
const highlighted = ref(new Set<number>());
let sortable: Sortable | null = null;

const sortable_ = computed(() => props.query.output === "rwcut" || props.query.output === "rwcount");
const pivotable = computed(() => props.query.output !== "rwcount");

function sortBy(field: string): void {
  if (!sortable_.value) return;
  void actions.update({ $set: nextSorting(props.query, field) });
}

function setupSortable(): void {
  sortable?.destroy();
  sortable = null;
  if (props.query.output !== "rwcut" || !headRow.value) return;
  sortable = Sortable.create(headRow.value, {
    animation: 150,
    onEnd: (event) => {
      const visible = Array.from(headRow.value?.children ?? []).map((th) => (th as HTMLElement).dataset.field ?? "");
      const endIndex = event.newIndex ?? 0;
      const order = reorderFields(props.query.fieldsOrder, visible, endIndex);
      if (!sameOrder(order, props.query.fieldsOrder)) {
        void actions.update({ $set: { fieldsOrder: order } });
      }
    },
  });
}

onMounted(setupSortable);
watch(() => props.query.output, setupSortable);
onBeforeUnmount(() => sortable?.destroy());

const cellKey = (r: number, c: number) => r + ":" + c;
function toggleCell(r: number, c: number): void {
  const k = cellKey(r, c);
  openCell.value = openCell.value === k ? null : k;
}
const close = (): void => {
  openCell.value = null;
};
function onDocClick(event: MouseEvent): void {
  if (!(event.target as HTMLElement).closest?.(".results-table td")) close();
}
onMounted(() => document.addEventListener("click", onDocClick));
onBeforeUnmount(() => document.removeEventListener("click", onDocClick));

function toggleRow(r: number): void {
  const next = new Set(highlighted.value);
  if (next.has(r)) next.delete(r);
  else next.add(r);
  highlighted.value = next;
}

function display(cell: TableCell): string {
  return formatCell(cell._id, cell.value, { isUTC: props.query.isUTC, presentation: props.query.presentation });
}

interface PivotItem {
  label: string;
  action?: () => void;
  href?: string;
  testid: string;
}

function pivotItems(cell: TableCell): PivotItem[] {
  const field = cell._id.trim();
  const value = cell.value.trim();
  const add = (f: string, label = fieldLabel(f)): PivotItem => ({
    label: `Add to query as "${label}"`,
    action: () => void actions.pivot(f, value),
    testid: "pivot-" + f,
  });
  if (field === "sIP" || field === "dIP") {
    return [
      add("sIP"),
      add("dIP"),
      add("aIP"),
      { label: "Search robtex for " + value, href: `https://www.robtex.com/ip/${value}.html`, testid: "pivot-robtex" },
    ];
  }
  if (field === "sPort" || field === "dPort") {
    return [
      add("sPort"),
      add("dPort"),
      add("aPort"),
      {
        label: `More Information on Port ${value}...`,
        href: `https://isc.sans.edu/port.html?port=${value}`,
        testid: "pivot-isc",
      },
    ];
  }
  if (props.query.output !== "rwcut") return [];
  if (field === "sTime" || field === "eTime") {
    return [
      add("sTime"),
      add("eTime"),
      {
        label: 'Add to query as "Before/After Time (1 Minute)"',
        action: () => void actions.pivotTimeWindow(value, 60000),
        testid: "pivot-window-1",
      },
      {
        label: 'Add to query as "Before/After Time (5 Minutes)"',
        action: () => void actions.pivotTimeWindow(value, 300000),
        testid: "pivot-window-5",
      },
    ];
  }
  return [add(field)];
}
</script>

<template>
  <table class="results-table table table-hover" data-testid="results-table">
    <thead>
      <tr ref="headRow">
        <th
          v-for="spec in header"
          :key="spec._id"
          :data-field="spec.name"
          :data-testid="'th-' + spec.name"
          @click="sortBy(spec.name)"
        >
          <template v-if="spec.isPercentage">%</template>
          {{ fieldLabel(spec.name) }}
          <template v-if="spec.isDistinct">(distinct)</template>
          <template v-if="sortable_ && query.sortField === spec.name">
            <i v-if="query.sortReverse" class="fa-solid fa-caret-down" data-testid="sort-desc" />
            <i v-else class="fa-solid fa-caret-up" data-testid="sort-asc" />
          </template>
        </th>
      </tr>
    </thead>
    <tbody>
      <tr v-for="(row, r) in rows" :key="r" :class="{ highlighted: highlighted.has(r) }" @click="toggleRow(r)">
        <td v-for="(cell, c) in row" :key="c" class="dropdown" :data-testid="'cell-' + cell._id.trim()">
          <div
            :class="{ 'cell-toggle': pivotable && pivotItems(cell).length }"
            @click.stop="pivotable && pivotItems(cell).length ? toggleCell(r, c) : toggleRow(r)"
          >
            {{ display(cell) }}
          </div>
          <ul
            v-if="openCell === cellKey(r, c)"
            class="dropdown-menu show"
            role="menu"
            data-testid="pivot-menu"
            @click="close"
          >
            <li v-for="item in pivotItems(cell)" :key="item.label" role="presentation">
              <a
                v-if="item.href"
                class="dropdown-item"
                :href="item.href"
                target="_blank"
                rel="noopener noreferrer"
                :data-testid="item.testid"
                >{{ item.label }}</a
              >
              <a v-else class="dropdown-item" href="#" :data-testid="item.testid" @click.prevent="item.action?.()">{{
                item.label
              }}</a>
            </li>
          </ul>
        </td>
      </tr>
    </tbody>
  </table>
</template>
