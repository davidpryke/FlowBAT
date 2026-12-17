<script setup lang="ts">
// Port of the cmd interface: +cmd, +exclusionsCmd, +cmdFieldsets (rwstatsCmd, rwcountCmd).
import { computed } from "vue";
import { availableChartTypes } from "@flowbat/core";
import type { QueryDto } from "@flowbat/core/api";
import { RWCOUNT_SOURCE, RWFILTER_SOURCE, RWSTATS_SOURCE } from "../../lib/autocomplete.js";
import { useQueryActions } from "../../lib/useQueryActions.js";
import EditorInput from "../editors/EditorInput.vue";
import FinalQuery from "./FinalQuery.vue";
import OutputField from "./OutputField.vue";
import PresentationFieldset from "./PresentationFieldset.vue";

const props = defineProps<{ query: QueryDto }>();
const actions = useQueryActions(props.query._id);
const chartTypes = computed(() => availableChartTypes(props.query.output) ?? []);
</script>

<template>
  <div class="cmd-fieldsets" data-testid="cmd">
    <div class="input-group mb-2">
      <span class="input-group-text equiwidth">rwfilter</span>
      <EditorInput
        :value="query.cmd"
        :source="RWFILTER_SOURCE"
        data-testid="q-cmd"
        @save="(v: string) => actions.setProperty('cmd', v)"
      />
    </div>
    <div class="input-group exclusion mb-2">
      <span class="input-group-text equiwidth">Exclusions</span>
      <EditorInput
        :value="query.exclusionsCmd"
        :source="RWFILTER_SOURCE"
        placeholder='Use "OR" to separate exclusions, for example: --type=7 OR --dport=80'
        data-testid="q-exclusionsCmd"
        @save="(v: string) => actions.setProperty('exclusionsCmd', v)"
      />
    </div>
    <fieldset>
      <legend>Output type</legend>
      <div class="row">
        <div class="col-6"><OutputField :query="query" /></div>
      </div>
      <div v-if="query.output === 'rwstats'" class="row mt-2">
        <div class="col-12">
          <div class="input-group">
            <span class="input-group-text equiwidth">rwstats</span>
            <EditorInput
              :value="query.rwstatsCmd"
              :source="RWSTATS_SOURCE"
              data-testid="q-rwstatsCmd"
              @save="(v: string) => actions.setProperty('rwstatsCmd', v)"
            />
          </div>
        </div>
      </div>
      <div v-if="query.output === 'rwcount'" class="row mt-2">
        <div class="col-12">
          <div class="input-group">
            <span class="input-group-text equiwidth">rwcount</span>
            <EditorInput
              :value="query.rwcountCmd"
              :source="RWCOUNT_SOURCE"
              data-testid="q-rwcountCmd"
              @save="(v: string) => actions.setProperty('rwcountCmd', v)"
            />
          </div>
        </div>
      </div>
    </fieldset>
    <PresentationFieldset v-if="chartTypes.length" :query="query" />
    <FinalQuery :query="query" />
  </div>
</template>
