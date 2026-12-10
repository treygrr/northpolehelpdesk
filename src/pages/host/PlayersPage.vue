<script setup lang="ts">
import { computed } from "vue";
import { S, act, name } from "../../lib/store";
import { GAMES } from "../../lib/games";
import ConfirmButton from "../../components/ConfirmButton.vue";

const players = computed(() => Object.keys(S.players).sort((a, b) => name(a).localeCompare(name(b))));
const gameCount = (id: string) => GAMES.filter((g) => S.players[id].games?.[g.k]).length;
</script>

<template>
  <div class="panel">
    <h3>Players ({{ players.length }})</h3>
    <p class="small muted">
      Removing a player deletes their sign-up, points, meme and duckling claims, and takes them out of the
      Infiltration chain. It can't be undone.
    </p>
    <table v-if="players.length" class="small">
      <tbody>
        <tr v-for="id in players" :key="id">
          <td>{{ name(id) }}</td>
          <td class="n">{{ gameCount(id) }} games</td>
          <td class="n">
            <ConfirmButton
              class="ghost sm"
              confirm-text="Click again to remove"
              @confirm="act('host/remove-player', { id }, 'Player removed')"
            >
              Remove
            </ConfirmButton>
          </td>
        </tr>
      </tbody>
    </table>
    <p v-else class="muted">No one has signed up yet.</p>
  </div>
</template>
