// Placeholder router (Plan B stage B1). The web agent ports client/routing.coffee here.
import { createRouter, createWebHistory } from "vue-router";
import PlaceholderPage from "./PlaceholderPage.vue";

export const router = createRouter({
  history: createWebHistory(),
  routes: [{ path: "/:pathMatch(.*)*", component: PlaceholderPage }],
});
