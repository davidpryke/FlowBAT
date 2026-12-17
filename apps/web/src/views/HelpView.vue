<script setup lang="ts">
// The help page body is static HTML converted from client/templates/help/help.html.jade.
import helpBody from "./help-body.html.txt?raw";
</script>

<template>
  <!-- eslint-disable-next-line vue/no-v-html -- static, build-time HTML -->
  <div class="container-fluid help" data-testid="help-page" v-html="helpBody" />
</template>
