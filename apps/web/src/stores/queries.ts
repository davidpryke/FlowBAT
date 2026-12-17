import { defineStore } from "pinia";
import { computed } from "vue";
import type { QueryCreate, QueryDto, QueryModifier } from "@flowbat/core/api";
import { request } from "../api/client.js";
import { applyModifier } from "../lib/modifier.js";
import { useCollection } from "./collection.js";

export const useQueriesStore = defineStore("queries", () => {
  const c = useCollection<QueryDto>((id) => request("GET /api/queries/:id", { params: { id } }));

  /** The "queries" publication minus quick queries, oldest first (queryList, dashboard). */
  const saved = computed(() => c.list.value.filter((q) => !q.isQuick));

  async function load(): Promise<void> {
    c.replaceAll(await request("GET /api/queries"));
  }

  function get(id: string): QueryDto | undefined {
    return c.items.value[id];
  }

  async function create(body: QueryCreate = {}): Promise<QueryDto> {
    const doc = await request("POST /api/queries", { body });
    c.upsert(doc);
    return doc;
  }

  /** PATCH with a Mongo-style modifier; applied locally first. */
  async function update(id: string, modifier: QueryModifier): Promise<QueryDto | undefined> {
    const current = c.items.value[id];
    if (current) c.upsert(applyModifier(current, modifier));
    return c.track(id, async () => {
      try {
        const doc = await request("PATCH /api/queries/:id", { params: { id }, body: modifier });
        c.upsert(doc);
        return doc;
      } catch (error) {
        // Roll back to the server's view of the document.
        try {
          c.upsert(await request("GET /api/queries/:id", { params: { id } }));
        } catch {
          if (current) c.upsert(current);
        }
        throw error;
      }
    });
  }

  async function execute(id: string): Promise<QueryDto> {
    return c.track(id, async () => {
      const doc = await request("POST /api/queries/:id/execute", { params: { id } });
      c.upsert(doc);
      return doc;
    });
  }

  async function remove(id: string): Promise<void> {
    await request("DELETE /api/queries/:id", { params: { id } });
    c.removeLocal(id);
  }

  const preview = (id: string) => request("GET /api/queries/:id/preview", { params: { id } });
  const csv = (id: string) => request("POST /api/queries/:id/csv", { params: { id } });
  const rwfToken = (id: string) => request("POST /api/queries/:id/rwf-token", { params: { id } });

  return {
    items: c.items,
    loaded: c.loaded,
    list: c.list,
    saved,
    load,
    get,
    create,
    update,
    execute,
    remove,
    preview,
    csv,
    rwfToken,
    applyLive: c.applyLive,
    upsert: c.upsert,
    clear: c.clear,
  };
});
