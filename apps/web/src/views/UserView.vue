<script setup lang="ts">
import { computed, reactive, ref } from "vue";
import { useRoute } from "vue-router";
import { useI18n } from "vue-i18n";
import { groups } from "@flowbat/core";
import type { UserUpdate } from "@flowbat/core/api";
import { errorMessage } from "../api/client.js";
import PasswordChangeField from "../components/forms/PasswordChangeField.vue";
import { useSessionStore } from "../stores/session.js";
import { useUsersStore } from "../stores/users.js";
import NotFoundView from "./NotFoundView.vue";

const { t } = useI18n();
const route = useRoute();
const users = useUsersStore();
const session = useSessionStore();
const id = computed(() => String(route.params._id));
const user = computed(() => users.get(id.value));
const isCurrentUser = computed(() => id.value === session.userId);
const form = reactive({
  email: user.value?.emails[0]?.address ?? "",
  name: user.value?.profile.name ?? "",
  group: String(user.value?.group ?? "analyst"),
});
const saved = ref(false);
const created = computed(() => route.query.created === "1");
const errors = ref<Record<string, string>>({});
const serverError = ref("");

function validate(): boolean {
  const e: Record<string, string> = {};
  const email = form.email.trim();
  if (!isCurrentUser.value) {
    if (!email) e.email = t("forms.profile.messages.email.required");
    else if (!/^[^\s@]+@[^\s@]+\.?[^\s@]*$/.test(email)) e.email = t("forms.profile.messages.email.email");
    else if (users.emailTaken(email, id.value)) e.email = t("forms.profile.messages.email.uniqueEmail");
  }
  if (!form.name.trim()) e.name = t("forms.profile.messages.name.required");
  errors.value = e;
  return Object.keys(e).length === 0;
}

async function save(): Promise<void> {
  serverError.value = "";
  if (!validate()) return;
  // Only the enabled inputs were sent by the original.
  const body: UserUpdate = { name: form.name.trim() };
  if (!isCurrentUser.value) {
    body.email = form.email.trim().toLowerCase();
    body.group = form.group as UserUpdate["group"] as never;
  }
  try {
    await users.update(id.value, body);
    saved.value = true;
    setTimeout(() => (saved.value = false), 2000);
  } catch (e) {
    serverError.value = errorMessage(e);
  }
}
</script>

<template>
  <div v-if="user" class="container-fluid" data-testid="user-page">
    <div class="row">
      <div class="col-12 col-md-6">
        <form class="user-form panel" novalidate @submit.prevent="save">
          <div class="panel-heading">
            <h4 class="panel-title">{{ user.profile.name }}</h4>
          </div>
          <div class="panel-body">
            <div class="form-group mb-3">
              <label class="control-label" for="user-email">{{ t("forms.profile.email") }}</label>
              <input
                id="user-email"
                v-model="form.email"
                class="form-control user-input"
                type="text"
                name="email"
                data-testid="user-email"
                :disabled="isCurrentUser"
              />
              <div v-if="errors.email" class="text-danger">{{ errors.email }}</div>
            </div>
            <div class="form-group mb-3">
              <label class="control-label" for="user-name">{{ t("forms.profile.name") }}</label>
              <input
                id="user-name"
                v-model="form.name"
                class="form-control user-input"
                type="text"
                name="name"
                data-testid="user-name"
              />
              <div v-if="errors.name" class="text-danger">{{ errors.name }}</div>
            </div>
            <div class="form-group mb-3"><PasswordChangeField :user-id="id" /></div>
            <div class="form-group mb-3">
              <label class="control-label" for="user-group">{{ t("forms.profile.group") }}</label>
              <select
                id="user-group"
                v-model="form.group"
                class="form-select user-input"
                name="group"
                data-testid="user-group"
                :disabled="isCurrentUser"
              >
                <option v-for="g in groups()" :key="g" :value="g">{{ t("groups." + g) }}</option>
              </select>
            </div>
            <div v-if="serverError" class="alert alert-danger" data-testid="user-form-error">{{ serverError }}</div>
          </div>
          <div class="panel-footer">
            <button class="btn btn-primary" type="submit" data-testid="user-save">{{ t("interface.save") }}</button>
            <RouterLink class="btn btn-default" to="/users">{{ t("interface.cancel") }}</RouterLink>
            <span v-if="saved" class="notice text-success" data-testid="user-saved">{{
              t("forms.profile.messages.saved")
            }}</span>
            <span v-else-if="created" class="notice text-success" data-testid="user-created">{{
              t("forms.profile.messages.inserted")
            }}</span>
          </div>
        </form>
      </div>
    </div>
  </div>
  <NotFoundView v-else />
</template>
