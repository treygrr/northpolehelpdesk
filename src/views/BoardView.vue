<script setup lang="ts">
import { over } from "../lib/store";
import { GAMES, POINTS } from "../lib/games";
import GameHead from "../components/GameHead.vue";
import LeaderboardTable from "../components/LeaderboardTable.vue";
import TodayQueue from "../components/TodayQueue.vue";
</script>

<template>
  <div class="wrap grid2 boardgrid">
    <div>
      <GameHead
        v-if="over()"
        title="Final standings"
        text="The games are over. Congratulations to our winners!"
      />
      <GameHead
        v-else
        title="Leaderboard"
        text="Points from every game, updated live. The top three on Thursday, December 17 win prizes."
      />
      <div class="scroll"><LeaderboardTable /></div>
    </div>
    <aside>
      <TodayQueue />
      <details class="panel mt-md">
        <summary><b>How points work</b></summary>
        <table class="small mt-sm">
          <tbody>
            <tr v-for="g in GAMES" :key="g.k">
              <td>{{ g.n }}</td>
              <td>{{ POINTS[g.k] }}</td>
            </tr>
          </tbody>
        </table>
      </details>
    </aside>
  </div>
</template>
