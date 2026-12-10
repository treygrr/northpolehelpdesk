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
      codes already claimed keep counting only if they stay in the list.
    </p>
    <label for="hDk">Regular duck codes, one per line</label>
    <textarea id="hDk" v-model="form.regular" placeholder="QUACK-01" />
    <label for="hDg">Golden duck codes, one per line</label>
    <textarea id="hDg" v-model="form.golden" class="short" />
    <div class="row mt"><button @click="save">Save duck codes</button></div>
  </div>
</template>
