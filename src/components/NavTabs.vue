<script setup lang="ts">
import { computed } from "vue";
import { useRoute, useRouter } from "vue-router";
import { S, joined, logout, name, opted, status } from "../lib/store";
import { GAMES } from "../lib/games";
import NavDropdown from "./NavDropdown.vue";

const route = useRoute();
const router = useRouter();
const cur = computed(() => GAMES.find((g) => g.k === route.meta.game));
const label = computed(() => (cur.value ? cur.value.n.replace(/^(The |Christmas |Festive )/, "") : "Games"));

function signOut(close: () => void) {
  close();
  logout();
  router.push("/board");
}
</script>

<template>
  <nav class="tabs" aria-label="Games">
    <RouterLink to="/board">Leaderboard</RouterLink>
    <NavDropdown id="gamesMenu" :label="label" :current="!!cur">
      <template #default="{ close }">
        <RouterLink v-for="g in GAMES" :key="g.k" :to="`/${g.r}`" @click="close">
          <span>{{ g.n }}</span>
          <span
            v-if="joined() && opted(g.k) && status(g.k)[0]"
            :class="['pill', { ok: status(g.k)[1] === 'done' }]"
          >
            {{ status(g.k)[0] }}
          </span>
        </RouterLink>
      </template>
    </NavDropdown>
    <RouterLink to="/mygames">My games</RouterLink>
    <NavDropdown v-if="joined()" id="accountMenu" class="account" :label="name(S.me!)" end>
      <template #default="{ close }">
        <RouterLink to="/mygames" @click="close">My games</RouterLink>
        <RouterLink to="/join" @click="close">Change my games</RouterLink>
        <button type="button" class="menu-item" @click="signOut(close)">Sign out</button>
      </template>
    </NavDropdown>
    <RouterLink v-else class="signup" to="/join">Sign up</RouterLink>
  </nav>
</template>
