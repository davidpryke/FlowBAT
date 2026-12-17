<script setup lang="ts">
import { computed } from "vue";
import { useIPSetsStore, useTuplesStore } from "../stores/sets.js";

const props = defineProps<{ kind: "ipset" | "tuple" }>();
const store = computed(() => (props.kind === "ipset" ? useIPSetsStore() : useTuplesStore()));
const label = computed(() => (props.kind === "ipset" ? "IP Set" : "Tuple File"));
</script>

<template>
  <div class="container-fluid object-list" :class="kind + '-list'" :data-testid="kind + '-list'">
    <div class="row">
      <div class="col-12 col-md-6">
        <div class="panel panel-default panel-alt widget-messaging">
          <div v-if="store.list.length" class="panel-body">
            <ul>
              <li v-for="s in store.list" :key="s._id">
                <RouterLink :to="'/' + kind + '/' + s._id" :data-testid="kind + '-link'">
                  <h4 class="sender">{{ s.name }}</h4>
                  <small v-if="s.note">{{ s.note }}</small>
                </RouterLink>
              </li>
            </ul>
          </div>
          <div class="panel-footer">
            <RouterLink class="btn btn-primary" :to="'/' + kind + '/create'" data-testid="create-set"
              ><i class="fa-solid fa-plus" /> Create {{ label }}</RouterLink
            >
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
