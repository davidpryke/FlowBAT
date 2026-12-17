// The logged-in user, the first-run setup status and the data lifecycle:
// boot (csrf + setup status + me), login/logout, loading every collection the
// user can see and keeping it current over /api/live (API.md §5).

import { defineStore } from "pinia";
import { computed, ref, shallowRef } from "vue";
import { hasRole } from "@flowbat/core";
import type { LiveServerMessage, SetupAdmin, SetupStatus, UserDto } from "@flowbat/core/api";
import { ApiError, ensureCsrf, onUnauthorized, request, resetCsrf } from "../api/client.js";
import { LiveConnection } from "../api/live.js";
import type { LiveOptions, LiveStatus } from "../api/live.js";
import { useConfigStore } from "./config.js";
import { useQueriesStore } from "./queries.js";
import { useIPSetsStore, useTuplesStore } from "./sets.js";
import { useUsersStore } from "./users.js";

/** Options for tests: a fake WebSocket, or no live connection at all. */
export const liveSettings: { enabled: boolean; options: LiveOptions } = { enabled: true, options: {} };

export const useSessionStore = defineStore("session", () => {
  const user = ref<UserDto | null>(null);
  const setup = ref<SetupStatus>({ isSetupComplete: true, hasUsers: true });
  const booted = ref(false);
  const dataLoaded = ref(false);
  const version = ref("");
  const liveStatus = ref<LiveStatus>("idle");
  const live = shallowRef<LiveConnection | null>(null);
  let unsubscribe: (() => void) | null = null;

  const isAdmin = computed(() => hasRole(user.value as Parameters<typeof hasRole>[0], "admin"));
  const userId = computed(() => user.value?._id ?? null);

  async function refreshSetup(): Promise<SetupStatus> {
    setup.value = await request("GET /api/setup/status");
    return setup.value;
  }

  async function boot(): Promise<void> {
    if (booted.value) return;
    unsubscribe ??= onUnauthorized(() => {
      if (user.value) void clearLocal();
    });
    try {
      await ensureCsrf();
      await refreshSetup();
      const me = await request("GET /api/auth/me");
      user.value = me.user;
      if (user.value) await startData();
    } finally {
      booted.value = true;
    }
    request("GET /api/health").then(
      (h) => (version.value = h.version),
      () => undefined,
    );
  }

  async function loadAll(): Promise<void> {
    const loads: Promise<unknown>[] = [
      useQueriesStore().load(),
      useIPSetsStore().load(),
      useTuplesStore().load(),
    ];
    if (isAdmin.value) loads.push(useUsersStore().load(), useConfigStore().load());
    await Promise.all(loads);
    dataLoaded.value = true;
  }

  function handleLive(message: LiveServerMessage): void {
    if (message.type !== "changed") return;
    switch (message.collection) {
      case "queries":
        useQueriesStore().applyLive(message.id, message.doc);
        break;
      case "ipsets":
        useIPSetsStore().applyLive(message.id, message.doc);
        break;
      case "tuples":
        useTuplesStore().applyLive(message.id, message.doc);
        break;
      case "users":
        if (message.id === user.value?._id) {
          if (message.doc) user.value = message.doc;
          else void clearLocal();
        }
        if (isAdmin.value) useUsersStore().applyLive(message.id, message.doc);
        break;
      case "config":
        if (isAdmin.value) useConfigStore().applyLive(message.doc);
        break;
    }
  }

  async function startData(): Promise<void> {
    await loadAll();
    if (!liveSettings.enabled) return;
    live.value?.stop();
    live.value = new LiveConnection(
      {
        onMessage: handleLive,
        onReconnect: () => {
          // Messages sent while disconnected are lost: re-fetch everything.
          void refreshAfterReconnect();
        },
        onUnauthorized: () => void clearLocal(),
        onStatus: (s) => (liveStatus.value = s),
      },
      liveSettings.options,
    );
    live.value.start();
  }

  async function refreshAfterReconnect(): Promise<void> {
    try {
      const me = await request("GET /api/auth/me");
      if (!me.user) return clearLocal();
      user.value = me.user;
      await Promise.all([refreshSetup(), loadAll()]);
    } catch {
      // The next reconnect retries.
    }
  }

  /** share.loginCallback: store the browser locale once, acknowledge the first login. */
  function afterLogin(u: UserDto): void {
    if (!u.profile?.locale) {
      const locale = (navigator.language || "en").replace(/[^A-Za-z0-9_-]/g, "") || "en";
      request("PATCH /api/auth/me/profile", { body: { locale } }).then(
        (r) => (user.value = r.user),
        () => undefined,
      );
    }
    if (u.isNew) {
      setTimeout(() => {
        request("PATCH /api/auth/me/profile", { body: { isNew: false } }).then(
          (r) => (user.value = r.user),
          () => undefined,
        );
      }, 1000);
    }
  }

  async function loggedIn(u: UserDto): Promise<void> {
    resetCsrf();
    user.value = u;
    await refreshSetup();
    await startData();
    afterLogin(u);
  }

  async function login(email: string, password: string): Promise<void> {
    const res = await request("POST /api/auth/login", { body: { email: email.trim().toLowerCase(), password } });
    await loggedIn(res.user);
  }

  async function setupAdmin(body: SetupAdmin): Promise<void> {
    const res = await request("POST /api/setup/admin", { body });
    await loggedIn(res.user);
  }

  async function resetPassword(token: string, password: string): Promise<void> {
    const res = await request("POST /api/auth/reset-password", { body: { token, password } });
    await loggedIn(res.user);
  }

  async function forgotPassword(email: string): Promise<void> {
    await request("POST /api/auth/forgot-password", { body: { email: email.trim().toLowerCase() } });
  }

  async function clearLocal(): Promise<void> {
    live.value?.stop();
    live.value = null;
    user.value = null;
    dataLoaded.value = false;
    useQueriesStore().clear();
    useIPSetsStore().clear();
    useTuplesStore().clear();
    useUsersStore().clear();
    useConfigStore().clear();
    resetCsrf();
    try {
      await refreshSetup();
    } catch {
      // keep the previous status
    }
  }

  async function logout(): Promise<void> {
    try {
      await request("POST /api/auth/logout");
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
    }
    await clearLocal();
  }

  async function updateProfile(body: { numRecs?: number }): Promise<void> {
    if (user.value && body.numRecs !== undefined) {
      user.value = { ...user.value, profile: { ...user.value.profile, numRecs: body.numRecs } };
    }
    const res = await request("PATCH /api/auth/me/profile", { body });
    user.value = res.user;
  }

  async function addToDashboard(queryId: string): Promise<void> {
    const res = await request("PUT /api/auth/me/dashboard/:queryId", { params: { queryId } });
    user.value = res.user;
  }

  async function removeFromDashboard(queryId: string): Promise<void> {
    if (user.value) {
      const ids = user.value.profile.dashboardQueryIds.filter((id) => id !== queryId);
      user.value = { ...user.value, profile: { ...user.value.profile, dashboardQueryIds: ids } };
    }
    const res = await request("DELETE /api/auth/me/dashboard/:queryId", { params: { queryId } });
    user.value = res.user;
  }

  async function completeSetup(): Promise<void> {
    setup.value = await request("POST /api/setup/complete");
  }

  return {
    user,
    userId,
    setup,
    booted,
    dataLoaded,
    version,
    liveStatus,
    isAdmin,
    boot,
    refreshSetup,
    login,
    logout,
    setupAdmin,
    resetPassword,
    forgotPassword,
    updateProfile,
    addToDashboard,
    removeFromDashboard,
    completeSetup,
    loadAll,
    handleLive,
  };
});
