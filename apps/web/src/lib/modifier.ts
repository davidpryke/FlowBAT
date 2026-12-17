// Local (optimistic) application of the Mongo-style modifiers the UI sends with
// PATCH /api/queries/:id, so the page reacts immediately like Meteor's latency
// compensation did. The server's response (and /api/live) is authoritative.

import type { QueryModifier } from "@flowbat/core/api";

export function applyModifier<T extends object>(doc: T, modifier: QueryModifier): T {
  const out = { ...doc } as Record<string, unknown>;
  for (const [key, value] of Object.entries(modifier.$set ?? {})) out[key] = value;
  for (const [key, value] of Object.entries(modifier.$addToSet ?? {})) {
    const arr = Array.isArray(out[key]) ? [...(out[key] as unknown[])] : [];
    if (!arr.includes(value)) arr.push(value);
    out[key] = arr;
  }
  for (const [key, value] of Object.entries(modifier.$pull ?? {})) {
    const arr = Array.isArray(out[key]) ? (out[key] as unknown[]) : [];
    out[key] = arr.filter((x) => x !== value);
  }
  return out as T;
}
