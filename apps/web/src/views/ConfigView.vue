<script setup lang="ts">
// "config" route (admin). The "setup" route renders this too once setup is done.
import ConfigForm from "../components/forms/ConfigForm.vue";
</script>

<template>
  <div class="container-fluid config" data-testid="config-page">
    <div class="row">
      <div class="col-12">
        <ConfigForm title="SiLK server configuration" check-text="Check connection" />
      </div>
    </div>
  </div>
</template>
