<script setup lang="ts">
import { computed } from "vue";
import { S, joined, logout, name, opted, ranked } from "../lib/store";
import { GAMES } from "../lib/games";

const r = computed(() => ranked().find((x) => x.id === S.me));
const n = computed(() => GAMES.filter((g) => opted(g.k)).length);
</script>

<template>
  <div class="me">
    <span v-if="!S.live" class="lbl">Connecting to the game server…</span>
    <template v-else-if="!joined()">
      <div>
        <div class="px fs-22">You're not on the board yet</div>
        <div class="lbl">Sign up to start earning points, or log in if you already have.</div>
      </div>
      <RouterLink class="btn" to="/join">Sign up or log in</RouterLink>
    </template>
    <template v-else>
      <div>
        <div class="lbl">Playing as</div>
        <div class="px fs-24">{{ name(S.me!) }}</div>
      </div>
      <div>
        <div class="big">{{ r ? r.s.total : 0 }}</div>
        <div class="lbl">points</div>
      </div>
      <div>
        <div class="big">#{{ r ? r.rank : "–" }}</div>
        <div class="lbl">of {{ Object.keys(S.players).length }}</div>
      </div>
      <RouterLink class="me-link" to="/mygames">My games ({{ n }} of 8)</RouterLink>
      <button type="button" class="ghost me-logout" @click="logout">Log out</button>
    </template>
  </div>
</template>
