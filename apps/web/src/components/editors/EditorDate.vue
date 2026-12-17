<script setup lang="ts">
// Port of the "date" editor: a free-text YYYY/MM/DD[:HH] input plus a calendar
// button (the jquery-ui datepicker is replaced by the browser's date picker).
import { ref } from "vue";
import EditorInput from "./EditorInput.vue";

defineOptions({ inheritAttrs: false });

const props = withDefaults(defineProps<{ value: string | undefined; enabled?: boolean; placeholder?: string }>(), {
  enabled: true,
  placeholder: "yyyy/mm/dd",
});
const emit = defineEmits<{ save: [value: string] }>();
const picker = ref<HTMLInputElement | null>(null);

/** "2024/02/29:13" -> "2024-02-29" for the native picker. */
function pickerValue(): string {
  const m = /^(\d{4})\/(\d{2})\/(\d{2})/.exec(props.value ?? "");
  return m ? `${m[1]}-${m[2]}-${m[3]}` : "";
}

function openPicker(): void {
  const el = picker.value;
  if (!el || !props.enabled) return;
  el.value = pickerValue();
  try {
    el.showPicker();
  } catch {
    el.focus();
  }
}

function onPick(event: Event): void {
  const v = (event.target as HTMLInputElement).value; // yyyy-mm-dd
  if (v) emit("save", v.replace(/-/g, "/"));
}
</script>

<template>
  <EditorInput
    v-bind="$attrs"
    :value="value"
    :enabled="enabled"
    :placeholder="placeholder"
    @save="(v: string) => emit('save', v)"
  />
  <span class="input-group-text open-calendar" role="button" title="Calendar" @click="openPicker">
    <i class="fa-regular fa-calendar" />
    <input
      ref="picker"
      type="date"
      tabindex="-1"
      aria-hidden="true"
      style="position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none"
      @change="onPick"
    />
  </span>
</template>
