// IP sets and tuple files share one shape and one API pattern.
import { defineStore } from "pinia";
import type { IPSetDto, SetCreate, SetUpdate, TupleDto } from "@flowbat/core/api";
import { request } from "../api/client.js";
import { useCollection } from "./collection.js";

export const useIPSetsStore = defineStore("ipsets", () => {
  const c = useCollection<IPSetDto>((id) => request("GET /api/ipsets/:id", { params: { id } }));
  return {
    items: c.items,
    loaded: c.loaded,
    list: c.list,
    applyLive: c.applyLive,
    clear: c.clear,
    get: (id: string): IPSetDto | undefined => c.items.value[id],
    async load(): Promise<void> {
      c.replaceAll(await request("GET /api/ipsets"));
    },
    async create(body: SetCreate): Promise<IPSetDto> {
      const doc = await request("POST /api/ipsets", { body });
      c.upsert(doc);
      return doc;
    },
    async update(id: string, body: SetUpdate): Promise<IPSetDto> {
      const current = c.items.value[id];
      if (current) c.upsert({ ...current, ...body });
      return c.track(id, async () => {
        const doc = await request("PATCH /api/ipsets/:id", { params: { id }, body });
        c.upsert(doc);
        return doc;
      });
    },
    async remove(id: string): Promise<void> {
      await request("DELETE /api/ipsets/:id", { params: { id } });
      c.removeLocal(id);
    },
  };
});

export const useTuplesStore = defineStore("tuples", () => {
  const c = useCollection<TupleDto>((id) => request("GET /api/tuples/:id", { params: { id } }));
  return {
    items: c.items,
    loaded: c.loaded,
    list: c.list,
    applyLive: c.applyLive,
    clear: c.clear,
    get: (id: string): TupleDto | undefined => c.items.value[id],
    async load(): Promise<void> {
      c.replaceAll(await request("GET /api/tuples"));
    },
    async create(body: SetCreate): Promise<TupleDto> {
      const doc = await request("POST /api/tuples", { body });
      c.upsert(doc);
      return doc;
    },
    async update(id: string, body: SetUpdate): Promise<TupleDto> {
      const current = c.items.value[id];
      if (current) c.upsert({ ...current, ...body });
      return c.track(id, async () => {
        const doc = await request("PATCH /api/tuples/:id", { params: { id }, body });
        c.upsert(doc);
        return doc;
      });
    },
    async remove(id: string): Promise<void> {
      await request("DELETE /api/tuples/:id", { params: { id } });
      c.removeLocal(id);
    },
  };
});
