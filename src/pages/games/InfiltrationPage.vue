<script setup lang="ts">
import { computed, ref } from "vue";
import { S, fmtD, name, opted } from "../../lib/store";
import GameHead from "../../components/GameHead.vue";
import JoinGate from "../../components/JoinGate.vue";

const I = computed(() => S.infil);
const alive = computed<string[]>(() => I.value.alive || []);
const m = computed(() => S.mission);
const reveal = ref(false);
const enlisted = computed(() => Object.values(S.players).filter((p) => p.games?.infil).length);
const tags = computed(() => Object.entries<number>(I.value.tags || {}).sort((a, b) => b[1] - a[1]));
const stage = computed(() => {
  if (!I.value.dealt) return "waiting";

  if (!opted("infil") && !(m.value && (m.value.target || m.value.out))) return "closed";

  if (I.value.winner) return "winner";

  if (m.value?.out || !alive.value.includes(S.me!)) return "out";

  if (m.value?.target) return "active";

  return "loading";
});
</script>

<template>
  <GameHead
    title="The Festive Infiltration Protocol"
    text="Everyone gets a secret target and a Christmas mission. Pull it off and your target hands you their item, then their target becomes yours. But if your target catches on, they can call you out and take your item instead. Lose your item and you're out. Last agent with their item wins."
  />
  <div class="grid2">
    <div>
      <JoinGate v-if="stage === 'waiting'" game="infil">
        <div class="panel">
          <h3>{{ enlisted }} agents enlisted</h3>
          <p>
            Missions haven't been dealt yet. When the host deals them, your target and mission appear here.
            Keep it secret.
          </p>
        </div>
      </JoinGate>
      <div v-else-if="stage === 'closed'" class="empty">
        Missions were dealt on {{ fmtD(I.dealt) }}. Sign-ups for this round are closed.
      </div>
      <div v-else-if="stage === 'winner'" class="panel">
        <p class="q">{{ name(I.winner) }} is the last agent standing.</p>
      </div>
      <div v-else-if="stage === 'out'" class="dossier">
        <span class="stamp">Infiltrated</span>
        <dl>
          <template v-if="m?.codename">
            <dt>Agent ID</dt>
            <dd>{{ m.codename }}</dd>
          </template>
          <dt>Status</dt>
          <dd>Your token was taken. You're out, but your target lives on with the agent who got you.</dd>
        </dl>
      </div>
      <div v-else-if="stage === 'active'" class="dossier">
        <span class="stamp">Top secret</span>
        <dl>
          <template v-if="m!.codename">
            <dt>Your agent ID</dt>
            <dd>{{ m!.codename }}</dd>
          </template>
          <dt>Your target</dt>
          <dd>
            <span :class="{ redact: !reveal }">{{ name(m!.target) }}</span>
          </dd>
          <dt>Your mission</dt>
          <dd>
            <span :class="{ redact: !reveal }">{{ m!.mission || "" }}</span>
          </dd>
        </dl>
        <div class="row mt-md">
          <button class="ghost" @click="reveal = !reveal">
            {{ reveal ? "Hide dossier" : "Reveal dossier" }}
          </button>
        </div>
        <p v-if="m!.codename" class="small mt">
          Collect your {{ m!.codename }} token from the host and guard it. It's your life in the game.
        </p>
        <p class="small mt">
          Done it? Your target hands you their token. Tell the host so they can record it, and you'll inherit
          your target's mission and target. Careful: if your target works out that you're hunting them, they
          can call you out and take your item.
        </p>
      </div>
      <div v-else class="panel">Your dossier is loading…</div>
    </div>
    <div class="panel">
      <h3>{{ I.dealt ? `${alive.length} agents still standing` : "Field report" }}</h3>
      <table v-if="tags.length" class="small">
        <tbody>
          <tr v-for="[id, c] in tags" :key="id">
            <td>{{ name(id) }}</td>
            <td class="n">{{ c }} {{ c === 1 ? "item" : "items" }} taken</td>
          </tr>
        </tbody>
      </table>
      <p v-else class="muted">No items taken yet.</p>
    </div>
  </div>
</template>
