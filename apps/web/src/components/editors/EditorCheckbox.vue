<script setup lang="ts">
defineProps<{ value: boolean | undefined }>();
const emit = defineEmits<{ save: [value: boolean] }>();
</script>

<template>
  <input
    type="checkbox"
    class="form-check-input property-editor"
    :checked="Boolean(value)"
    @change="emit('save', ($event.target as HTMLInputElement).checked)"
  />
</template>
