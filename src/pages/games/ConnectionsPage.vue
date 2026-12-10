<script setup lang="ts">
import { computed, ref } from "vue";
import { S, act, canPlay, day, myPlay, toast } from "../../lib/store";
import { hash, seeded } from "../../lib/util";
import GameHead from "../../components/GameHead.vue";
import JoinGate from "../../components/JoinGate.vue";
import NotYet from "../../components/NotYet.vue";

// Unsolved groups arrive without names or words; the server sends the leftover words separately.
const d = computed(() => day());
const ok = computed(() => Array.isArray(d.value?.conn) && d.value!.conn.length === 4);
const v = computed(() => myPlay().conn?.[S.today] || { found: [] as number[], mistakes: 0 });
const found = computed<number[]>(() => v.value.found || []);
const shown = computed(() =>
  v.value.done ? [...found.value, ...[0, 1, 2, 3].filter((i) => !found.value.includes(i))] : found.value,
);
const seed = ref(0);
const resultText = computed(() => {
  const n = found.value.length;

  if (n < 4) return `${n} of 4 groups. +${n}`;

  return v.value.mistakes ? "All four groups! +4" : "Perfect game! +5";
});
const sel = ref<string[]>([]);
// Hosts get the full puzzle, so work out the leftovers here when the server didn't.
const left = computed<string[]>(
  () =>
    d.value?.connLeft ||
    (d.value?.conn || []).flatMap((g: { words?: string[] }, i: number) =>
      shown.value.includes(i) ? [] : (g.words || []).map((x) => x.toUpperCase()),
    ),
);
const tiles = computed(() => seeded<string>(left.value, (parseInt(hash(S.today), 36) % 1e6) + seed.value));
const toggle = (w: string) => {
  if (sel.value.includes(w)) sel.value = sel.value.filter((x) => x !== w);
  else if (sel.value.length < 4) sel.value = [...sel.value, w];
};

async function submit() {
  if (!canPlay()) return;

  const r = await act("play", { conn: { words: [...sel.value] } });

  if (!r) return;

  sel.value = [];

  const messages: Record<string, string> = { hit: `Nice! ${r.group}`, one: "One away…" };

  toast(messages[r.result] || "Not a group");
}
</script>

<template>
  <GameHead
    title="Christmas Connections"
    :text="
      ok
        ? 'Find four groups of four that share something festive. Pick four words and submit. Four mistakes and the game ends.'
        : undefined
    "
  />
  <NotYet v-if="!ok" what="Today's puzzle" />
  <JoinGate v-else game="conn">
    <div class="cg">
      <div v-for="i in shown" :key="`s${i}`" :class="['solved', `c${i}`]">
        <b>{{ d!.conn[i].name }}</b>
        <span>{{ (d!.conn[i].words || []).join(", ") }}</span>
      </div>
      <template v-if="!v.done">
        <button v-for="t in tiles" :key="t" :class="['tile', { sel: sel.includes(t) }]" @click="toggle(t)">
          {{ t }}
        </button>
      </template>
    </div>
    <p v-if="v.done" class="q result mt-md">
      {{ resultText }}
    </p>
    <template v-else>
      <div class="lives">
        Mistakes left
        <i v-for="i in 4" :key="i" :class="{ u: i > 4 - (v.mistakes || 0) }" />
      </div>
      <div class="row center">
        <button class="ghost" @click="seed++">Shuffle</button>
        <button class="ghost" @click="sel = []">Deselect all</button>
        <button :disabled="sel.length !== 4" @click="submit">Submit</button>
      </div>
    </template>
  </JoinGate>
</template>
