<script setup lang="ts">
import { computed } from "vue";
import { S, name } from "../../lib/store";

const codes = computed<Record<string, string>>(() => S.secret?.codes || {});
const agents = computed(() => Object.keys(codes.value).sort((a, b) => name(a).localeCompare(name(b))));
const isOut = (id: string) => !(S.infil.alive || []).includes(id);
</script>

<template>
  <details class="details-gap" open>
    <summary><b>Token hand-out list</b></summary>
    <p class="small muted">Give each agent the token printed with their agent ID.</p>
    <table class="small">
      <tbody>
        <tr v-for="id in agents" :key="id">
          <td>{{ name(id) }}</td>
          <td class="strong">{{ codes[id] }}</td>
          <td class="n">{{ isOut(id) ? "out" : "" }}</td>
        </tr>
      </tbody>
    </table>
    <p v-if="agents.length > 12" class="small muted">
      More than 12 agents, so some agent IDs repeat with a number. Print an extra token sheet and write the
      number on the copies.
    </p>
  </details>
</template>
