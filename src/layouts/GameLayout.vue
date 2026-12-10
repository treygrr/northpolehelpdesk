<script setup lang="ts">
/*
 * Wraps every game page. Before the games start it shows only the start date; after they end, only Meme
 * Wars stays open (for the results). How to play is always at the bottom.
 */

import { computed } from "vue";
import { useRoute } from "vue-router";
import { over, pre } from "../lib/store";
import { GAMES } from "../lib/games";
import GameHead from "../components/GameHead.vue";
import HowTo from "../components/HowTo.vue";
import NotYet from "../components/NotYet.vue";

const route = useRoute();
const game = computed(() => GAMES.find((g) => g.k === route.meta.game) ?? GAMES[0]);

const state = computed(() => {
  if (pre()) return "pre";

  return over() && game.value.k !== "memes" ? "over" : "open";
});
</script>

<template>
  <div class="wrap">
    <template v-if="state === 'pre'">
      <GameHead :title="game.n" :text="game.d" />
      <NotYet what="" />
    </template>
    <template v-else-if="state === 'over'">
      <GameHead :title="game.n" :text="game.d" />
      <div class="empty">
        <p class="q sm ink">The games are over</p>
        <p>
          Winners are announced and the top three get prizes on Thursday, December 17.
          <RouterLink to="/board">See the final standings</RouterLink>
          .
        </p>
      </div>
    </template>
    <RouterView v-else />
  </div>
  <div class="wrap">
    <details class="panel howto" :open="pre()">
      <summary>How to play {{ game.n }}</summary>
      <HowTo :game="game.k" />
    </details>
  </div>
</template>
