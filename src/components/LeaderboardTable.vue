<script setup lang="ts">
import { computed } from "vue";
import { S, name, ranked } from "../lib/store";

const PLACES = ["1st", "2nd", "3rd"];
const rows = computed(() => ranked());
const top = computed(() => Math.max(1, ...rows.value.map((x) => x.s.total)));
const barWidth = (total: number) => `${((total / top.value) * 100).toFixed(1)}%`;
</script>

<template>
  <table v-if="rows.length">
    <thead>
      <tr>
        <th>#</th>
        <th>Player</th>
        <th class="n">Points</th>
      </tr>
    </thead>
    <tbody>
      <tr v-for="row in rows" :key="row.id" :class="{ mine: row.id === S.me }">
        <td class="rank">{{ row.rank }}</td>
        <td>
          <b>{{ name(row.id) }}</b>
          <span v-if="row.rank <= 3 && row.s.total > 0" :class="['pill', 'medal', `m${row.rank}`]">
            {{ PLACES[row.rank - 1] }} place
          </span>
          <div class="meter"><i :style="{ width: barWidth(row.s.total) }" /></div>
        </td>
        <td class="n tot">{{ row.s.total }}</td>
      </tr>
    </tbody>
  </table>
  <div v-else class="empty">
    No players yet. Be the first on the board:
    <RouterLink to="/join">sign up</RouterLink>
    .
  </div>
</template>
