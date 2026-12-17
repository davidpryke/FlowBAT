<script setup lang="ts">
// The "chosen" / "objectSelect" / "select" editors, on Tom Select (no jQuery).
// An empty selection saves [] (multiple) or null (single), as the originals did.
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import TomSelect from "tom-select";

defineOptions({ inheritAttrs: false });

export interface SelectOption {
  value: string;
  name: string;
}

const props = withDefaults(
  defineProps<{
    value: string | string[] | null | undefined;
    options: readonly SelectOption[];
    multiple?: boolean;
    enabled?: boolean;
    withEmptyOption?: boolean;
    placeholder?: string;
  }>(),
  { multiple: false, enabled: true, withEmptyOption: false, placeholder: "" },
);
const emit = defineEmits<{ save: [value: string | string[] | null] }>();

const el = ref<HTMLSelectElement | null>(null);
let ts: TomSelect | null = null;
let syncing = false;

const selected = (): string[] =>
  props.multiple ? [...((props.value as string[] | null) ?? [])] : props.value ? [String(props.value)] : [];

function emitValue(raw: string | string[]): void {
  if (syncing) return;
  if (props.multiple) emit("save", Array.isArray(raw) ? raw : raw ? [raw] : []);
  else emit("save", (Array.isArray(raw) ? raw[0] : raw) || null);
}

onMounted(() => {
  if (!el.value) return;
  try {
    ts = new TomSelect(el.value, {
      allowEmptyOption: props.withEmptyOption,
      plugins: props.multiple ? ["remove_button"] : props.withEmptyOption ? ["clear_button"] : [],
      placeholder: props.placeholder,
      maxOptions: 1000,
      hidePlaceholder: false,
      onChange: () => {
        if (ts) emitValue(ts.getValue());
      },
    });
    if (!props.enabled) ts.disable();
  } catch {
    ts = null; // fall back to the native <select>
  }
});

onBeforeUnmount(() => {
  ts?.destroy();
  ts = null;
});

watch(
  () => JSON.stringify(props.options),
  () => {
    if (!ts) return;
    syncing = true;
    try {
      ts.clearOptions();
      if (props.withEmptyOption) ts.addOption({ value: "", text: "" });
      ts.addOptions(props.options.map((o) => ({ value: o.value, text: o.name })));
      ts.refreshOptions(false);
      ts.setValue(selected(), true);
    } finally {
      syncing = false;
    }
  },
);

watch(
  () => JSON.stringify(selected()),
  () => {
    if (!ts) return;
    const current = ts.getValue();
    const now = Array.isArray(current) ? current : current ? [current] : [];
    if (JSON.stringify(now) === JSON.stringify(selected())) return;
    syncing = true;
    try {
      ts.setValue(selected(), true);
    } finally {
      syncing = false;
    }
  },
);

watch(
  () => props.enabled,
  (enabled) => {
    if (!ts) return;
    if (enabled) ts.enable();
    else ts.disable();
  },
);

function onNativeChange(event: Event): void {
  if (ts) return;
  const select = event.target as HTMLSelectElement;
  emitValue(props.multiple ? Array.from(select.selectedOptions).map((o) => o.value) : select.value);
}
</script>

<template>
  <select
    ref="el"
    v-bind="$attrs"
    class="form-select property-editor"
    :multiple="multiple"
    :disabled="!enabled"
    :data-placeholder="placeholder"
    @change="onNativeChange"
  >
    <option v-if="withEmptyOption" value="" :selected="!value" />
    <option v-for="option in options" :key="option.value" :value="option.value" :selected="selected().includes(option.value)">
      {{ option.name }}
    </option>
  </select>
</template>
