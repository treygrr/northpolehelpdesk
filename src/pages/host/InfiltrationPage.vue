<script setup lang="ts">
import { computed } from "vue";
import { S, START, act, fmtD, name, pre } from "../../lib/store";
import AgentAction from "../../components/host/AgentAction.vue";
import AgentTokens from "../../components/host/AgentTokens.vue";
import ConfirmButton from "../../components/ConfirmButton.vue";

const infil = computed(() => S.infil);
const secret = computed(() => S.secret || {});
const chain = computed<string[]>(() => secret.value.chain || []);
const agents = computed(() => Object.keys(S.players).filter((id) => S.players[id].games?.infil));
const dealHint = computed(() =>
  pre()
    ? `Dealing opens ${fmtD(START())}, when the games start.`
    : "Needs at least 3 agents. Dealing closes sign-ups for this game.",
);
const nextInChain = (i: number) => chain.value[(i + 1) % chain.value.length];
</script>

<template>
  <div class="panel">
    <h3>Infiltration Protocol</h3>

    <template v-if="!infil.dealt">
      <p>{{ agents.length }} agents opted in: {{ agents.map(name).join(", ") || "none yet" }}.</p>
      <button :disabled="agents.length < 3 || pre()" @click="act('host/deal', {}, 'Missions dealt')">
        Deal secret missions
      </button>
      <p class="small muted">{{ dealHint }}</p>
    </template>

    <template v-else>
      <p>
        {{ (infil.alive || []).length }} still standing.
        <template v-if="infil.winner">Winner: {{ name(infil.winner) }}</template>
      </p>
      <AgentTokens v-if="secret.codes" />

      <template v-if="!infil.winner">
        <AgentAction
          id="hAg"
          label="Record a completed mission. Which agent got their target?"
          route="host/tag"
          done="Mission recorded"
          :chain="chain"
        />
        <AgentAction
          id="hCo"
          label="Record a call-out. Which agent was caught by their target?"
          route="host/callout"
          done="Call-out recorded"
          :chain="chain"
        />
        <p class="small muted">
          The caught agent is out and their target takes their item. Whoever was hunting the caught agent now
          hunts that target.
        </p>
      </template>

      <details class="mt">
        <summary>Show the secret chain (don't show players)</summary>
        <ol class="small">
          <li v-for="(id, i) in chain" :key="id">
            {{ name(id) }}
            <template v-if="secret.codes?.[id]">({{ secret.codes[id] }})</template>
            → {{ name(nextInChain(i)) }}: {{ secret.missions?.[id] || "" }}
          </li>
        </ol>
      </details>

      <div class="row mt">
        <ConfirmButton
          class="ghost"
          confirm-text="Click again to wipe all missions"
          @confirm="act('host/reset', {}, 'Infiltration reset')"
        >
          Reset game
        </ConfirmButton>
      </div>
    </template>
  </div>
</template>
