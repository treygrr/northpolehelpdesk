<script setup lang="ts">
import { S, act } from "../../lib/store";
import { follow, lines } from "../../lib/forms";

interface Clue {
  text: string;
  on?: string;
}

// A clue line may start with "2026-12-10 |" to hold it back until that day.
const DATED = /^(\d{4}-\d{2}-\d{2})\s*\|\s*(.*)$/;

const form = follow(
  () => S.cfg.clues,
  () => ({
    password: "",
    clues: (S.cfg.clues || []).map((c: Clue) => (c.on ? `${c.on} | ${c.text}` : c.text)).join("\n"),
  }),
);

async function save() {
  const clues: Clue[] = lines(form.clues).map((l) => {
    const m = l.match(DATED);

    return m ? { on: m[1], text: m[2] } : { text: l };
  });
  const password = form.password.trim();
  const saved = await act("host/settings", password ? { clues, password } : { clues }, "Code game saved");

  if (saved) form.password = "";
}
</script>

<template>
  <div class="panel">
    <h3>Missing Christmas Code</h3>
    <label for="hPw">New password {{ S.cfg.codeSet ? "(one is set)" : "(not set)" }}</label>
    <input
      id="hPw"
      v-model="form.password"
      autocomplete="off"
      placeholder="Leave blank to keep the current one"
    />
    <label for="hCl">
      Clues, one per line. Start a line with a date like 2026-12-10 | to hold it until that day.
    </label>
    <textarea id="hCl" v-model="form.clues" />
    <div class="row mt"><button @click="save">Save code game</button></div>
  </div>
</template>
