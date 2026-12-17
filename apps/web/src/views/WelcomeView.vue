<script setup lang="ts">
import { ref } from "vue";
import { useI18n } from "vue-i18n";
import { ApiError } from "../api/client.js";
import ModalDialog from "../components/layout/ModalDialog.vue";
import { useSessionStore } from "../stores/session.js";

const { t } = useI18n();
const session = useSessionStore();
const email = ref("");
const password = ref("");
const error = ref("");
const busy = ref(false);
const forgot = ref(false);
const forgotEmail = ref("");
const forgotMessage = ref("");
const forgotError = ref("");

async function login(): Promise<void> {
  error.value = "";
  busy.value = true;
  try {
    await session.login(email.value, password.value);
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : String(e);
  } finally {
    busy.value = false;
  }
}

async function sendReset(): Promise<void> {
  forgotError.value = "";
  try {
    await session.forgotPassword(forgotEmail.value);
    forgotMessage.value = t("forms.login.passwordForgot.alert.sent");
  } catch (e) {
    forgotError.value = e instanceof ApiError && e.status === 400 ? t("forms.login.passwordForgot.alert.errors.userNotFound") : String(e);
  }
}
</script>

<template>
  <div class="container welcome splash-screen" data-testid="welcome">
    <div class="row">
      <div class="col-4 offset-4">
        <h3>Please login to use FlowBAT:</h3>
        <form role="form" @submit.prevent="login">
          <div class="form-group mb-3">
            <input
              v-model="email"
              class="email form-control form-control-lg"
              type="text"
              placeholder="Email"
              autofocus
              required
              name="email"
              data-testid="login-email"
            />
          </div>
          <div class="form-group mb-3">
            <input
              v-model="password"
              class="password form-control form-control-lg"
              type="password"
              placeholder="Password"
              required
              name="password"
              data-testid="login-password"
            />
          </div>
          <button class="btn btn-lg btn-primary float-end" type="submit" :disabled="busy" data-testid="login-submit">
            Login
          </button>
          <div v-if="error" class="error-container text-danger float-end" data-testid="login-error">{{ error }}</div>
          <a class="forgot-password" href="#" data-testid="forgot-password" @click.prevent="forgot = true">{{
            t("forms.login.passwordForgot.link")
          }}</a>
        </form>
      </div>
    </div>
    <ModalDialog
      v-if="forgot"
      :title="t('forms.login.passwordForgot.alert.name')"
      testid="forgot-modal"
      @close="forgot = false"
    >
      <p v-if="forgotMessage" class="text-success" data-testid="forgot-sent">{{ forgotMessage }}</p>
      <form v-else @submit.prevent="sendReset">
        <input
          v-model="forgotEmail"
          class="form-control email"
          type="text"
          name="email"
          data-testid="forgot-email"
          :placeholder="t('forms.login.passwordForgot.alert.emailPlaceholder')"
        />
        <div v-if="forgotError" class="text-danger mt-2">{{ forgotError }}</div>
      </form>
      <template #footer>
        <button v-if="!forgotMessage" class="btn btn-success reset-button" type="button" data-testid="forgot-submit" @click="sendReset">
          {{ t("forms.login.passwordForgot.alert.reset") }}
        </button>
        <button class="btn btn-default close-button" type="button" @click="forgot = false">
          {{ t("interface.cancel") }}
        </button>
      </template>
    </ModalDialog>
  </div>
</template>
