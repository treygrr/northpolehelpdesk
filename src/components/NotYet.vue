<script setup lang="ts">
import { pre, START, fmtD } from "../lib/store";
defineProps<{ what: string }>();
</script>
<template>
  <div class="empty">
    <template v-if="pre()">
      <p class="q" style="font-size:30px;color:var(--ink)">The games start {{ fmtD(START()) }}</p>
      <p>Sign up and pick your games now so you're ready to go.</p>
    </template>
    <template v-else>{{ what }} hasn't been posted yet.</template>
  </div>
</template>
