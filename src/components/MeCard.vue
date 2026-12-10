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
      <div><div class="px" style="font-size:22px">You're not on the board yet</div><div class="lbl">Sign up to start earning points, or log in if you already have.</div></div>
      <a class="btn" href="#join" style="text-decoration:none">Sign up or log in</a>
    </template>
    <template v-else>
      <div><div class="lbl">Playing as</div><div class="px" style="font-size:24px">{{ name(S.me!) }}</div></div>
      <div><div class="big">{{ r ? r.s.total : 0 }}</div><div class="lbl">points</div></div>
      <div><div class="big">#{{ r ? r.rank : "–" }}</div><div class="lbl">of {{ Object.keys(S.players).length }}</div></div>
      <a href="#mygames" style="color:#fff;font-weight:700">My games ({{ n }} of 8)</a>
      <button type="button" class="ghost" style="color:#fff;border-color:#2a6a4d;min-height:40px;padding:6px 14px" @click="logout">Log out</button>
    </template>
  </div>
</template>
