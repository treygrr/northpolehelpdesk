<script setup lang="ts">
/*
 * Wraps every host page: the login until the panel is unlocked, then the controls that apply everywhere
 * and a tab for each section.
 */

import { S, act, endTest, session, setHost } from "../lib/store";
import { HOST_SECTIONS } from "../router";
import GameHead from "../components/GameHead.vue";
import HostLogin from "../components/host/HostLogin.vue";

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
  <div class="wrap">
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
      <nav class="subtabs" aria-label="Host panel">
        <RouterLink v-for="section in HOST_SECTIONS" :key="section.path" :to="`/host/${section.path}`">
          {{ section.title }}
        </RouterLink>
      </nav>
      <div class="host">
        <RouterView />
      </div>
    </template>
  </div>
</template>
