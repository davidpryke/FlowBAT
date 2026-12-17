<script setup lang="ts">
// Port of the configForm template and share.checkConnection: fields are saved
// automatically (PATCH /api/config); the button saves the form explicitly, then
// runs POST /api/check-connection.
import { computed, ref } from "vue";
import { ApiError, errorMessage } from "../../api/client.js";
import EditorCheckbox from "../editors/EditorCheckbox.vue";
import EditorInput from "../editors/EditorInput.vue";
import { useConfigStore } from "../../stores/config.js";
import type { ConfigUpdate } from "@flowbat/core/api";

const props = defineProps<{
  title: string;
  description?: string;
  checkText: string;
  /** Setup wizard: hides "Fields are saved automatically". */
  setup?: boolean;
}>();
const emit = defineEmits<{ checked: [] }>();

const store = useConfigStore();
const checking = ref(false);
const success = ref(false);
const failure = ref("");
const formError = ref("");

async function save(body: ConfigUpdate): Promise<void> {
  formError.value = "";
  try {
    await store.update(body);
  } catch (e) {
    formError.value = errorMessage(e);
    await store.load().catch(() => undefined);
  }
}

// The server validates the merged document, so SSH mode can only be saved together
// with a host, port and user. Ticking the box first only shows the fields; the
// values typed meanwhile are held here and sent in one PATCH once they are complete.
const pending = ref<ConfigUpdate | null>(null);
type SshField = "host" | "port" | "user" | "identityFile";
const showSsh = computed(() => Boolean(store.config?.isSSH) || pending.value !== null);
const sshValue = (field: SshField): string | undefined => pending.value?.[field] ?? store.config?.[field];

async function onSsh(enabled: boolean): Promise<void> {
  if (!enabled) {
    pending.value = null;
    return save({ isSSH: false });
  }
  const c = store.config;
  if (c?.host && c.port && c.user) return save({ isSSH: true });
  pending.value = {};
}

async function saveSsh(field: SshField, value: string): Promise<void> {
  if (!pending.value) return save({ [field]: value });
  pending.value = { ...pending.value, [field]: value };
  const merged = { ...store.config, ...pending.value };
  if (merged.host && merged.port && merged.user) {
    const body: ConfigUpdate = { isSSH: true, ...pending.value };
    pending.value = null;
    await save(body);
  }
}

async function check(): Promise<void> {
  const c = store.config;
  if (!c) return;
  if (pending.value) {
    formError.value = "Host, port and user are required in SSH mode.";
    return;
  }
  checking.value = true;
  success.value = false;
  failure.value = "";
  formError.value = "";
  try {
    // Explicit saving mitigates values that were pasted but not yet saved.
    const body: ConfigUpdate = {
      isSSH: Boolean(c.isSSH),
      siteConfigFile: c.siteConfigFile ?? "",
      dataRootdir: c.dataRootdir ?? "",
      dataTempdir: c.dataTempdir ?? "",
    };
    if (c.isSSH) Object.assign(body, { host: c.host ?? "", port: c.port ?? "", user: c.user ?? "", identityFile: c.identityFile ?? "" });
    await store.update(body);
    await store.checkConnection();
    success.value = true;
    emit("checked");
  } catch (e) {
    if (e instanceof ApiError && e.status === 400) formError.value = errorMessage(e);
    else failure.value = errorMessage(e);
  } finally {
    checking.value = false;
  }
}
void props;
</script>

<template>
  <form v-if="store.config" class="config-form panel" data-testid="config-form" @submit.prevent>
    <div class="panel-heading">
      <h4 class="panel-title">{{ title }}</h4>
      <p v-if="description">{{ description }}</p>
    </div>
    <div class="panel-body">
      <div class="form-check mb-3">
        <label class="form-check-label">
          <EditorCheckbox
            :value="showSsh"
            data-testid="config-isSSH"
            @save="onSsh"
          />
          Use SSH for connecting to server
        </label>
      </div>
      <template v-if="showSsh">
        <div class="form-group mb-3">
          <label class="control-label">SiLK Server IP Address</label>
          <EditorInput :value="sshValue('host')" data-testid="config-host" @save="(v) => saveSsh('host', v)" />
        </div>
        <div class="form-group mb-3">
          <label class="control-label">SiLK Server Port</label>
          <EditorInput :value="sshValue('port')" data-testid="config-port" @save="(v) => saveSsh('port', v)" />
        </div>
        <div class="form-group mb-3">
          <label class="control-label">SiLK Server User Account</label>
          <EditorInput :value="sshValue('user')" data-testid="config-user" @save="(v) => saveSsh('user', v)" />
        </div>
        <div class="form-group mb-3">
          <label class="control-label">SSH Private Key (Full Local System File Path)</label>
          <EditorInput
            :value="sshValue('identityFile')"
            data-testid="config-identityFile"
            @save="(v) => saveSsh('identityFile', v)"
          />
        </div>
      </template>
      <div class="form-group mb-3">
        <label class="control-label">SiLK Site Configuration File (Full Server File Path)</label>
        <EditorInput
          :value="store.config.siteConfigFile"
          data-testid="config-siteConfigFile"
          @save="(v) => save({ siteConfigFile: v })"
        />
      </div>
      <div class="form-group mb-3">
        <label class="control-label">SiLK Root Directory (Full Server File Path)</label>
        <EditorInput
          :value="store.config.dataRootdir"
          data-testid="config-dataRootdir"
          @save="(v) => save({ dataRootdir: v })"
        />
      </div>
      <div class="form-group mb-3">
        <label class="control-label">Temporary Storage Directory (Full Server File Path)</label>
        <EditorInput
          :value="store.config.dataTempdir"
          data-testid="config-dataTempdir"
          @save="(v) => save({ dataTempdir: v })"
        />
      </div>
      <div v-if="formError" class="alert alert-danger" role="alert" data-testid="config-error">
        <pre class="mb-0">{{ formError }}</pre>
      </div>
    </div>
    <div class="panel-footer">
      <p v-if="!setup" class="text-muted fields-saved-automatically">Fields are saved automatically</p>
      <button class="check-connection btn btn-primary" type="button" data-testid="check-connection" :disabled="checking" @click="check">
        <i class="fa-solid fa-fw" :class="checking ? 'fa-spinner fa-spin' : 'fa-bolt'" />
        {{ checkText }}
      </button>
      <span v-if="success" class="connection-success-notice notice text-success" data-testid="connection-success"
        >Success!</span
      >
      <div
        v-if="failure"
        class="connection-failure-notice notice alert alert-danger"
        role="alert"
        data-testid="connection-failure"
      >
        <strong>Oh snap!</strong>
        <pre>{{ failure }}</pre>
      </div>
    </div>
  </form>
</template>
