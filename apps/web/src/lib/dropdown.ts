// Bootstrap dropdowns without Bootstrap's JS: an open flag that closes on any
// click outside the element and on Escape.
import { onBeforeUnmount, onMounted, ref } from "vue";
import type { Ref } from "vue";

export function useDropdown(root: Ref<HTMLElement | null>) {
  const open = ref(false);
  const onDocClick = (event: MouseEvent): void => {
    if (open.value && root.value && !root.value.contains(event.target as Node)) open.value = false;
  };
  const onKey = (event: KeyboardEvent): void => {
    if (event.key === "Escape") open.value = false;
  };
  onMounted(() => {
    document.addEventListener("click", onDocClick, true);
    document.addEventListener("keydown", onKey);
  });
  onBeforeUnmount(() => {
    document.removeEventListener("click", onDocClick, true);
    document.removeEventListener("keydown", onKey);
  });
  return {
    open,
    toggle: (): void => {
      open.value = !open.value;
    },
    close: (): void => {
      open.value = false;
    },
  };
}
