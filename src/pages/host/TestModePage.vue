<script setup lang="ts">
import { ref } from "vue";
import { S, fmtD, session, startTest } from "../../lib/store";

const day = ref(S.cfg.start || "2026-12-14");
</script>

<template>
  <div class="panel featured">
    <h3>Test mode</h3>
    <p class="small">
      See the site exactly as players will on any game day: puzzles, hints, tune clips and meme voting
      included. Sign up as a test player and play anything. Test players, points and claims are kept apart
      from the real games and can be wiped at any time.
    </p>
    <p v-if="session.test">
      <b>Test mode is on</b>
      ({{ fmtD(session.test) }}). Use the gold bar at the top to switch days or exit.
    </p>
    <template v-else>
      <label for="tmDate">Day to test</label>
      <div class="row">
        <input id="tmDate" v-model="day" class="grow" type="date" />
        <button @click="startTest(day)">Start test mode</button>
      </div>
    </template>
  </div>
</template>
