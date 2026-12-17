<script setup lang="ts">
// Port of controlsForTheHeartOfTheSun: Execute (with periodic execution menu),
// the interface toggle or the dashboard Edit link, and "Save as regular query".
import { computed, ref } from "vue";
import type { QueryDto } from "@flowbat/core/api";
import { queryPath } from "@flowbat/core";
import { useDropdown } from "../../lib/dropdown.js";
import { executingIntervalString } from "../../lib/format.js";
import { useQueryActions } from "../../lib/useQueryActions.js";
import ExecutingIntervalModal from "./ExecutingIntervalModal.vue";

const props = defineProps<{ query: QueryDto; isDashboard?: boolean; secondary?: boolean }>();
const actions = useQueryActions(props.query._id);
const root = ref<HTMLElement | null>(null);
const menu = useDropdown(root);
const showModal = ref(false);
const xs = computed(() => (props.isDashboard ? "btn-xs" : ""));
const intervalText = computed(() => executingIntervalString(props.query.executingInterval));
const tid = (name: string) => (props.secondary ? "secondary-" : "") + name;

function setInterval(ms: number): void {
  menu.close();
  void actions.setProperty("executingInterval", ms);
}

function saveInterval(ms: number): void {
  showModal.value = false;
  void actions.setProperty("executingInterval", ms);
}
</script>

<template>
  <div class="controlsForTheHeartOfTheSun d-inline-flex flex-wrap gap-1 align-items-center">
    <div ref="root" class="btn-group">
      <button class="execute btn btn-default" :class="xs" type="submit" :data-testid="tid('execute')">
        <i v-if="query.isOutputStale" class="fa-solid fa-fw fa-spinner fa-spin" data-testid="running" />
        <i v-else class="fa-solid fa-fw fa-magnifying-glass" />
        Execute {{ intervalText }}
      </button>
      <button
        class="btn btn-default dropdown-toggle dropdown-toggle-split"
        :class="xs"
        type="button"
        :data-testid="tid('execute-menu')"
        @click="menu.toggle()"
      >
        <span class="visually-hidden">Toggle Dropdown</span>
      </button>
      <ul class="dropdown-menu" :class="{ show: menu.open.value }" role="menu">
        <li><a class="dropdown-item" href="#" @click.prevent="setInterval(900000)">Execute each 15 minutes</a></li>
        <li><a class="dropdown-item" href="#" @click.prevent="setInterval(3600000)">Execute each 60 minutes</a></li>
        <li>
          <a
            class="dropdown-item"
            href="#"
            data-testid="execute-periodically"
            @click.prevent="
              menu.close();
              showModal = true;
            "
            >Execute periodically...</a
          >
        </li>
        <template v-if="query.executingInterval">
          <li><hr class="dropdown-divider" /></li>
          <li>
            <a class="dropdown-item" href="#" data-testid="stop-periodic" @click.prevent="setInterval(0)"
              >Stop periodic execution</a
            >
          </li>
        </template>
      </ul>
    </div>
    <div v-if="isDashboard" class="btn-group">
      <RouterLink :to="queryPath(query)" class="btn btn-default" :class="xs" data-testid="dashboard-edit">
        <i class="fa-solid fa-pencil" /> Edit
      </RouterLink>
    </div>
    <div v-else class="btn-group interface-toggle-btn-group">
      <button
        class="btn btn-default"
        :class="{ active: query.interface === 'cmd' }"
        type="button"
        :data-testid="tid('interface-cmd')"
        @click="actions.setProperty('interface', 'cmd')"
      >
        <i class="fa-solid fa-shuttle-space" /> Command line
      </button>
      <button
        class="btn btn-default"
        :class="{ active: query.interface === 'builder' }"
        type="button"
        :data-testid="tid('interface-builder')"
        @click="actions.setProperty('interface', 'builder')"
      >
        <i class="fa-solid fa-gear" /> Query builder
      </button>
    </div>
    <div v-if="!isDashboard && query.isQuick" class="btn-group">
      <button
        class="btn btn-default"
        type="button"
        :data-testid="tid('save-as-regular')"
        @click="actions.setProperty('isQuick', false)"
      >
        <i class="fa-solid fa-floppy-disk" /> Save as regular query
      </button>
    </div>
    <ExecutingIntervalModal
      v-if="showModal"
      :executing-interval="query.executingInterval"
      @save="saveInterval"
      @close="showModal = false"
    />
  </div>
</template>
