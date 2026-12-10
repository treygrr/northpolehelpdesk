<script setup lang="ts">
import { computed, ref } from "vue";
import { S, act, canPlay, codeSolvers, myPlay, name, toast } from "../../lib/store";
import GameHead from "../../components/GameHead.vue";
import JoinGate from "../../components/JoinGate.vue";

interface Clue {
  text: string;
  on?: string;
}

const clues = computed(() => (S.cfg.clues || []).filter((c: Clue) => !c.on || c.on <= S.today));
const p = computed(() => myPlay().code || {});
const sol = computed(() => codeSolvers());
const guess = ref("");

async function submit() {
  const g = guess.value.trim();

  if (!g || !canPlay()) return;

  const d = await act("code-guess", { guess: g });

  if (d) toast(d.correct ? "Access granted! Code cracked." : "Access denied. Keep hunting.");
}
</script>

<template>
  <GameHead
    title="Missing Christmas Code"
    text="Riddles and hidden clues around the office spell out a Christmas password. Think you have it? Enter it below. Spaces and capitals don't matter."
  />
  <div class="grid2">
    <div>
      <div v-if="clues.length" class="clues">
        <div v-for="(c, i) in clues" :key="i" class="clue">{{ c.text }}</div>
      </div>
      <div v-else class="empty">The first riddle drops soon.</div>
    </div>
    <div class="panel">
      <p v-if="!S.cfg.codeSet" class="muted">The password hasn't been set yet.</p>
      <template v-else-if="p.solvedAt">
        <p class="q sm">Code cracked!</p>
        <p>You were solver number {{ sol.findIndex((x) => x.id === S.me) + 1 }}.</p>
      </template>
      <JoinGate v-else game="code">
        <form @submit.prevent="submit">
          <label for="cIn">Password</label>
          <input id="cIn" v-model="guess" autocomplete="off" />
          <div class="row mt"><button>Check password</button></div>
          <p class="small muted">{{ p.tries || 0 }} attempts so far</p>
        </form>
      </JoinGate>
      <h3 class="mt-lg">Code breakers</h3>
      <table v-if="sol.length" class="small">
        <tbody>
          <tr v-for="(x, i) in sol" :key="x.id">
            <td>{{ i + 1 }}</td>
            <td>{{ name(x.id) }}</td>
            <td class="n">+{{ [15, 10, 8][i] ?? 5 }}</td>
          </tr>
        </tbody>
      </table>
      <p v-else class="muted">Nobody has cracked it yet.</p>
    </div>
  </div>
</template>
