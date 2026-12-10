<script setup lang="ts">
defineProps<{ title: string; text?: string }>();
</script>

<template>
  <div class="head">
    <div>
      <h2>{{ title }}</h2>
      <p v-if="text">{{ text }}</p>
    </div>
    <slot />
  </div>
</template>
