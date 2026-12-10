<script setup lang="ts">
import { S, act } from "../../lib/store";
import { follow } from "../../lib/forms";

const dates = follow(
  () => [S.cfg.start, S.cfg.end, S.cfg.voteOpen, S.cfg.voteClose],
  () => ({
    start: S.cfg.start || "2026-12-14",
    end: S.cfg.end || "2026-12-17",
    voteOpen: S.cfg.voteOpen || "2026-12-15",
    voteClose: S.cfg.voteClose || "2026-12-16",
  }),
);
const FIELDS = [
  { key: "start", id: "hSt", label: "Games start" },
  { key: "end", id: "hEn", label: "Games end (last day)" },
  { key: "voteOpen", id: "hVo", label: "Meme voting opens" },
  { key: "voteClose", id: "hVc", label: "Meme voting closes" },
] as const;
</script>

<template>
  <div class="panel">
    <h3>Game dates</h3>
    <div class="conn-in">
      <div v-for="f in FIELDS" :key="f.key">
        <label :for="f.id">{{ f.label }}</label>
        <input :id="f.id" v-model="dates[f.key]" type="date" />
      </div>
    </div>
    <div class="row mt">
      <button @click="act('host/settings', { ...dates }, 'Dates saved')">Save dates</button>
    </div>
    <p class="small muted">Page text such as "December 14 to 17" doesn't change with these dates.</p>
  </div>
</template>
