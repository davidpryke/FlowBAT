// Admin-only: the single config document.
import { defineStore } from "pinia";
import { ref } from "vue";
import type { ConfigDto, ConfigUpdate } from "@flowbat/core/api";
import { request } from "../api/client.js";

export const useConfigStore = defineStore("config", () => {
  const config = ref<ConfigDto | null>(null);
  const loaded = ref(false);

  async function load(): Promise<void> {
    config.value = await request("GET /api/config");
    loaded.value = true;
  }

  async function update(body: ConfigUpdate): Promise<ConfigDto> {
    if (config.value) config.value = { ...config.value, ...body };
    const doc = await request("PATCH /api/config", { body });
    config.value = doc;
    return doc;
  }

  const checkConnection = () => request("POST /api/check-connection");

  function applyLive(doc: ConfigDto | null): void {
    config.value = doc;
  }

  function clear(): void {
    config.value = null;
    loaded.value = false;
  }

  return { config, loaded, load, update, checkConnection, applyLive, clear };
});
