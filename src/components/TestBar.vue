<script setup lang="ts">
import { ref, watch } from "vue";
import { act, endTest, fmtD, session, startTest, toast } from "../lib/store";
const pick = ref(session.test || "");
watch(() => session.test, (d) => { if (d) pick.value = d; });
const sure = ref(false);
function wipe() {
  if (!sure.value) { sure.value = true; return; }
  sure.value = false;
  act("host/test-reset", {}, "Test data wiped");
}
function exit() { endTest(); toast("Back to the real games"); }
</script>
<template>
  <div v-if="session.test" style="position:relative;z-index:6;background:#f4b52e;color:#2a1d00;padding:8px max(5vw,16px);display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;font-weight:700">
    <span>Test mode: the site is acting as if it's {{ fmtD(session.test) }}. Nothing here counts toward the real games.</span>
    <span class="row" style="gap:8px">
      <label for="tbDate" style="margin:0;font-size:14px">Day</label>
      <input id="tbDate" v-model="pick" type="date" style="width:auto;min-height:36px;padding:4px 8px;background:#fff7df;color:#2a1d00">
      <button type="button" class="ghost" style="min-height:36px;padding:4px 12px;color:#2a1d00;border-color:#2a1d00" @click="startTest(pick)">Switch day</button>
      <button type="button" class="ghost" style="min-height:36px;padding:4px 12px;color:#2a1d00;border-color:#2a1d00" @click="wipe">{{ sure ? "Click again to wipe" : "Wipe test data" }}</button>
      <button type="button" style="min-height:36px;padding:4px 12px;background:#2a1d00;color:#fff" @click="exit">Exit test mode</button>
    </span>
  </div>
</template>
