<script setup lang="ts">
import { ref } from "vue";
import { S, act, endTest, session, setHost } from "../lib/store";
import GameHead from "../components/GameHead.vue";
import HostLogin from "../components/host/HostLogin.vue";
import TestModePanel from "../components/host/TestModePanel.vue";
import DayPanel from "../components/host/DayPanel.vue";
import TunePanel from "../components/host/TunePanel.vue";
import DatesPanel from "../components/host/DatesPanel.vue";
import MemesPanel from "../components/host/MemesPanel.vue";
import PlayersPanel from "../components/host/PlayersPanel.vue";
import CodePanel from "../components/host/CodePanel.vue";
import DucksPanel from "../components/host/DucksPanel.vue";
import InfilPanel from "../components/host/InfilPanel.vue";

/** The day being edited, shared by the daily content and tune panels. */
const date = ref(S.today < "2026-12-14" ? "2026-12-14" : S.today);

function lock() {
  if (session.test) endTest();

  setHost(null);
  S.host = false;
  S.secret = null;
}

function toggleClosed() {
  const closed = !S.cfg.closed;

  act(
    "host/settings",
    { closed },
    closed ? "The games are closed. Scores are frozen." : "The games are open again",
  );
}
</script>

<template>
  <HostLogin v-if="!S.host" />
  <template v-else>
    <GameHead
      title="Host panel"
      text="Changes go live for everyone right away. To change the host password, update HOST_PASSWORD in the site's Netlify settings and redeploy."
    >
      <div class="row">
        <button :class="S.cfg.closed ? 'gold' : 'ghost'" @click="toggleClosed">
          {{ S.cfg.closed ? "Reopen the games" : "End the games now" }}
        </button>
        <button class="ghost" @click="lock">Lock panel</button>
      </div>
    </GameHead>
    <div class="host">
      <TestModePanel />
      <DayPanel v-model:date="date" />
      <TunePanel :date="date" />
      <DatesPanel />
      <MemesPanel />
      <PlayersPanel />
      <CodePanel />
      <DucksPanel />
      <InfilPanel />
    </div>
  </template>
</template>
