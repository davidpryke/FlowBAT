<script setup lang="ts">
// Port of inputExecutingIntervalModal: "Each N minutes".
import { ref } from "vue";
import { MINUTE, intval } from "@flowbat/core";
import ModalDialog from "../layout/ModalDialog.vue";

const props = defineProps<{ executingInterval: number }>();
const emit = defineEmits<{ save: [executingInterval: number]; close: [] }>();
const minutes = ref(String(Math.ceil((props.executingInterval || 0) / MINUTE)));

function submit(): void {
  emit("save", intval(minutes.value) * MINUTE);
}
</script>

<template>
  <ModalDialog size="sm" testid="executing-interval-modal" @close="emit('close')">
    <form class="executing-interval-form" @submit.prevent="submit">
      <div class="input-group mb-3">
        <span class="input-group-text">Each</span>
        <input
          v-model="minutes"
          class="form-control executing-interval-in-minutes"
          type="number"
          min="0"
          name="executingIntervalInMinutes"
          size="5"
          data-testid="executing-interval-minutes"
        />
        <span class="input-group-text">minutes</span>
      </div>
      <div class="text-end">
        <button class="btn btn-default" type="button" @click="emit('close')">Cancel</button>
        <button class="btn btn-primary ms-2" type="submit" data-testid="executing-interval-save">Save</button>
      </div>
    </form>
  </ModalDialog>
</template>
