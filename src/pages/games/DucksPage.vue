<script setup lang="ts">
import { computed, ref } from "vue";
import { S, act, canPlay, duckOwners, name, toast } from "../../lib/store";
import GameHead from "../../components/GameHead.vue";
import JoinGate from "../../components/JoinGate.vue";

const found = computed(() => Object.values(duckOwners()));
const mine = computed(() => found.value.filter((o) => o.id === S.me));
const goldN = computed(() => found.value.filter((o) => o.gold).length);
const goldText = computed(() => {
  if (S.cfg.goldTotal > 1) return `${goldN.value} of ${S.cfg.goldTotal} golden ducklings found.`;

  return goldN.value
    ? "Santa's golden duckling has been found."
    : "Santa's golden duckling is still out there.";
});
const board = computed(() => {
  const by: Record<string, number> = {};

  found.value.forEach((o) => (by[o.id] = (by[o.id] || 0) + (o.gold ? 5 : 1)));
  return Object.entries(by).sort((a, b) => b[1] - a[1]);
});
const code = ref("");

async function claim() {
  const c = code.value.trim();

  if (!c || !canPlay()) return;

  const d = await act("duck-claim", { code: c });

  if (d) {
    toast(d.gold ? "THE GOLDEN DUCKLING! +5. Turn it in to Lexi." : "Quack! +1. Turn it in to Lexi.");
    code.value = "";
  }
}
</script>

<template>
  <GameHead
    title="Santa's Lost Ducklings"
    text="Santa's ducklings wandered off from the workshop and are hiding around the office. Each tiny plastic duckling has a code on it. Enter the code to claim it, then turn the duckling in to Lexi. 1 point per duckling, 5 for each golden one. Only the first person to enter a code gets the points."
  />
  <div class="grid2">
    <div class="panel">
      <JoinGate game="ducks">
        <form @submit.prevent="claim">
          <label for="dIn">Duckling code</label>
          <div class="row">
            <input id="dIn" v-model="code" class="grow" autocomplete="off" />
            <button>Claim duckling</button>
          </div>
        </form>
        <h3 class="mt-lg">Your ducklings: {{ mine.length }}</h3>
        <div class="ducks">
          <img
            v-for="(o, i) in mine"
            :key="i"
            :src="o.gold ? '/img/duckling-gold.png' : '/img/duckling.png'"
            :alt="o.gold ? 'Golden duckling with antlers' : 'Duckling with reindeer antlers'"
            width="40"
            height="48"
          />
          <span v-if="!mine.length" class="muted">
            None yet. Santa is counting on you. Check under desks, behind monitors, in the server room…
          </span>
        </div>
      </JoinGate>
    </div>
    <div class="panel">
      <h3>{{ found.length }} of {{ S.cfg.duckTotal || "?" }} ducklings found</h3>
      <p>
        {{ goldText }}
      </p>
      <table v-if="board.length" class="small">
        <tbody>
          <tr v-for="[id, n] in board" :key="id">
            <td>{{ name(id) }}</td>
            <td class="n">{{ n }} pts</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
