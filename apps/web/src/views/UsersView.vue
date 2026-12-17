<script setup lang="ts">
import { ref } from "vue";
import { useI18n } from "vue-i18n";
import { errorMessage } from "../api/client.js";
import ModalDialog from "../components/layout/ModalDialog.vue";
import { useSessionStore } from "../stores/session.js";
import { useUsersStore } from "../stores/users.js";
import type { UserDto } from "@flowbat/core/api";

const { t } = useI18n();
const users = useUsersStore();
const session = useSessionStore();
const toRemove = ref<UserDto | null>(null);
const error = ref("");

async function remove(): Promise<void> {
  const u = toRemove.value;
  if (!u) return;
  try {
    await users.remove(u._id);
    toRemove.value = null;
  } catch (e) {
    error.value = errorMessage(e);
  }
}
</script>

<template>
  <div class="container-fluid" data-testid="users-page">
    <div class="row">
      <div class="col-12">
        <table class="table table-striped">
          <thead>
            <tr>
              <th>{{ t("users.fields.name") }}</th>
              <th>{{ t("users.fields.email") }}</th>
              <th>{{ t("users.fields.group") }}</th>
              <th>{{ t("users.fields.actions") }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="u in users.list" :key="u._id" :data-testid="'user-row-' + (u.emails[0]?.address ?? u._id)">
              <td>
                <RouterLink :to="'/users/' + u._id">{{ u.profile.name }}</RouterLink>
              </td>
              <td>{{ u.emails[0]?.address }}</td>
              <td>{{ t("groups." + (u.group ?? "")) }}</td>
              <td>
                <RouterLink class="btn btn-primary btn-sm edit-link" :to="'/users/' + u._id">
                  <i class="fa-solid fa-pencil" /> {{ t("interface.update") }}
                </RouterLink>
                <button
                  class="btn btn-default btn-sm remove-button ms-1"
                  type="button"
                  data-testid="remove-user"
                  :disabled="session.userId === u._id"
                  @click="toRemove = u"
                >
                  <i class="fa-regular fa-trash-can" /> {{ t("interface.remove") }}
                </button>
              </td>
            </tr>
          </tbody>
        </table>
        <RouterLink class="btn btn-primary" to="/users/new" data-testid="add-user">{{ t("interface.insert") }}</RouterLink>
      </div>
    </div>
    <ModalDialog v-if="toRemove" :title="t('users.removeAlert.name')" testid="remove-user-modal" @close="toRemove = null">
      <p>{{ t("users.removeAlert.description") }}</p>
      <div v-if="error" class="text-danger">{{ error }}</div>
      <template #footer>
        <button class="btn btn-danger remove-button" type="button" data-testid="confirm-remove-user" @click="remove">
          <i class="fa-regular fa-trash-can" /> {{ t("users.removeAlert.remove") }}
        </button>
        <button class="btn btn-default close-button" type="button" @click="toRemove = null">
          <i class="fa-solid fa-xmark" /> {{ t("interface.cancel") }}
        </button>
      </template>
    </ModalDialog>
  </div>
</template>
