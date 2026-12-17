<script setup lang="ts">
// The "?" icons with hover popovers (Bootstrap popover, trigger: hover,
// delay show 300 / hide 100), rendered with Bootstrap 5 markup and no Bootstrap JS.
import { ref } from "vue";

defineProps<{ title: string; content: string }>();
const shown = ref(false);
const pos = ref({ top: 0, left: 0 });
let timer: ReturnType<typeof setTimeout> | null = null;

function enter(event: MouseEvent): void {
  const target = event.currentTarget as HTMLElement;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    const rect = target.getBoundingClientRect();
    pos.value = { top: rect.bottom + window.scrollY + 6, left: Math.max(4, rect.left + window.scrollX - 130) };
    shown.value = true;
  }, 300);
}

function leave(): void {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => (shown.value = false), 100);
}
</script>

<template>
  <i
    class="fa-solid fa-circle-question text-muted help-popover-icon"
    :aria-label="title"
    @mouseenter="enter"
    @mouseleave="leave"
  />
  <Teleport to="body">
    <div
      v-if="shown"
      class="popover bs-popover-bottom help-popover"
      role="tooltip"
      :style="{ top: pos.top + 'px', left: pos.left + 'px' }"
    >
      <h3 class="popover-header">{{ title }}</h3>
      <div class="popover-body">{{ content }}</div>
    </div>
  </Teleport>
</template>
