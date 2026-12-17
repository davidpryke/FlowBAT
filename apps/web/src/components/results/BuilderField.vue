<script setup lang="ts">
type SelectValue = string | string[] | null;
// One builder row: label with help popover, the "<prop>Enabled" checkbox, and an
// input / date / select editor for "<prop>". Optional edit/create links for set pickers.
import { computed } from "vue";
import type { QueryDto } from "@flowbat/core/api";
import { useQueryActions } from "../../lib/useQueryActions.js";
import type { AutocompleteSource } from "../../lib/autocomplete.js";
import EditorCheckbox from "../editors/EditorCheckbox.vue";
import EditorDate from "../editors/EditorDate.vue";
import EditorInput from "../editors/EditorInput.vue";
import EditorSelect from "../editors/EditorSelect.vue";
import type { SelectOption } from "../editors/EditorSelect.vue";
import HelpPopover from "../layout/HelpPopover.vue";

const props = withDefaults(
  defineProps<{
    query: QueryDto;
    prop: string;
    label: string;
    help?: string;
    kind?: "input" | "date" | "select" | "multi";
    options?: readonly SelectOption[];
    placeholder?: string;
    /** "ipset" | "tuple": adds the pencil (edit) and plus (create) buttons. */
    setKind?: "ipset" | "tuple";
    source?: AutocompleteSource;
    suffix?: string;
    groupClass?: string;
  }>(),
  { help: "", kind: "input", options: () => [], placeholder: "", setKind: undefined, source: undefined, suffix: "", groupClass: "" },
);

const actions = useQueryActions(props.query._id);
const q = computed(() => props.query as unknown as Record<string, unknown>);
const enabledProp = computed(() => props.prop + "Enabled");
const enabled = computed(() => Boolean(q.value[enabledProp.value]));
const value = computed(() => q.value[props.prop]);
const setId = computed(() => (typeof value.value === "string" ? value.value : ""));
</script>

<template>
  <div class="form-group">
    <label class="control-label">
      {{ label }}
      <HelpPopover v-if="help" :title="label" :content="help" />
    </label>
    <div class="input-group" :class="groupClass">
      <span class="input-group-text">
        <EditorCheckbox
          :value="enabled"
          :data-testid="'q-' + enabledProp"
          @save="(v: boolean) => actions.setProperty(enabledProp, v)"
        />
      </span>
      <EditorDate
        v-if="kind === 'date'"
        :value="String(value ?? '')"
        :enabled="enabled"
        :data-testid="'q-' + prop"
        @save="(v: string) => actions.setProperty(prop, v)"
      />
      <EditorSelect
        v-else-if="kind === 'select' || kind === 'multi'"
        :value="value as SelectValue"
        :options="options"
        :multiple="kind === 'multi'"
        :with-empty-option="kind === 'select'"
        :enabled="enabled"
        :placeholder="placeholder"
        :class="'query-' + prop + '-editor'"
        :data-testid="'q-' + prop"
        @save="(v: string | string[] | null) => actions.setProperty(prop, v)"
      />
      <EditorInput
        v-else
        :value="value as string"
        :enabled="enabled"
        :placeholder="placeholder"
        :source="source"
        :data-testid="'q-' + prop"
        @save="(v: string) => actions.setProperty(prop, v)"
      />
      <span v-if="suffix" class="input-group-text">{{ suffix }}</span>
      <template v-if="setKind">
        <RouterLink
          class="btn btn-default"
          :class="{ disabled: !setId }"
          :to="'/' + setKind + '/' + setId"
          :aria-disabled="!setId"
          title="Edit"
        >
          <i class="fa-solid fa-pencil" />
        </RouterLink>
        <RouterLink class="btn btn-default" :to="'/' + setKind + '/create'" title="Create">
          <i class="fa-solid fa-plus" />
        </RouterLink>
      </template>
    </div>
  </div>
</template>
