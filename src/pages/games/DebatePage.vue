<script setup lang="ts">
import { computed } from "vue";
import { S, act, canPlay, day, fmtD, myPlay, name, opted } from "../../lib/store";
import GameHead from "../../components/GameHead.vue";
import JoinGate from "../../components/JoinGate.vue";
import NotYet from "../../components/NotYet.vue";

const d = computed(() => day()?.debate || null);
const mine = computed(() => myPlay().debate?.[S.today]);
const side = (k: "a" | "b") =>
  Object.keys(S.players)
    .filter((id) => S.plays[id]?.debate?.[S.today] === k)
    .sort((a, b) => name(a).localeCompare(name(b)));
const past = computed(() =>
  Object.keys(S.days)
    .filter((x) => x < S.today && S.days[x].debate)
    .sort()
    .reverse()
    .slice(0, 10)
    .map((x) => {
      let a = 0,
        b = 0;

      for (const p of Object.values(S.plays)) {
        const z = p.debate?.[x];

        if (z === "a") a++;

        if (z === "b") b++;
      }

      return { date: x, q: S.days[x].debate, a, b };
    }),
);
const vote = (k: "a" | "b") => {
  if (canPlay()) act("play", { debate: k });
};
</script>

<template>
  <GameHead
    title="Christmas Debate"
    text="One question a day. Sign your name on the side you agree with. You can switch sides until midnight."
  />
  <NotYet v-if="!d" what="Today's question" />
  <template v-else>
    <p class="muted">{{ fmtD(S.today) }}</p>
    <p class="q">{{ d.q }}</p>
    <JoinGate v-if="S.me && !opted('debate')" game="debate" />
    <div class="debate">
      <div v-for="k in ['a', 'b'] as const" :key="k" :class="['side', k]">
        <div class="row between">
          <h3>{{ d[k] }}</h3>
          <span class="cnt">{{ side(k).length }}</span>
        </div>
        <div class="names">
          <span v-for="id in side(k)" :key="id">{{ name(id) }}</span>
          <span v-if="!side(k).length">No names yet</span>
        </div>
        <template v-if="S.me && opted('debate')">
          <button v-if="mine === k" disabled>Your name is here</button>
          <button v-else @click="vote(k)">Sign my name here</button>
        </template>
      </div>
    </div>
  </template>
  <details v-if="past.length" class="panel mt-lg">
    <summary><b>Past debates</b></summary>
    <table class="small">
      <tbody>
        <tr v-for="x in past" :key="x.date">
          <td>{{ fmtD(x.date) }}</td>
          <td>{{ x.q.q }}</td>
          <td class="n">{{ x.q.a }} {{ x.a }}</td>
          <td class="n">{{ x.q.b }} {{ x.b }}</td>
        </tr>
      </tbody>
    </table>
  </details>
</template>
