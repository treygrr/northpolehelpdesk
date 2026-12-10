<script setup lang="ts">
import { computed, watch } from "vue";
import { offline, over, pre, route, toastMsg } from "./lib/store";
import { GAMES } from "./lib/games";
import TreeArt from "./components/TreeArt.vue";
import MeCard from "./components/MeCard.vue";
import NavTabs from "./components/NavTabs.vue";
import TestBar from "./components/TestBar.vue";
import GameHead from "./components/GameHead.vue";
import NotYet from "./components/NotYet.vue";
import HowTo from "./components/HowTo.vue";
import BoardView from "./views/BoardView.vue";
import JoinView from "./views/JoinView.vue";
import MyGamesView from "./views/MyGamesView.vue";
import HostView from "./views/HostView.vue";
import DebateView from "./views/DebateView.vue";
import MemesView from "./views/MemesView.vue";
import TuneView from "./views/TuneView.vue";
import WordleView from "./views/WordleView.vue";
import ConnView from "./views/ConnView.vue";
import InfilView from "./views/InfilView.vue";
import CodeView from "./views/CodeView.vue";
import DucksView from "./views/DucksView.vue";

const PAGES = { board: BoardView, join: JoinView, mygames: MyGamesView, host: HostView };
const GAME_VIEWS = {
  debate: DebateView,
  memes: MemesView,
  tune: TuneView,
  wordle: WordleView,
  conn: ConnView,
  infil: InfilView,
  code: CodeView,
  ducks: DucksView,
};
const game = computed(() => GAMES.find((g) => g.r === route.value));
const page = computed(() => PAGES[route.value as keyof typeof PAGES]);
// Before the games start, game pages show only the start date. After they end, only Meme Wars stays open (for results).
const gameState = computed(() => {
  if (!game.value) return "";

  if (pre()) return "pre";

  return over() && game.value.k !== "memes" ? "over" : "open";
});

watch(route, () => {
  const t = document.querySelector<HTMLElement>(".tabs");

  if (t) scrollTo({ top: t.offsetTop, behavior: "auto" });
});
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
    <section v-if="page" class="view on band"><component :is="page" /></section>
    <section v-else-if="game" class="view on band">
      <div class="wrap">
        <template v-if="gameState === 'pre'">
          <GameHead :title="game.n" :text="game.d" />
          <NotYet what="" />
        </template>
        <template v-else-if="gameState === 'over'">
          <GameHead :title="game.n" :text="game.d" />
          <div class="empty">
            <p class="q sm ink">The games are over</p>
            <p>
              Winners are announced and the top three get prizes on Thursday, December 17.
              <a href="#board">See the final standings</a>
              .
            </p>
          </div>
        </template>
        <component :is="GAME_VIEWS[game.k]" v-else />
      </div>
      <div class="wrap">
        <details class="panel howto" :open="pre()">
          <summary>How to play {{ game.n }}</summary>
          <HowTo :game="game.k" />
        </details>
      </div>
    </section>
  </main>
  <footer class="band site-footer">
    <div class="wrap row between">
      <span>North Pole Help Desk, run by the EFSC IT Team. Happy holidays!</span>
      <span class="small">
        Points are on the honor system. Play nice.
        <a class="host-link" href="#host">Host</a>
      </span>
    </div>
  </footer>
  <div id="toast" :class="{ on: toastMsg }" role="status" aria-live="polite">{{ toastMsg }}</div>
</template>
