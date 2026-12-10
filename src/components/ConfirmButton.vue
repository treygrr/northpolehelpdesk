<script setup lang="ts">
// A button for actions that can't be undone: the first click arms it, the second one acts.
import { ref } from "vue";

defineProps<{ confirmText: string }>();

const emit = defineEmits<{ confirm: [] }>();
const armed = ref(false);

function click() {
  if (!armed.value) {
    armed.value = true;
    return;
  }

  armed.value = false;
  emit("confirm");
}
</script>

<template>
  <button type="button" @click="click">
    <template v-if="armed">{{ confirmText }}</template>
    <slot v-else />
  </button>
</template>
