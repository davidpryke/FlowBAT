<script setup lang="ts">
import { useSessionStore } from "../../stores/session.js";
const session = useSessionStore();
</script>

<template>
  <footer class="footer">
    <div class="container">
      <h6 class="text-center" data-testid="version">{{ session.version }}</h6>
    </div>
  </footer>
</template>
