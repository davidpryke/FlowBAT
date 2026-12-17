<script setup lang="ts">
import { useI18n } from "vue-i18n";
import NewUserForm from "../components/forms/NewUserForm.vue";
import { useSessionStore } from "../stores/session.js";

const { t } = useI18n();
const session = useSessionStore();

async function create(v: { email: string; name: string; password: string }): Promise<void> {
  await session.setupAdmin({ email: v.email, name: v.name, password: v.password });
}
</script>

<template>
  <div class="container setup-admin-account splash-screen" data-testid="setup-admin">
    <div class="row">
      <div class="col-6 offset-3">
        <NewUserForm
          title="Welcome to FlowBAT!"
          description="Please create the administrator account:"
          :submit-text="t('interface.create')"
          hide-group
          hide-cancel
          :handler="create"
        />
      </div>
    </div>
  </div>
</template>
