<script setup lang="ts">
import { useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import type { NewUser } from "@flowbat/core/api";
import NewUserForm from "../components/forms/NewUserForm.vue";
import { useUsersStore } from "../stores/users.js";

const { t } = useI18n();
const router = useRouter();
const users = useUsersStore();

async function create(v: NewUser): Promise<void> {
  const u = await users.create(v);
  await router.push({ path: "/users/" + u._id, query: { created: "1" } });
}
</script>

<template>
  <div class="container-fluid" data-testid="new-user">
    <div class="row">
      <div class="col-12 col-md-6">
        <NewUserForm title="New user" :submit-text="t('interface.insert')" :handler="create" />
      </div>
    </div>
  </div>
</template>
