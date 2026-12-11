<script setup lang="ts">
import { S, act, toast } from "../../lib/store";
import { follow, lines } from "../../lib/forms";
import { nCode } from "../../lib/util";

const form = follow(
  () => S.cfg.duckCodes,
  () => ({
    regular: (S.cfg.duckCodes?.regular || []).join("\n"),
    golden: (S.cfg.duckCodes?.golden || []).join("\n"),
  }),
);

/** Letters and digits that can't be misread on a duck: no 0/O, 1/I/L, 5/S, 2/Z, 8/B. */
const CODE_LETTERS = "ACDEFGHJKMNPQRTUVWXY34679";

/** A random code, e.g. QUACK-7KFM: with 25⁴ possibilities, nobody can guess them in order. */
function randomCode(prefix: string) {
  const picks = crypto.getRandomValues(new Uint32Array(4));

  return `${prefix}-${Array.from(picks, (pick) => CODE_LETTERS[pick % CODE_LETTERS.length]).join("")}`;
}

/** Adds random codes to a list, for hosts to copy onto the ducks. */
function addCodes(list: "regular" | "golden", count: number) {
  const prefix = list === "golden" ? "GOLD" : "QUACK";
  const added = Array.from({ length: count }, () => randomCode(prefix));

  form[list] = [...lines(form[list]), ...added].join("\n");
}

function save() {
  const codes = (text: string) => lines(text).filter((x) => nCode(x));
  const regular = codes(form.regular);
  const golden = codes(form.golden);

  if (!regular.length && !golden.length) return toast("Add some duckling codes");

  act(
    "host/settings",
    { ducks: { regular, golden } },
    `${regular.length + golden.length} duckling codes saved`,
  );
}
</script>

<template>
  <div class="panel">
    <h3>Santa's Lost Ducklings</h3>
    <p class="small muted">
      {{ S.cfg.duckTotal || 0 }} duckling codes set. Write each code on a duck. Saving replaces the list;
      codes already claimed keep counting only if they stay in the list. Use random codes, not QUACK-01,
      QUACK-02 and so on: numbered codes can be guessed without finding a duck.
    </p>
    <label for="hDk">Regular duck codes, one per line</label>
    <textarea id="hDk" v-model="form.regular" placeholder="QUACK-7KFM" />
    <div class="row mt-sm">
      <button class="ghost" @click="addCodes('regular', 10)">Add 10 random codes</button>
    </div>
    <label for="hDg">Golden duck codes, one per line</label>
    <textarea id="hDg" v-model="form.golden" class="short" placeholder="GOLD-3HQX" />
    <div class="row mt-sm">
      <button class="ghost" @click="addCodes('golden', 1)">Add a random golden code</button>
    </div>
    <div class="row mt"><button @click="save">Save duck codes</button></div>
  </div>
</template>
