<script setup lang="ts">
// Target of the reset e-mail: new password -> POST /api/auth/reset-password logs the user in.
import { ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import { ApiError } from "../api/client.js";
import { useSessionStore } from "../stores/session.js";

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const session = useSessionStore();
const password = ref("");
const error = ref("");

async function reset(): Promise<void> {
  error.value = "";
  try {
    await session.resetPassword(String(route.params.token), password.value);
    await router.replace("/");
  } catch (e) {
    error.value =
      e instanceof ApiError && e.status === 400 && e.body.details?.length
        ? e.body.details.map((d) => d.message).join(" ")
        : t("forms.login.passwordReset.alert.errors.tokenNotFound");
  }
}
</script>

<template>
  <div class="container reset-password splash-screen" data-testid="reset-password">
    <div class="row">
      <div class="col-4 offset-4">
        <h3>{{ t("forms.login.passwordReset.alert.name") }}</h3>
        <form @submit.prevent="reset">
          <div class="form-group mb-3">
            <input
              v-model="password"
              class="form-control form-control-lg password"
              type="password"
              name="password"
              data-testid="reset-password-input"
              :placeholder="t('forms.login.passwordReset.alert.passwordPlaceholder')"
            />
          </div>
          <button class="btn btn-lg btn-primary" type="submit" data-testid="reset-password-submit">
            {{ t("forms.login.passwordReset.alert.reset") }}
          </button>
          <div v-if="error" class="text-danger mt-2" data-testid="reset-error">{{ error }}</div>
        </form>
      </div>
    </div>
  </div>
</template>
