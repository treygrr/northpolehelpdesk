<script setup lang="ts">
import { S, act, fmtD, toast } from "../../lib/store";
import { follow } from "../../lib/forms";

/** The day being edited; shared with the tune panel. */
const date = defineModel<string>("date", { required: true });

const form = follow(
  () => [date.value, S.days[date.value]],
  () => {
    const d = S.days[date.value] || {};
    const groups = d.conn || [];

    return {
      question: d.debate?.q || "",
      sideA: d.debate?.a || "",
      sideB: d.debate?.b || "",
      word: d.word || "",
      groups: [0, 1, 2, 3].map((i) => ({
        name: groups[i]?.name || "",
        words: (groups[i]?.words || []).join(", "),
      })),
    };
  },
);

function save() {
  const conn = form.groups.map((g) => ({
    name: g.name.trim(),
    words: g.words
      .split(",")
      .map((w: string) => w.trim().toUpperCase())
      .filter(Boolean),
  }));
  const word = form.word.toUpperCase().replace(/[^A-Z]/g, "");
  const doc: Record<string, unknown> = {};

  if (form.question.trim()) {
    doc.debate = { q: form.question.trim(), a: form.sideA.trim() || "Yes", b: form.sideB.trim() || "No" };
  }

  if (word) {
    if (word.length < 4) return toast("Word needs 4 to 7 letters");

    doc.word = word;
  }

  if (conn.some((g) => g.name || g.words.length)) {
    if (!conn.every((g) => g.name && g.words.length === 4)) {
      return toast("Each group needs a name and exactly 4 words");
    }

    doc.conn = conn;
  }

  act("host/day", { date: date.value, doc }, `Saved ${fmtD(date.value)}`);
}
</script>

<template>
  <div class="panel">
    <h3>Daily content</h3>
    <label for="hDate">Date</label>
    <input id="hDate" v-model="date" type="date" />

    <label for="hQ">Debate question</label>
    <input id="hQ" v-model="form.question" />
    <div class="conn-in">
      <input v-model="form.sideA" placeholder="Side A" aria-label="Side A" />
      <input v-model="form.sideB" placeholder="Side B" aria-label="Side B" />
    </div>

    <label for="hW">Wordle word (4 to 7 letters)</label>
    <input id="hW" v-model="form.word" maxlength="7" />

    <label>Connections groups (name, then 4 words separated by commas)</label>
    <div v-for="(group, i) in form.groups" :key="i" class="conn-in">
      <input v-model="group.name" :placeholder="`Group ${i + 1} name`" :aria-label="`Group ${i + 1} name`" />
      <input
        v-model="group.words"
        placeholder="WORD, WORD, WORD, WORD"
        :aria-label="`Group ${i + 1} words`"
      />
    </div>

    <div class="row mt"><button @click="save">Save this day</button></div>
  </div>
</template>
