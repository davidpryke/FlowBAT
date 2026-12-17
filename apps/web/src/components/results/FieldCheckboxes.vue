<script setup lang="ts">
// "Display fields" / "Stats fields" / "Stats values": one checkbox per field in
// the *Order list; checking does $addToSet, unchecking $pull (change .field-checkbox).
import { computed } from "vue";
import { RWSTATS_VALUES } from "@flowbat/core";
import type { QueryDto } from "@flowbat/core/api";
import { fieldDefinition, fieldLabel } from "../../i18n/index.js";
import { useQueryActions } from "../../lib/useQueryActions.js";
import HelpPopover from "../layout/HelpPopover.vue";

const props = withDefaults(
  defineProps<{
    query: QueryDto;
    property: "fields" | "rwstatsFields" | "rwstatsValues";
    orderProperty: "fieldsOrder" | "rwstatsFieldsOrder" | "rwstatsValuesOrder";
    legend: string;
    help?: string;
  }>(),
  { help: "" },
);
const actions = useQueryActions(props.query._id);
const order = computed(() => props.query[props.orderProperty] as string[]);
const selected = computed(() => props.query[props.property] as string[]);
const standard: readonly string[] = RWSTATS_VALUES;
</script>

<template>
  <fieldset class="display-fields-block" :data-testid="'checkboxes-' + property">
    <legend>
      {{ legend }}
      <HelpPopover v-if="help" :title="legend" :content="help" />
    </legend>
    <div v-for="field in order" :key="field" class="form-check">
      <label class="form-check-label" :title="fieldDefinition(field)">
        <input
          class="form-check-input field-checkbox"
          type="checkbox"
          :value="field"
          :checked="selected.includes(field)"
          :data-testid="'field-' + property + '-' + field"
          @change="actions.toggleArrayValue(property, field, ($event.target as HTMLInputElement).checked)"
        />
        <strong v-if="property === 'rwstatsValues' && standard.includes(field)">{{ fieldLabel(field) }}</strong>
        <template v-else>{{ fieldLabel(field) }}</template>
      </label>
    </div>
  </fieldset>
</template>
