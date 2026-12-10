<script setup lang="ts">
import { HOW, type GameKey } from "../lib/games";

defineProps<{ game: GameKey }>();
</script>

<template>
  <ol class="steps">
    <li v-for="(x, i) in HOW[game].steps" :key="i">{{ x }}</li>
  </ol>
  <dl class="facts">
    <dt>When</dt>
    <dd>{{ HOW[game].when }}</dd>
    <dt>Points</dt>
    <dd>{{ HOW[game].pts }}</dd>
  </dl>
</template>
