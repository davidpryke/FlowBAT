// Admin-only: every user (the "users" publication for admins).
import { defineStore } from "pinia";
import type { NewUser, SetPassword, UserDto, UserUpdate } from "@flowbat/core/api";
import { request } from "../api/client.js";
import { useCollection } from "./collection.js";

export const useUsersStore = defineStore("users", () => {
  const c = useCollection<UserDto>((id) => request("GET /api/users/:id", { params: { id } }));
  return {
    items: c.items,
    loaded: c.loaded,
    list: c.list,
    applyLive: c.applyLive,
    upsert: c.upsert,
    clear: c.clear,
    get: (id: string): UserDto | undefined => c.items.value[id],
    async load(): Promise<void> {
      c.replaceAll(await request("GET /api/users"));
    },
    async create(body: NewUser): Promise<UserDto> {
      const doc = await request("POST /api/users", { body });
      c.upsert(doc);
      return doc;
    },
    async update(id: string, body: UserUpdate): Promise<UserDto> {
      return c.track(id, async () => {
        const doc = await request("PATCH /api/users/:id", { params: { id }, body });
        c.upsert(doc);
        return doc;
      });
    },
    async remove(id: string): Promise<void> {
      await request("DELETE /api/users/:id", { params: { id } });
      c.removeLocal(id);
    },
    setPassword: (id: string, body: SetPassword) => request("POST /api/users/:id/password", { params: { id }, body }),
    /** The old $.validator "uniqueEmail" rule, against the loaded users. */
    emailTaken(email: string, exceptId?: string): boolean {
      const needle = email.trim().toLowerCase();
      return c.list.value.some(
        (u) => u._id !== exceptId && u.emails.some((e) => e.address.trim().toLowerCase() === needle),
      );
    },
  };
});
