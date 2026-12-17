<script setup lang="ts">
// The "layout" template: navbar and footer only for logged-in users, and the
// router guards of client/routing.coffee rendered in place (see gateFor()).
import { computed } from "vue";
import { useRoute } from "vue-router";
import { gateFor } from "./router.js";
import { useSessionStore } from "./stores/session.js";
import AppNavbar from "./components/layout/AppNavbar.vue";
import AppFooter from "./components/layout/AppFooter.vue";
import LoadingView from "./components/layout/LoadingView.vue";
import NotFoundView from "./views/NotFoundView.vue";
import WelcomeView from "./views/WelcomeView.vue";
import SetupAdminView from "./views/SetupAdminView.vue";
import SetupConfigView from "./views/SetupConfigView.vue";

const session = useSessionStore();
const route = useRoute();

const gate = computed(() =>
  gateFor(
    {
      booted: session.booted,
      user: session.user,
      isAdmin: session.isAdmin,
      setup: session.setup,
      dataLoaded: session.dataLoaded,
    },
    route,
  ),
);
const showChrome = computed(() => Boolean(session.user) && !route.meta.public);
</script>

<template>
  <AppNavbar v-if="showChrome" />
  <main class="flowbat-main" :data-testid="'gate-' + (gate ?? 'route')">
    <LoadingView v-if="gate === 'loading'" />
    <SetupAdminView v-else-if="gate === 'setupAdmin'" />
    <WelcomeView v-else-if="gate === 'welcome'" />
    <SetupConfigView v-else-if="gate === 'setupConfig'" />
    <NotFoundView v-else-if="gate === 'notFound'" />
    <RouterView v-else :key="route.fullPath" />
  </main>
  <AppFooter v-if="showChrome" />
</template>
