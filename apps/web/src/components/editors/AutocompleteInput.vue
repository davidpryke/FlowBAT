<script setup lang="ts">
// A text input with the jquery-ui autocomplete behaviour of client/autocomplete.coffee:
// suggestions for the last word, arrow keys to move, Enter/click to pick, Escape to close.
import { computed, ref } from "vue";
import { applySuggestion, suggest } from "../../lib/autocomplete.js";
import type { AutocompleteSource } from "../../lib/autocomplete.js";

defineOptions({ inheritAttrs: false });

const props = defineProps<{
  modelValue: string;
  source?: AutocompleteSource | undefined;
  disabled?: boolean | undefined;
  placeholder?: string | undefined;
  inputClass?: string | undefined;
}>();
const emit = defineEmits<{
  "update:modelValue": [value: string];
  /** Enter pressed while no suggestion was picked. */
  enter: [];
  escape: [];
  focus: [];
  blur: [];
  /** A suggestion was picked. */
  picked: [value: string];
}>();

const input = ref<HTMLInputElement | null>(null);
const open = ref(false);
const activeIndex = ref(0);
const items = computed(() => (props.source && open.value ? suggest(props.modelValue, props.source).slice(0, 100) : []));

function onInput(event: Event): void {
  emit("update:modelValue", (event.target as HTMLInputElement).value);
  if (props.source) {
    open.value = true;
    activeIndex.value = 0; // autoFocus: true
  }
}

function pick(item: string): void {
  if (!props.source) return;
  const value = applySuggestion(props.modelValue, item, props.source);
  emit("update:modelValue", value);
  emit("picked", value);
  open.value = false;
  input.value?.focus();
}

function onKeydown(event: KeyboardEvent): void {
  const list = items.value;
  if (open.value && list.length) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      activeIndex.value = (activeIndex.value + 1) % list.length;
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      activeIndex.value = (activeIndex.value - 1 + list.length) % list.length;
      return;
    }
    if (event.key === "Enter" || event.key === "Tab") {
      const item = list[activeIndex.value];
      if (item !== undefined) {
        event.preventDefault();
        pick(item);
        return;
      }
    }
  }
  if (event.key === "Escape") {
    if (open.value) {
      open.value = false;
      return;
    }
    emit("escape");
  } else if (event.key === "Enter") {
    emit("enter");
  }
}

function onBlur(): void {
  // Let a click on a suggestion land first.
  setTimeout(() => (open.value = false), 150);
  emit("blur");
}

defineExpose({ focus: () => input.value?.focus(), el: input });
</script>

<template>
  <div v-if="source" class="autocomplete-wrapper">
    <input
      ref="input"
      v-bind="$attrs"
      class="form-control"
      :class="inputClass"
      type="text"
      autocomplete="off"
      :value="modelValue"
      :disabled="disabled"
      :placeholder="placeholder"
      @input="onInput"
      @keydown="onKeydown"
      @focus="emit('focus')"
      @blur="onBlur"
    />
    <ul v-if="open && items.length" class="autocomplete-menu" data-testid="autocomplete-menu">
      <li
        v-for="(item, index) in items"
        :key="item"
        :class="{ active: index === activeIndex }"
        @mousedown.prevent="pick(item)"
        @mouseenter="activeIndex = index"
      >
        {{ item }}
      </li>
    </ul>
  </div>
  <input
    v-else
    ref="input"
    v-bind="$attrs"
    class="form-control"
    :class="inputClass"
    type="text"
    :value="modelValue"
    :disabled="disabled"
    :placeholder="placeholder"
    @input="onInput"
    @keydown="onKeydown"
    @focus="emit('focus')"
    @blur="onBlur"
  />
</template>
