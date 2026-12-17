<script setup lang="ts">
// Port of the "input" editor (client/templates/editor/input): the value is saved
// 500 ms after typing stops, on Enter and on blur; Escape saves and leaves the field.
// While the field has focus, pushes from the server do not overwrite what is typed.
import { onBeforeUnmount, ref, watch } from "vue";
import AutocompleteInput from "./AutocompleteInput.vue";
import type { AutocompleteSource } from "../../lib/autocomplete.js";

defineOptions({ inheritAttrs: false });

const props = withDefaults(
  defineProps<{
    value: string | number | null | undefined;
    enabled?: boolean;
    placeholder?: string;
    source?: AutocompleteSource | undefined;
    debounceMs?: number;
  }>(),
  { enabled: true, placeholder: "", source: undefined, debounceMs: 500 },
);
const emit = defineEmits<{ save: [value: string] }>();

const toText = (v: string | number | null | undefined): string => (v === null || v === undefined ? "" : String(v));
const draft = ref(toText(props.value));
const focused = ref(false);
let lastSaved = toText(props.value);
let timer: ReturnType<typeof setTimeout> | null = null;

watch(
  () => props.value,
  (v) => {
    const text = toText(v);
    lastSaved = text;
    if (!focused.value) draft.value = text;
  },
);

function save(): void {
  if (timer) clearTimeout(timer);
  timer = null;
  if (draft.value === lastSaved) return;
  lastSaved = draft.value;
  emit("save", draft.value);
}

function onUpdate(value: string): void {
  draft.value = value;
  if (timer) clearTimeout(timer);
  timer = setTimeout(save, props.debounceMs);
}

const inner = ref<InstanceType<typeof AutocompleteInput> | null>(null);

function onEscape(): void {
  save();
  inner.value?.el?.blur();
}

function onBlur(): void {
  focused.value = false;
  save();
}

onBeforeUnmount(save);
</script>

<template>
  <AutocompleteInput
    ref="inner"
    v-bind="$attrs"
    :model-value="draft"
    :source="source"
    :disabled="!enabled"
    :placeholder="placeholder"
    input-class="property-editor"
    @update:model-value="onUpdate"
    @picked="onUpdate"
    @enter="save"
    @escape="onEscape"
    @focus="focused = true"
    @blur="onBlur"
  />
</template>
