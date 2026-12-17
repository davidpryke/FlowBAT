// Port of client/routing.coffee. Route names and paths are the originals
// (SPA_ROUTES in @flowbat/core/api) plus /reset-password/:token.
//
// The original onBeforeAction hooks did not redirect; they rendered another
// template in place of the requested one and kept the URL, so the user landed on
// the requested page after logging in. `gateFor()` reproduces that and App.vue
// renders the gate view instead of <RouterView>:
//   1. no session: setup incomplete and no users -> setupAdminAccount, else welcome
//   2. logged in, setup incomplete, route is not "setup" -> setupConfig
//   3. "dataNotFound": admin-only routes render notFound for non-admins.

import { createRouter, createWebHistory } from "vue-router";
import type { RouteLocationNormalized, RouteRecordRaw, RouterHistory } from "vue-router";
import { SPA_ROUTES } from "@flowbat/core/api";
import { useSessionStore } from "./stores/session.js";

declare module "vue-router" {
  interface RouteMeta {
    /** Admin only: others see notFound (the original data() returned null). */
    admin?: boolean;
    /** Rendered without a session (no gate). */
    public?: boolean;
    /** Navbar highlighting group. */
    nav?: "dashboard" | "query" | "ipset" | "tuple";
  }
}


export const routes: RouteRecordRaw[] = [
  { name: "dashboard", path: SPA_ROUTES.dashboard, component: () => import("./views/DashboardView.vue"), meta: { nav: "dashboard" } },
  { name: "createQuery", path: SPA_ROUTES.createQuery, component: () => import("./views/QueryCreateView.vue") },
  { name: "queryList", path: SPA_ROUTES.queryList, component: () => import("./views/QueryListView.vue"), meta: { nav: "query" } },
  { name: "removeQuery", path: SPA_ROUTES.removeQuery, component: () => import("./views/RemoveView.vue"), props: { kind: "query" } },
  { name: "query", path: SPA_ROUTES.query, component: () => import("./views/QueryView.vue"), meta: { nav: "query" } },
  { name: "createIPSet", path: SPA_ROUTES.createIPSet, component: () => import("./views/SetCreateView.vue"), props: { kind: "ipset" }, meta: { nav: "ipset" } },
  { name: "ipsetList", path: SPA_ROUTES.ipsetList, component: () => import("./views/SetListView.vue"), props: { kind: "ipset" }, meta: { nav: "ipset" } },
  { name: "removeIPSet", path: SPA_ROUTES.removeIPSet, component: () => import("./views/RemoveView.vue"), props: { kind: "ipset" } },
  { name: "ipset", path: SPA_ROUTES.ipset, component: () => import("./views/SetView.vue"), props: { kind: "ipset" }, meta: { nav: "ipset" } },
  { name: "createTuple", path: SPA_ROUTES.createTuple, component: () => import("./views/SetCreateView.vue"), props: { kind: "tuple" }, meta: { nav: "tuple" } },
  { name: "tupleList", path: SPA_ROUTES.tupleList, component: () => import("./views/SetListView.vue"), props: { kind: "tuple" }, meta: { nav: "tuple" } },
  { name: "removeTuple", path: SPA_ROUTES.removeTuple, component: () => import("./views/RemoveView.vue"), props: { kind: "tuple" } },
  { name: "tuple", path: SPA_ROUTES.tuple, component: () => import("./views/SetView.vue"), props: { kind: "tuple" }, meta: { nav: "tuple" } },
  { name: "config", path: SPA_ROUTES.config, component: () => import("./views/ConfigView.vue"), meta: { admin: true } },
  { name: "help", path: SPA_ROUTES.help, component: () => import("./views/HelpView.vue") },
  { name: "users", path: SPA_ROUTES.users, component: () => import("./views/UsersView.vue"), meta: { admin: true } },
  { name: "newUser", path: SPA_ROUTES.newUser, component: () => import("./views/NewUserView.vue"), meta: { admin: true } },
  { name: "user", path: SPA_ROUTES.user, component: () => import("./views/UserView.vue"), meta: { admin: true } },
  { name: "profile", path: SPA_ROUTES.profile, component: () => import("./views/ProfileView.vue") },
  // "setup": once a user exists it renders the config page (admins only).
  { name: "setup", path: SPA_ROUTES.setup, component: () => import("./views/ConfigView.vue"), meta: { admin: true } },
  {
    name: "resetPassword",
    path: SPA_ROUTES.resetPassword,
    component: () => import("./views/ResetPasswordView.vue"),
    meta: { public: true },
  },
  { name: "notFound", path: "/:pathMatch(.*)*", component: () => import("./views/NotFoundView.vue") },
];

export type GateView = "loading" | "setupAdmin" | "welcome" | "setupConfig" | "notFound" | null;

export interface GateState {
  booted: boolean;
  user: { group?: string } | null;
  isAdmin: boolean;
  setup: { isSetupComplete: boolean; hasUsers: boolean };
  dataLoaded: boolean;
}

/** What to render instead of the route's own component (null = the route itself). */
export function gateFor(state: GateState, route: Pick<RouteLocationNormalized, "name" | "meta">): GateView {
  if (!state.booted) return "loading";
  if (route.meta.public) return null;
  if (!state.user) {
    return !state.setup.isSetupComplete && !state.setup.hasUsers ? "setupAdmin" : "welcome";
  }
  if (!state.setup.isSetupComplete && route.name !== "setup") return "setupConfig";
  if (!state.dataLoaded) return "loading";
  if (route.meta.admin && !state.isAdmin) return "notFound";
  return null;
}

export function createAppRouter(history: RouterHistory = createWebHistory()) {
  const router = createRouter({ history, routes });
  router.beforeEach(async () => {
    // The guards need the session and setup status (fast-render equivalent).
    const session = useSessionStore();
    if (!session.booted) await session.boot().catch(() => undefined);
    return true;
  });
  router.afterEach((to) => {
    document.title = pageTitle(to);
  });
  return router;
}

const TITLES: Record<string, string> = {
  dashboard: "Dashboard",
  queryList: "Saved Queries",
  query: "Query",
  ipsetList: "IP Sets",
  createIPSet: "New IP Set",
  ipset: "IP Set",
  tupleList: "Tuple Files",
  createTuple: "New Tuple File",
  tuple: "Tuple File",
  config: "SiLK server configuration",
  setup: "Setup",
  help: "Help",
  users: "User administration",
  newUser: "New user",
  user: "User",
  profile: "Profile",
  resetPassword: "Reset password",
};

/** share.setPageTitle */
export function pageTitle(route: Pick<RouteLocationNormalized, "name">): string {
  const title = TITLES[String(route.name)];
  return title ? title + " - FlowBAT" : "FlowBAT";
}
