<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from "vue";
import { useRoute } from "vue-router";
import { joined, opted, status } from "../lib/store";
import { GAMES } from "../lib/games";

const open = ref(false);
const btn = ref<HTMLButtonElement>();
const dd = ref<HTMLElement>();
const route = useRoute();
const cur = computed(() => GAMES.find((g) => g.k === route.meta.game));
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
    <RouterLink to="/board">Leaderboard</RouterLink>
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
        <RouterLink v-for="g in GAMES" :key="g.k" :to="`/${g.r}`" @click="open = false">
          <span>{{ g.n }}</span>
          <span
            v-if="joined() && opted(g.k) && status(g.k)[0]"
            :class="['pill', { ok: status(g.k)[1] === 'done' }]"
          >
            {{ status(g.k)[0] }}
          </span>
        </RouterLink>
      </div>
    </div>
    <RouterLink to="/mygames">My games</RouterLink>
    <RouterLink class="signup" to="/join">Sign up</RouterLink>
  </nav>
</template>
