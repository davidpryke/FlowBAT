<script setup lang="ts">
defineProps<{ value: string; current: string | undefined; name: string }>();
const emit = defineEmits<{ save: [value: string] }>();
</script>

<template>
  <input
    type="radio"
    class="form-check-input property-editor"
    :name="name"
    :value="value"
    :checked="current === value"
    @change="emit('save', value)"
  />
</template>
