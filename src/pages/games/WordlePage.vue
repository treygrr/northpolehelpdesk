<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { S, act, canPlay, day, myPlay, opted, toast } from "../../lib/store";
import { evalG } from "../../lib/util";
import GameHead from "../../components/GameHead.vue";
import JoinGate from "../../components/JoinGate.vue";
import NotYet from "../../components/NotYet.vue";

// The server never sends today's word until you've finished; it sends the colours of your guesses instead.
const d = computed(() => day());
const has = computed(() => !!(d.value?.word || d.value?.len));
const word = computed(() => (d.value?.word ? String(d.value.word).toUpperCase() : ""));
const L = computed(() => d.value?.len || word.value.length);
const v = computed(() => myPlay().wordle?.[S.today] || { guesses: [] as string[] });
const guesses = computed<string[]>(() => v.value.guesses || []);
const typed = ref("");

const marks = (i: number): string[] =>
  d.value?.marks?.[i] ||
  (word.value && guesses.value[i] ? evalG(guesses.value[i], word.value) : Array(L.value).fill("f"));
const rows = computed(() =>
  Array.from({ length: 6 }, (_, i) => {
    const g = guesses.value[i];

    if (g) return [...Array(L.value)].map((_, j) => ({ ch: g[j], cls: marks(i)[j] }));

    const cur = i === guesses.value.length && !v.value.done ? typed.value : "";

    return [...Array(L.value)].map((_, j) => ({ ch: cur[j] || "", cls: cur[j] ? "f" : "" }));
  }),
);
// Best colour seen for each key: green beats gold beats grey.
const keys = computed(() => {
  const k: Record<string, string> = {};

  guesses.value.forEach((g, i) =>
    [...g].forEach((ch, j) => {
      const e = marks(i)[j],
        o = k[ch];

      if (e === "g" || (e === "y" && o !== "g") || !o) k[ch] = e;
    }),
  );
  return k;
});
const KB = ["QWERTYUIOP", "ASDFGHJKL", "+ZXCVBNM-"];

async function press(k: string) {
  if (!has.value || v.value.done || !opted("wordle")) return;

  if (k === "Enter") {
    if (typed.value.length !== L.value) {
      toast("Not enough letters");
      return;
    }

    if (!canPlay()) return;

    if (await act("play", { wordle: { guess: typed.value } })) typed.value = "";

    return;
  }

  if (k === "Backspace") typed.value = typed.value.slice(0, -1);
  else if (/^[A-Z]$/.test(k) && typed.value.length < L.value) typed.value += k;
}

function onKey(e: KeyboardEvent) {
  if (e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest?.("input,textarea")) return;

  const k = e.key.length === 1 ? e.key.toUpperCase() : e.key;

  if (k === "Enter" || k === "Backspace" || /^[A-Z]$/.test(k)) {
    e.preventDefault();
    press(k);
  }
}

onMounted(() => addEventListener("keydown", onKey));
onBeforeUnmount(() => removeEventListener("keydown", onKey));
</script>

<template>
  <GameHead
    title="Christmas Wordle"
    :text="
      has
        ? `Guess the ${L}-letter Christmas word in six tries. Green is the right spot, gold is in the word, grey is not in it.`
        : undefined
    "
  />
  <NotYet v-if="!has" what="Today's word" />
  <JoinGate v-else game="wordle">
    <div class="wb">
      <div v-for="(row, i) in rows" :key="i" class="wr" :style="{ gridTemplateColumns: `repeat(${L},auto)` }">
        <div v-for="(c, j) in row" :key="j" :class="['wt', c.cls]">{{ c.ch }}</div>
      </div>
    </div>
    <p v-if="v.done" class="q result">
      {{
        v.won
          ? `Solved in ${guesses.length}! +${Math.max(1, 7 - guesses.length)} points`
          : `The word was ${word}`
      }}
    </p>
    <div v-else class="kb">
      <div v-for="r in KB" :key="r" class="kr">
        <template v-for="k in r" :key="k">
          <button v-if="k === '+'" class="w" @click="press('Enter')">Enter</button>
          <button v-else-if="k === '-'" class="w" aria-label="Delete" @click="press('Backspace')">Del</button>
          <button v-else :class="keys[k] || ''" @click="press(k)">{{ k }}</button>
        </template>
      </div>
    </div>
  </JoinGate>
</template>
