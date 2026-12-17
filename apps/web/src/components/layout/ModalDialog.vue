<script setup lang="ts">
// Replacement for the "alert" template and Bootstrap modals: a Vue-driven
// dialog using Bootstrap 5 modal markup. Escape and the close button emit close.
import { onBeforeUnmount, onMounted } from "vue";

withDefaults(defineProps<{ title?: string; size?: "sm" | "md" | "lg"; testid?: string }>(), {
  title: "",
  size: "md",
  testid: "modal",
});
const emit = defineEmits<{ close: [] }>();

const onKey = (event: KeyboardEvent): void => {
  if (event.key === "Escape") emit("close");
};
onMounted(() => document.addEventListener("keydown", onKey));
onBeforeUnmount(() => document.removeEventListener("keydown", onKey));
</script>

<template>
  <Teleport to="body">
    <div class="modal fb-modal" tabindex="-1" role="dialog" :data-testid="testid" @click.self="emit('close')">
      <div class="modal-dialog" :class="size === 'sm' ? 'modal-sm' : size === 'lg' ? 'modal-lg' : ''">
        <div class="modal-content">
          <div v-if="title" class="modal-header">
            <h5 class="modal-title">{{ title }}</h5>
            <button type="button" class="btn-close" aria-label="Close" @click="emit('close')" />
          </div>
          <div class="modal-body"><slot /></div>
          <div v-if="$slots.footer" class="modal-footer"><slot name="footer" /></div>
        </div>
      </div>
    </div>
  </Teleport>
</template>
