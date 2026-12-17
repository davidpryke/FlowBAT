<script setup lang="ts">
import PasswordChangeField from "../components/forms/PasswordChangeField.vue";
import { useSessionStore } from "../stores/session.js";

const session = useSessionStore();
</script>

<template>
  <div class="container-fluid" data-testid="profile-page">
    <div class="row">
      <div class="col-12 col-md-6">
        <div class="panel">
          <div class="panel-heading"><h4 class="panel-title">Profile settings</h4></div>
          <div class="panel-body"><PasswordChangeField v-if="session.userId" :user-id="session.userId" /></div>
        </div>
      </div>
    </div>
  </div>
</template>
