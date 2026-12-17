<script setup lang="ts">
import { computed, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useSessionStore } from "../../stores/session.js";
import { useQueriesStore } from "../../stores/queries.js";
import { useDropdown } from "../../lib/dropdown.js";

const session = useSessionStore();
const queries = useQueriesStore();
const route = useRoute();
const router = useRouter();

const collapsed = ref(true);
const userMenuRoot = ref<HTMLElement | null>(null);
const userMenu = useDropdown(userMenuRoot);

const currentQuery = computed(() => (route.name === "query" ? queries.get(String(route.params._id)) : undefined));
const active = computed(() => ({
  dashboard: route.name === "dashboard",
  quick: route.name === "query" && Boolean(currentQuery.value?.isQuick),
  saved: route.name === "queryList" || (route.name === "query" && currentQuery.value?.isQuick === false),
  ipset: route.meta.nav === "ipset",
  tuple: route.meta.nav === "tuple",
}));

async function logout(): Promise<void> {
  userMenu.close();
  await session.logout();
  await router.push("/");
}

function toggleNightMode(): void {
  document.documentElement.classList.toggle("night-mode");
}
</script>

<template>
  <nav class="navbar navbar-expand-md navbar-main" role="navigation" data-testid="navbar">
    <div class="container-fluid">
      <RouterLink class="navbar-brand" to="/"><img src="/images/logo.png" alt="FlowBAT" /></RouterLink>
      <button class="navbar-toggler" type="button" aria-label="Toggle navigation" @click="collapsed = !collapsed">
        <span class="navbar-toggler-icon" />
      </button>
      <div id="top-navbar-collapse" class="collapse navbar-collapse" :class="{ show: !collapsed }">
        <ul class="navbar-nav me-auto">
          <li class="nav-item" :class="{ active: active.dashboard }">
            <RouterLink class="nav-link" to="/" data-testid="nav-dashboard">Dashboard</RouterLink>
          </li>
          <li class="nav-item" :class="{ active: active.quick }">
            <RouterLink class="nav-link" to="/query/create/quick" data-testid="nav-quick-query">Quick Query</RouterLink>
          </li>
          <li class="nav-item" :class="{ active: active.saved }">
            <RouterLink class="nav-link" to="/query/list" data-testid="nav-saved-queries">Saved Queries</RouterLink>
          </li>
          <li class="nav-item" :class="{ active: active.ipset }">
            <RouterLink class="nav-link" to="/ipset/list" data-testid="nav-ipsets">IP Sets</RouterLink>
          </li>
          <li class="nav-item" :class="{ active: active.tuple }">
            <RouterLink class="nav-link" to="/tuple/list" data-testid="nav-tuples">Tuple Files</RouterLink>
          </li>
        </ul>
        <ul class="navbar-nav">
          <li ref="userMenuRoot" class="nav-item dropdown">
            <a class="nav-link dropdown-toggle" href="#" data-testid="nav-user-menu" @click.prevent="userMenu.toggle()">
              {{ session.user?.profile.name }}
            </a>
            <ul class="dropdown-menu dropdown-menu-end" :class="{ show: userMenu.open.value }" @click="userMenu.close()">
              <template v-if="session.isAdmin">
                <li><RouterLink class="dropdown-item" to="/users" data-testid="nav-users">User administration</RouterLink></li>
                <li>
                  <RouterLink class="dropdown-item" to="/config" data-testid="nav-config">SiLK server configuration</RouterLink>
                </li>
              </template>
              <li v-else><RouterLink class="dropdown-item" to="/profile" data-testid="nav-profile">Profile</RouterLink></li>
              <li><RouterLink class="dropdown-item" to="/help" data-testid="nav-help">Help</RouterLink></li>
              <li><hr class="dropdown-divider" /></li>
              <li><a class="dropdown-item" href="#" data-testid="nav-logout" @click.prevent="logout">Logout</a></li>
            </ul>
          </li>
          <li class="nav-item">
            <button
              id="nightMode"
              class="btn btn-primary"
              type="button"
              title="Night mode"
              style="margin-top: 0.5em; margin-right: 0.5em"
              @click="toggleNightMode"
            >
              <i class="fa-regular fa-sun" />/<i class="fa-regular fa-moon" />
            </button>
          </li>
        </ul>
      </div>
    </div>
  </nav>
</template>
