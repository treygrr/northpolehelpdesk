<script setup lang="ts">
/*
 * One day's content: the debate, Wordle and Connections, and the tune clip. The day is in the address
 * (?date=2026-12-15), so a link opens the same day.
 */

import { computed } from "vue";
import { useRoute, useRouter } from "vue-router";
import { S } from "../../lib/store";
import DayPanel from "../../components/host/DayPanel.vue";
import TunePanel from "../../components/host/TunePanel.vue";

const route = useRoute();
const router = useRouter();

const firstDay = computed(() => (S.today < S.cfg.start ? S.cfg.start : S.today));

const date = computed({
  get: () => {
    const asked = route.query.date;

    return typeof asked === "string" && /^\d{4}-\d{2}-\d{2}$/.test(asked) ? asked : firstDay.value;
  },
  set: (day: string) => {
    router.replace({ query: { date: day } });
  },
});
</script>

<template>
  <DayPanel v-model:date="date" />
  <TunePanel :date="date" />
</template>
