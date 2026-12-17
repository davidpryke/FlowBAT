<script setup lang="ts">
// Port of the "textarea" editor: autosizing, saved 500 ms after typing and on blur.
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";

defineOptions({ inheritAttrs: false });

const props = withDefaults(
  defineProps<{ value: string | null | undefined; placeholder?: string; rows?: number; debounceMs?: number }>(),
  { placeholder: "", rows: 3, debounceMs: 500 },
);
const emit = defineEmits<{ save: [value: string]; input: [value: string] }>();

const el = ref<HTMLTextAreaElement | null>(null);
const draft = ref(props.value ?? "");
const focused = ref(false);
let lastSaved = props.value ?? "";
let timer: ReturnType<typeof setTimeout> | null = null;

function autosize(): void {
  const t = el.value;
  if (!t) return;
  t.style.height = "auto";
  t.style.height = t.scrollHeight + 2 + "px";
}

watch(
  () => props.value,
  (v) => {
    lastSaved = v ?? "";
    if (!focused.value) {
      draft.value = v ?? "";
      void nextTick(autosize);
    }
  },
);

function save(): void {
  if (timer) clearTimeout(timer);
  timer = null;
  if (draft.value === lastSaved) return;
  lastSaved = draft.value;
  emit("save", draft.value);
}

function onInput(event: Event): void {
  draft.value = (event.target as HTMLTextAreaElement).value;
  emit("input", draft.value);
  autosize();
  if (timer) clearTimeout(timer);
  timer = setTimeout(save, props.debounceMs);
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === "Escape") {
    event.preventDefault();
    save();
    el.value?.blur();
  }
}

onMounted(autosize);
onBeforeUnmount(save);
defineExpose({ current: () => draft.value });
</script>

<template>
  <textarea
    ref="el"
    v-bind="$attrs"
    class="form-control property-editor"
    :rows="rows"
    :placeholder="placeholder"
    :value="draft"
    @input="onInput"
    @keydown="onKeydown"
    @focus="focused = true"
    @blur="
      focused = false;
      save();
    "
  />
</template>
