// Shared state for the per-user collections (queries, ipsets, tuples, users):
// a map of documents by _id, loaded from a list endpoint and kept current from
// /api/live "changed" messages. Documents are replaced whole (the server sends the
// full new document) and removed on `doc: null`.
//
// While a PATCH for a document is in flight, live messages for it are held back
// (they may describe an older state than the optimistic one) and the document is
// re-read once the last PATCH finishes, so nothing pushed meanwhile is lost.

import { computed, ref } from "vue";
import type { Ref } from "vue";

export interface Doc {
  _id: string;
  createdAt?: string;
}

export function useCollection<T extends Doc>(fetchOne: (id: string) => Promise<T>) {
  const items: Ref<Record<string, T>> = ref({});
  const loaded = ref(false);
  const pending = new Map<string, number>();
  const missedLive = new Set<string>();

  const list = computed<T[]>(() =>
    Object.values(items.value).sort((a, b) => String(a.createdAt ?? "").localeCompare(String(b.createdAt ?? ""))),
  );

  function replaceAll(docs: T[]): void {
    const next: Record<string, T> = {};
    for (const doc of docs) next[doc._id] = doc;
    items.value = next;
    loaded.value = true;
  }

  function upsert(doc: T): void {
    items.value = { ...items.value, [doc._id]: doc };
  }

  function removeLocal(id: string): void {
    if (!(id in items.value)) return;
    const next = { ...items.value };
    delete next[id];
    items.value = next;
  }

  function applyLive(id: string, doc: T | null): void {
    if (pending.get(id)) {
      missedLive.add(id);
      return;
    }
    if (doc) upsert(doc);
    else removeLocal(id);
  }

  /** Run a write for one document, holding back live messages for it meanwhile. */
  async function track<R>(id: string, work: () => Promise<R>): Promise<R> {
    pending.set(id, (pending.get(id) ?? 0) + 1);
    try {
      return await work();
    } finally {
      const left = (pending.get(id) ?? 1) - 1;
      if (left > 0) pending.set(id, left);
      else {
        pending.delete(id);
        if (missedLive.delete(id)) {
          fetchOne(id).then(upsert, () => removeLocal(id));
        }
      }
    }
  }

  function clear(): void {
    items.value = {};
    loaded.value = false;
    pending.clear();
    missedLive.clear();
  }

  return { items, loaded, list, replaceAll, upsert, removeLocal, applyLive, track, clear };
}
