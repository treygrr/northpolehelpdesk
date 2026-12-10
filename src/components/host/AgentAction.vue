<script setup lang="ts">
// Pick an agent from the chain and record something that happened to them.
import { ref, watch } from "vue";
import { act, name } from "../../lib/store";

const props = defineProps<{ id: string; label: string; route: string; done: string; chain: string[] }>();
const agent = ref("");

// Keep a valid choice as agents drop out.
watch(
  () => props.chain,
  (chain) => {
    if (!chain.includes(agent.value)) agent.value = chain[0] || "";
  },
  { immediate: true },
);
</script>

<template>
  <label :for="id">{{ label }}</label>
  <div class="row">
    <select :id="id" v-model="agent" class="grow">
      <option v-for="a in chain" :key="a" :value="a">{{ name(a) }}</option>
    </select>
    <button @click="act(route, { agent }, done)">Record it</button>
  </div>
</template>
