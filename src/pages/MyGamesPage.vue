<script setup lang="ts">
import { computed } from "vue";
import { S, joined, opted, ranked, status } from "../lib/store";
import { GAMES } from "../lib/games";
import GameHead from "../components/GameHead.vue";

const r = computed(() => ranked().find((x) => x.id === S.me));
const sc = computed<Record<string, number>>(() => (r.value ? r.value.s : {}) as Record<string, number>);
const mine = computed(() => GAMES.filter((g) => opted(g.k) || sc.value[g.k]));
</script>

<template>
  <div class="wrap">
    <template v-if="!joined()">
      <GameHead title="My games" />
      <div class="empty">
        <p>Log in or sign up to see your games.</p>
        <RouterLink class="btn" to="/join">Sign up or log in</RouterLink>
      </div>
    </template>
    <template v-else>
      <GameHead
        title="My games"
        :text="`${S.players[S.me!].name}, here are the games you're playing and your points so far.`"
      />
      <div class="grid2">
        <div class="mg">
          <RouterLink v-for="g in mine" :key="g.k" class="mgr link" :to="`/${g.r}`">
            <div>
              <b>{{ g.n }}</b>
              <div v-if="opted(g.k) && status(g.k)[0]">
                <span class="inline" :class="['pill', { ok: status(g.k)[1] === 'done' }]">
                  {{ status(g.k)[0] }}
                </span>
              </div>
            </div>
            <span class="tot">{{ sc[g.k] || 0 }}</span>
            <span class="small muted">pts</span>
          </RouterLink>
          <div v-if="!mine.length" class="empty">
            You haven't picked any games yet.
            <RouterLink to="/join">Pick some on Sign up</RouterLink>
            .
          </div>
          <p class="small muted">
            Want to change your games?
            <RouterLink to="/join">Go to Sign up</RouterLink>
            .
          </p>
        </div>
        <aside class="panel">
          <h3>Your standing</h3>
          <p class="tot score-big">{{ sc.total || 0 }}</p>
          <p class="muted">total points</p>
          <p class="px sm mt">
            #{{ r ? r.rank : "–" }}
            <span class="small muted plain">of {{ Object.keys(S.players).length }} players</span>
          </p>
          <p v-if="r && r.rank <= 3 && sc.total > 0">
            <span class="m-0" :class="['pill', 'medal', `m${r.rank}`]">In a prize spot</span>
          </p>
          <p class="small muted mt">The top three on Thursday, December 17 win prizes.</p>
        </aside>
      </div>
    </template>
  </div>
</template>
