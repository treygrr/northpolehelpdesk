<script setup lang="ts">
import { ref, watch } from "vue";
import { act, endTest, fmtD, session, startTest, toast } from "../lib/store";
import ConfirmButton from "./ConfirmButton.vue";

const day = ref(session.test || "");

function exit() {
  endTest();
  toast("Back to the real games");
}

watch(
  () => session.test,
  (d) => {
    if (d) day.value = d;
  },
);
</script>

<template>
  <div v-if="session.test" class="testbar">
    <span>
      Test mode: the site is acting as if it's {{ fmtD(session.test) }}. Nothing here counts toward the real
      games.
    </span>
    <span class="row">
      <label for="tbDate">Day</label>
      <input id="tbDate" v-model="day" type="date" />
      <button type="button" class="ghost" @click="startTest(day)">Switch day</button>
      <ConfirmButton
        class="ghost"
        confirm-text="Click again to wipe"
        @confirm="act('host/test-reset', {}, 'Test data wiped')"
      >
        Wipe test data
      </ConfirmButton>
      <button type="button" class="dark" @click="exit">Exit test mode</button>
    </span>
  </div>
</template>
