<script setup lang="ts">
/*
 * The frame around every page: the banner, the tabs and the footer. The page itself comes from the router
 * (router.ts).
 */

import { offline, toastMsg } from "./lib/store";
import TreeArt from "./components/TreeArt.vue";
import MeCard from "./components/MeCard.vue";
import NavTabs from "./components/NavTabs.vue";
import TestBar from "./components/TestBar.vue";
import SnowTrail from "./components/SnowTrail.vue";
</script>

<template>
  <div :class="['banner', { on: offline }]">Can't reach the game server right now. Retrying…</div>
  <TestBar />
  <header class="hero band">
    <div class="hero-in">
      <div class="hero-txt">
        <div>
          <p class="sub">EFSC IT Team holiday games, December 14 to 17</p>
          <h1>North Pole Help Desk</h1>
          <p class="lede">
            Eight festive games, one leaderboard, and prizes for the top three. The games run Monday, December
            14 to Thursday, December 17, when the winners are announced.
          </p>
        </div>
        <MeCard />
      </div>
      <div class="hero-pic"><TreeArt /></div>
    </div>
  </header>
  <NavTabs />
  <main>
    <section class="view on band"><RouterView /></section>
  </main>
  <footer class="band site-footer">
    <div class="wrap row between">
      <span>North Pole Help Desk, run by the EFSC IT Team. Happy holidays!</span>
      <span class="small">
        Points are on the honor system. Play nice.
        <RouterLink class="host-link" to="/host">Host</RouterLink>
      </span>
    </div>
  </footer>
  <SnowTrail />
  <div id="toast" :class="{ on: toastMsg }" role="status" aria-live="polite">{{ toastMsg }}</div>
</template>
