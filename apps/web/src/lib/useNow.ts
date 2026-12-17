// Session "now", updated every second (client/startup.coffee).
import { onBeforeUnmount, ref } from "vue";

export function useNow(intervalMs = 1000) {
  const now = ref(new Date());
  const timer = setInterval(() => (now.value = new Date()), intervalMs);
  onBeforeUnmount(() => clearInterval(timer));
  return now;
}
