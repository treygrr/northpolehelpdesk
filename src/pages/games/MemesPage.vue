<script setup lang="ts">
import { computed, ref } from "vue";
import {
  S,
  act,
  canPlay,
  fmtD,
  memePhase,
  memeRanks,
  memeVotes,
  myMemeId,
  myPlay,
  name,
  toast,
  voteClose,
  voteOpen,
} from "../../lib/store";
import { compress, hash, okSrc } from "../../lib/util";
import GameHead from "../../components/GameHead.vue";
import JoinGate from "../../components/JoinGate.vue";

const phase = computed(() => memePhase());
const mineId = computed(() => myMemeId());
const file = ref<HTMLInputElement>();
const caption = ref("");
const intro = computed(() => {
  if (phase.value === "submit") {
    return `Submit one Christmas or IT meme. Voting runs ${fmtD(voteOpen())} to ${fmtD(voteClose())}.`;
  }

  if (phase.value === "vote") {
    return `Voting is open until the end of ${fmtD(voteClose())}. Pick your favorite; you can change your vote. Names stay hidden.`;
  }

  return "Voting is closed. The top three are revealed.";
});
// Same random order for everyone each day, so no meme always sits at the top.
const voteOrder = computed(() =>
  Object.keys(S.memes).sort((a, b) => hash(a + S.today).localeCompare(hash(b + S.today))),
);
const votes = computed(() => memeVotes());
const ranks = computed(() => memeRanks());
const results = computed(() =>
  Object.keys(S.memes).sort((a, b) => (votes.value[b] || 0) - (votes.value[a] || 0)),
);
const PLACES = ["1st", "2nd", "3rd"];

/** "1st · Ann" for the top three once voting closes, otherwise nothing. */
function placeLabel(id: string) {
  const place = ranks.value.find((z) => z.id === id)?.place;

  return place && place <= 3 ? `${PLACES[place - 1]} · ${name(id)}` : "";
}

async function upload() {
  if (!canPlay()) return;

  const f = file.value?.files?.[0];

  if (!f) {
    toast("Choose an image first");
    return;
  }

  toast("Uploading…");

  let b: Blob;

  try {
    b = await compress(f, 1100, 0.85);

    if (b.size > 2_800_000) b = await compress(f, 800, 0.7);
  } catch {
    toast("That image couldn't be read. Try a JPG or PNG.");
    return;
  }

  const fd = new FormData();

  fd.append("file", b, "meme.jpg");
  fd.append("caption", caption.value.trim().slice(0, 140));

  if (await act("meme", fd, "Meme submitted!")) {
    caption.value = "";

    if (file.value) file.value.value = "";
  }
}

const vote = (id: string) => {
  if (canPlay()) act("play", { memeVote: id }, "Vote saved");
};
</script>

<template>
  <GameHead title="Christmas Meme Wars" :text="intro" />
  <JoinGate v-if="phase === 'submit'" game="memes">
    <div class="grid2">
      <div class="panel">
        <template v-if="mineId">
          <h3>Your entry</h3>
          <p class="muted small">Only you can see this until voting opens.</p>
          <div class="memes one">
            <div v-if="okSrc(S.memes[mineId].src)" class="meme">
              <img :src="S.memes[mineId].src" alt="Your meme entry" loading="lazy" />
              <div class="cap">{{ S.memes[mineId].caption }}</div>
              <div class="act">
                <button class="ghost" @click="act('meme-delete', {}, 'Meme removed')">Remove</button>
              </div>
            </div>
          </div>
        </template>
        <template v-else>
          <h3>Submit your meme</h3>
          <p class="muted small">One per person. Christmas or IT themed, office friendly. Images only.</p>
        </template>
        <label for="mFile">{{ mineId ? "Replace with a new image" : "Image" }}</label>
        <input id="mFile" ref="file" type="file" accept="image/*" />
        <label for="mCap">Caption (optional)</label>
        <input id="mCap" v-model="caption" maxlength="140" />
        <div class="row mt">
          <button @click="upload">{{ mineId ? "Replace my meme" : "Submit meme" }}</button>
        </div>
      </div>
      <div class="panel">
        <h3>{{ S.cfg.memeCount || 0 }} memes in the pile</h3>
        <p>
          Entries stay hidden until voting opens on {{ fmtD(voteOpen()) }}. Voting closes at the end of
          {{ fmtD(voteClose()) }}. Every meme is shown without a name.
        </p>
      </div>
    </div>
  </JoinGate>
  <JoinGate v-else-if="phase === 'vote'" game="memes">
    <div v-if="voteOrder.length" class="memes">
      <template v-for="id in voteOrder" :key="id">
        <div v-if="okSrc(S.memes[id].src)" :class="['meme', { voted: myPlay().memeVote === id }]">
          <img :src="S.memes[id].src" alt="Meme entry" loading="lazy" />
          <div class="cap">{{ S.memes[id].caption }}</div>
          <div class="act">
            <span v-if="S.memes[id].mine" class="pill">Your entry</span>
            <span v-else-if="myPlay().memeVote === id" class="pill ok">Your vote</span>
            <button v-else @click="vote(id)">Vote for this</button>
          </div>
        </div>
      </template>
    </div>
    <div v-else class="empty">No memes were submitted.</div>
  </JoinGate>
  <template v-else>
    <div v-if="results.length" class="memes">
      <template v-for="id in results" :key="id">
        <div v-if="okSrc(S.memes[id].src)" :class="['meme', { voted: myPlay().memeVote === id }]">
          <img :src="S.memes[id].src" alt="Meme entry" loading="lazy" />
          <div class="cap">{{ S.memes[id].caption }}</div>
          <div class="act">
            <span class="place">
              {{ placeLabel(id) }}
            </span>
            <span class="pill">{{ votes[id] || 0 }} votes</span>
          </div>
        </div>
      </template>
    </div>
    <div v-else class="empty">No memes were submitted.</div>
  </template>
</template>
