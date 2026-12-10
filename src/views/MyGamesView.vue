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
      <div class="empty"><p>Log in or sign up to see your games.</p><a class="btn" href="#join" style="text-decoration:none;display:inline-block">Sign up or log in</a></div>
    </template>
    <template v-else>
      <GameHead title="My games" :text="S.players[S.me!].name + ', here are the games you\'re playing and your points so far.'" />
      <div class="grid2">
        <div class="mg">
          <a v-for="g in mine" :key="g.k" class="mgr" :href="'#' + g.r" style="grid-template-columns:minmax(0,1fr) auto auto;text-decoration:none;color:var(--ink)">
            <div>
              <b>{{ g.n }}</b>
              <div v-if="opted(g.k) && status(g.k)[0]"><span :class="['pill', { ok: status(g.k)[1] === 'done' }]" style="display:inline-block;margin-top:6px">{{ status(g.k)[0] }}</span></div>
            </div>
            <span class="tot">{{ sc[g.k] || 0 }}</span><span class="small muted">pts</span>
          </a>
          <div v-if="!mine.length" class="empty">You haven't picked any games yet. <a href="#join">Pick some on Sign up</a>.</div>
          <p class="small muted">Want to change your games? <a href="#join">Go to Sign up</a>.</p>
        </div>
        <aside class="panel">
          <h3>Your standing</h3>
          <p class="tot" style="font-size:52px;margin:10px 0 0;line-height:1">{{ sc.total || 0 }}</p>
          <p class="muted">total points</p>
          <p class="px" style="font-size:30px;margin-top:14px">#{{ r ? r.rank : "–" }} <span class="small muted" style="font-family:inherit">of {{ Object.keys(S.players).length }} players</span></p>
          <p v-if="r && r.rank <= 3 && sc.total > 0"><span :class="['pill', 'medal', 'm' + r.rank]" style="margin:0">In a prize spot</span></p>
          <p class="small muted" style="margin-top:12px">The top three on Thursday, December 17 win prizes.</p>
        </aside>
      </div>
    </template>
  </div>
</template>
