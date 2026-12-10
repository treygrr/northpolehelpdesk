<script setup lang="ts">
import { ref } from "vue";
import { api, setHost, toast } from "../../lib/store";
import GameHead from "../GameHead.vue";

const password = ref("");

async function unlock() {
  try {
    const d = await api("host/login", { password: password.value });

    setHost(d.hostToken);
    toast("Host panel unlocked");
  } catch (e) {
    toast((e as Error).message);
  } finally {
    password.value = "";
  }
}
</script>

<template>
  <GameHead title="Host panel" text="Enter the host password to manage the games." />
  <form class="panel w-md" @submit.prevent="unlock">
    <label for="hp1">Host password</label>
    <input id="hp1" v-model="password" type="password" autocomplete="current-password" required />
    <div class="row mt"><button>Unlock</button></div>
    <p class="note">The host password is set in the site's Netlify settings as HOST_PASSWORD.</p>
  </form>
</template>
