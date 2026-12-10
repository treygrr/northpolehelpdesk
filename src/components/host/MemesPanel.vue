<script setup lang="ts">
import { S, act, name } from "../../lib/store";
import { okSrc } from "../../lib/util";
</script>

<template>
  <div class="panel">
    <h3>Meme Wars entries</h3>
    <p class="small muted">{{ Object.keys(S.memes).length }} entries</p>
    <div class="memes thumbs">
      <template v-for="(meme, id) in S.memes" :key="id">
        <div v-if="okSrc(meme.src)" class="meme">
          <img :src="meme.src" alt="" />
          <div class="act tight">
            <span class="small">{{ name(String(id)) }}</span>
            <button class="ghost" @click="act('host/meme-delete', { id }, 'Meme removed')">Remove</button>
          </div>
        </div>
      </template>
    </div>
  </div>
</template>
