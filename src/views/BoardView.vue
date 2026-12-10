<script setup lang="ts">
import { computed } from "vue";
import { S, fmtD, joined, name, opted, over, pre, ranked, START, status } from "../lib/store";
import { GAMES } from "../lib/games";
const rows = computed(() => ranked());
const max = computed(() => Math.max(1, ...rows.value.map((x) => x.s.total)));
const queue = (k: (typeof GAMES)[number]["k"]): [string, string] => (joined() ? (opted(k) ? status(k) : ["Not joined", ""]) : ["Sign up to play", ""]);
</script>
<template>
  <div class="wrap grid2 boardgrid">
    <div>
      <div class="head"><div>
        <h2>{{ over() ? "Final standings" : "Leaderboard" }}</h2>
        <p>{{ over() ? "The games are over. Congratulations to our winners!" : "Points from every game, updated live. The top three on Thursday, December 17 win prizes." }}</p>
      </div></div>
      <div class="scroll">
        <table v-if="rows.length">
          <thead><tr><th>#</th><th>Player</th><th class="n">Points</th></tr></thead>
          <tbody>
            <tr v-for="x in rows" :key="x.id" :class="{ mine: x.id === S.me }">
              <td class="rank">{{ x.rank }}</td>
              <td>
                <b>{{ name(x.id) }}</b>
                <span v-if="x.rank <= 3 && x.s.total > 0" :class="['pill', 'medal', 'm' + x.rank]">{{ ["1st", "2nd", "3rd"][x.rank - 1] }} place</span>
                <div class="meter"><i :style="{ width: ((x.s.total / max) * 100).toFixed(1) + '%' }" /></div>
              </td>
              <td class="n tot">{{ x.s.total }}</td>
            </tr>
          </tbody>
        </table>
        <table v-else><tbody><tr><td><div class="empty">No players yet. Be the first on the board: <a href="#join">sign up</a>.</div></td></tr></tbody></table>
      </div>
    </div>
    <aside>
      <div class="panel">
        <h3>Today's queue</h3>
        <p class="muted small">{{ over() ? "The games are over." : pre() ? "All games start " + fmtD(START()) + ". Sign up now to be ready." : fmtD(S.today) }}</p>
        <div class="queue">
          <a v-for="g in GAMES" :key="g.k" class="qi" :href="'#' + g.r">
            <span :class="['dot', queue(g.k)[1]]" /><b>{{ g.n }}</b><span :class="['pill', { ok: queue(g.k)[1] === 'done' }]">{{ queue(g.k)[0] }}</span>
          </a>
        </div>
      </div>
      <details class="panel" style="margin-top:16px"><summary><b>How points work</b></summary>
        <table class="small" style="margin-top:8px"><tbody>
          <tr><td>Christmas Debate</td><td>1 per daily vote</td></tr>
          <tr><td>Meme Wars</td><td>2 for entering, 1 for voting; winners get 10, 6 and 3</td></tr>
          <tr><td>Name That Tune</td><td>3, 2 or 1 depending on the try</td></tr>
          <tr><td>Christmas Wordle</td><td>6 for a first-try solve down to 1 on the sixth</td></tr>
          <tr><td>Connections</td><td>1 per group, plus 1 for a perfect game</td></tr>
          <tr><td>Infiltration Protocol</td><td>3 per item you take; 10 for the last agent standing, or 3 each if several are still standing at the end</td></tr>
          <tr><td>Missing Christmas Code</td><td>15, 10 and 8 for the first three, then 5</td></tr>
          <tr><td>Santa's Lost Ducklings</td><td>1 per duckling, 5 for each golden duckling</td></tr>
        </tbody></table>
      </details>
    </aside>
  </div>
</template>
