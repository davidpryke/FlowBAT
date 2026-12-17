<script setup lang="ts">
// Port of newUserForm (jquery.validate rules: email required/valid/unique, name,
// password required, group). The group select is hidden for the first admin.
import { computed, reactive, ref } from "vue";
import { useI18n } from "vue-i18n";
import { groups } from "@flowbat/core";
import type { NewUser } from "@flowbat/core/api";
import { errorMessage } from "../../api/client.js";
import { useUsersStore } from "../../stores/users.js";

const props = defineProps<{
  title: string;
  description?: string;
  submitText: string;
  hideGroup?: boolean;
  hideCancel?: boolean;
  handler: (value: NewUser) => Promise<void>;
}>();
const { t } = useI18n();
const users = useUsersStore();
const form = reactive<NewUser>({ email: "", name: "", password: "", group: "analyst" });
const submitted = ref(false);
const serverError = ref("");
const busy = ref(false);

const errors = computed(() => {
  const e: Record<string, string> = {};
  const email = form.email.trim();
  if (!email) e.email = t("forms.profile.messages.email.required");
  else if (!/^[^\s@]+@[^\s@]+\.?[^\s@]*$/.test(email)) e.email = t("forms.profile.messages.email.email");
  else if (!props.hideGroup && users.emailTaken(email)) e.email = t("forms.profile.messages.email.uniqueEmail");
  if (!form.name.trim()) e.name = t("forms.profile.messages.name.required");
  if (!form.password) e.password = t("forms.profile.messages.password.required");
  return e;
});

async function submit(): Promise<void> {
  submitted.value = true;
  serverError.value = "";
  if (Object.keys(errors.value).length) return;
  busy.value = true;
  try {
    await props.handler({ ...form, email: form.email.trim().toLowerCase(), name: form.name.trim() });
  } catch (e) {
    serverError.value = errorMessage(e);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <form class="user-form panel" novalidate data-testid="user-form" @submit.prevent="submit">
    <div class="panel-heading">
      <h4 class="panel-title">{{ title }}</h4>
      <p v-if="description">{{ description }}</p>
    </div>
    <div class="panel-body">
      <div class="form-group mb-3">
        <label class="control-label" for="user-email">{{ t("forms.profile.email") }}</label>
        <input id="user-email" v-model="form.email" class="form-control user-input" type="text" name="email" data-testid="user-email" />
        <div v-if="submitted && errors.email" class="text-danger">{{ errors.email }}</div>
      </div>
      <div class="form-group mb-3">
        <label class="control-label" for="user-name">{{ t("forms.profile.name") }}</label>
        <input id="user-name" v-model="form.name" class="form-control user-input" type="text" name="name" data-testid="user-name" />
        <div v-if="submitted && errors.name" class="text-danger">{{ errors.name }}</div>
      </div>
      <div class="form-group mb-3">
        <label class="control-label" for="password">{{ t("forms.profile.password") }}</label>
        <input id="password" v-model="form.password" class="form-control user-input" type="password" name="password" data-testid="user-password" />
        <div v-if="submitted && errors.password" class="text-danger">{{ errors.password }}</div>
      </div>
      <div v-if="!hideGroup" class="form-group mb-3">
        <label class="control-label" for="user-group">{{ t("forms.profile.group") }}</label>
        <select id="user-group" v-model="form.group" class="form-select user-input" name="group" data-testid="user-group">
          <option v-for="g in groups()" :key="g" :value="g">{{ t("groups." + g) }}</option>
        </select>
      </div>
      <div v-if="serverError" class="alert alert-danger" data-testid="user-form-error">{{ serverError }}</div>
    </div>
    <div class="panel-footer">
      <button class="btn btn-primary" type="submit" :disabled="busy" data-testid="user-submit">{{ submitText }}</button>
      <RouterLink v-if="!hideCancel" class="btn btn-default cancel" to="/users">{{ t("interface.cancel") }}</RouterLink>
    </div>
  </form>
</template>
