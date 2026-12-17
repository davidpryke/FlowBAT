<script setup lang="ts">
// Port of passwordChangeField + changePasswordAlert. Changing your own password
// asks for the current one (server rule); an admin changing someone else's does not.
import { ref } from "vue";
import { useI18n } from "vue-i18n";
import { ApiError, errorMessage, request } from "../../api/client.js";
import ModalDialog from "../layout/ModalDialog.vue";
import { useSessionStore } from "../../stores/session.js";

const props = defineProps<{ userId: string }>();
const { t } = useI18n();
const session = useSessionStore();
const open = ref(false);
const current = ref("");
const password = ref("");
const error = ref("");
const done = ref(false);

const isSelf = () => session.userId === props.userId;

function show(): void {
  current.value = "";
  password.value = "";
  error.value = "";
  open.value = true;
}

async function change(): Promise<void> {
  if (!password.value) return;
  error.value = "";
  try {
    await request("POST /api/users/:id/password", {
      params: { id: props.userId },
      body: isSelf() ? { password: password.value, currentPassword: current.value } : { password: password.value },
    });
    open.value = false;
    done.value = true;
    setTimeout(() => (done.value = false), 3000);
  } catch (e) {
    if (e instanceof ApiError && e.body.details?.some((d) => d.path[0] === "currentPassword")) {
      error.value = t("forms.profile.passwordChange.alert.errors.incorrectPassword");
    } else error.value = errorMessage(e);
  }
}
</script>

<template>
  <div>
    <label class="control-label" for="password">{{ t("forms.profile.password") }}</label>
    <div class="input-group">
      <input id="password" class="form-control input-password" type="text" value="******" readonly disabled />
      <button class="btn btn-primary change-password" type="button" data-testid="change-password" @click="show">
        {{ t("forms.profile.passwordChange.link") }}
      </button>
    </div>
    <span v-if="done" class="notice text-success" data-testid="password-changed">Password changed</span>
    <ModalDialog
      v-if="open"
      :title="t('forms.profile.passwordChange.alert.name')"
      testid="password-modal"
      @close="open = false"
    >
      <form class="change-password-form" @submit.prevent="change">
        <div v-if="isSelf()" class="form-group mb-3">
          <input
            v-model="current"
            class="form-control"
            type="password"
            name="currentPassword"
            data-testid="current-password"
            :placeholder="t('forms.profile.passwordChange.alert.oldPasswordPlaceholder')"
          />
        </div>
        <div class="form-group">
          <input
            v-model="password"
            class="form-control new-password"
            type="password"
            name="newPassword"
            data-testid="new-password"
            :placeholder="t('forms.profile.passwordChange.alert.newPasswordPlaceholder')"
          />
        </div>
        <div v-if="error" class="text-danger mt-2" data-testid="password-error">{{ error }}</div>
      </form>
      <template #footer>
        <button class="btn btn-success change-button" type="button" data-testid="password-submit" @click="change">
          {{ t("forms.profile.passwordChange.alert.change") }}
        </button>
        <button class="btn btn-default close-button" type="button" @click="open = false">
          {{ t("interface.cancel") }}
        </button>
      </template>
    </ModalDialog>
  </div>
</template>
