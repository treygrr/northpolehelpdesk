<script setup lang="ts">
// Shows the game only to signed-in players who opted into it.
import { useRouter } from "vue-router";
import { S, act, opted } from "../lib/store";
import type { GameKey } from "../lib/games";

const props = defineProps<{ game: GameKey }>();
const router = useRouter();

function optIn() {
  if (!S.me || !S.players[S.me]) {
    router.push("/join");
    return;
  }

  act("me", { games: { ...S.players[S.me].games, [props.game]: true } }, "You're in!");
}
</script>

<template>
  <div v-if="!S.me" class="empty">
    <p>Log in or sign up to play. You can still look around.</p>
    <RouterLink class="btn" to="/join">Sign up or log in</RouterLink>
  </div>
  <div v-else-if="!opted(game)" class="empty">
    <p>You haven't opted into this game yet.</p>
    <button @click="optIn">Opt in and play</button>
  </div>
  <slot v-else />
</template>
