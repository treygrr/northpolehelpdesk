<script setup lang="ts">
import { computed } from "vue";
import { S, START, fmtD, joined, opted, over, pre, status } from "../lib/store";
import { GAMES, type GameKey } from "../lib/games";

const when = computed(() => {
  if (over()) return "The games are over.";

  if (pre()) return `All games start ${fmtD(START())}. Sign up now to be ready.`;

  return fmtD(S.today);
});

function queue(k: GameKey): [string, string] {
  if (!joined()) return ["Sign up to play", ""];

  return opted(k) ? status(k) : ["Not joined", ""];
}
</script>

<template>
  <div class="panel">
    <h3>Today's queue</h3>
    <p class="muted small">{{ when }}</p>
    <div class="queue">
      <RouterLink v-for="g in GAMES" :key="g.k" class="qi" :to="`/${g.r}`">
        <span :class="['dot', queue(g.k)[1]]" />
        <b>{{ g.n }}</b>
        <span :class="['pill', { ok: queue(g.k)[1] === 'done' }]">{{ queue(g.k)[0] }}</span>
      </RouterLink>
    </div>
  </div>
</template>
