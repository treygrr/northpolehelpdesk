<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from "vue";
import { joined, opted, route, status } from "../lib/store";
import { GAMES } from "../lib/games";

const open = ref(false);
const btn = ref<HTMLButtonElement>();
const dd = ref<HTMLElement>();
const cur = computed(() => GAMES.find((g) => g.r === route.value));
const label = computed(() => (cur.value ? cur.value.n.replace(/^(The |Christmas |Festive )/, "") : "Games"));

async function toggle(e: MouseEvent) {
  open.value = !open.value;

  // Keyboard users land on the first game.
  if (open.value && e.detail === 0) {
    await nextTick();
    dd.value?.querySelector<HTMLElement>(".menu a")?.focus();
  }
}

const outside = (e: MouseEvent) => {
  if (open.value && !dd.value?.contains(e.target as Node)) open.value = false;
};

const esc = (e: KeyboardEvent) => {
  if (e.key === "Escape" && open.value) {
    open.value = false;
    btn.value?.focus();
  }
};

const cp = (r: string) => (r === route.value ? "page" : undefined);

onMounted(() => {
  document.addEventListener("click", outside);
  addEventListener("keydown", esc);
});

onBeforeUnmount(() => {
  document.removeEventListener("click", outside);
  removeEventListener("keydown", esc);
});
</script>

<template>
  <nav class="tabs" aria-label="Games">
    <a href="#board" :aria-current="cp('board')">Leaderboard</a>
    <div ref="dd" class="dd">
      <button
        ref="btn"
        type="button"
        :class="['tabbtn', { cur }]"
        aria-haspopup="true"
        :aria-expanded="open"
        aria-controls="gamesMenu"
        @click="toggle"
      >
        {{ label }}
        <svg viewBox="0 0 12 12" aria-hidden="true">
          <path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" stroke-width="2" />
        </svg>
      </button>
      <div v-if="open" id="gamesMenu" class="menu">
        <a v-for="g in GAMES" :key="g.k" :href="`#${g.r}`" :aria-current="cp(g.r)" @click="open = false">
          <span>{{ g.n }}</span>
          <span
            v-if="joined() && opted(g.k) && status(g.k)[0]"
            :class="['pill', { ok: status(g.k)[1] === 'done' }]"
          >
            {{ status(g.k)[0] }}
          </span>
        </a>
      </div>
    </div>
    <a href="#mygames" :aria-current="cp('mygames')">My games</a>
    <a class="signup" href="#join" :aria-current="cp('join')">Sign up</a>
  </nav>
</template>
