<script setup lang="ts">
import { useRouter } from "vue-router";
import ConfigForm from "../components/forms/ConfigForm.vue";
import { useSessionStore } from "../stores/session.js";

const session = useSessionStore();
const router = useRouter();

function firstName(): string {
  return (session.user?.profile.name ?? "").split(" ")[0] ?? "";
}

async function finish(): Promise<void> {
  await session.completeSetup();
  await router.push("/");
}
</script>

<template>
  <div class="container setup-config splash-screen" data-testid="setup-config">
    <div class="row">
      <div class="col-6 offset-3">
        <ConfigForm
          :title="'Nice to meet you, ' + firstName() + '!'"
          description="Please configure your FlowBAT installation:"
          check-text="Finish setup"
          setup
          @checked="finish"
        />
      </div>
    </div>
  </div>
</template>
