<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from "vue";
import { S, act, fmtD, headers, toast } from "../../lib/store";
import { follow } from "../../lib/forms";

const props = defineProps<{ date: string }>();
const MAX_BYTES = 10_000_000;
const CLIP_SECONDS = 3;

const tune = computed(() => S.tunes[props.date]);
const form = follow(
  () => [props.date, tune.value],
  () => ({
    start: Number(tune.value?.cutFrom ?? tune.value?.start) || 0,
    answers: (tune.value?.answers || []).join("\n"),
    hint: tune.value?.hint || "",
  }),
);
const fileInput = ref<HTMLInputElement>();
const player = ref<HTMLAudioElement>();
/** The song in the player: a file just picked, or the saved song fetched with the host's headers. */
const songUrl = ref("");
const songName = ref("");
const duration = ref(0);
const loading = ref(false);
let stopTimer: ReturnType<typeof setTimeout> | undefined;
let clipAudio: HTMLAudioElement | undefined;

/** Whether the start moved since the clip was cut, so the host knows saving will cut it again. */
const startChanged = computed(() => tune.value?.cutFrom !== undefined && tune.value.cutFrom !== form.start);

const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}${seconds % 1 ? `.${Math.round((seconds % 1) * 10)}` : ""}`;

function useSong(url: string, name: string) {
  if (songUrl.value.startsWith("blob:")) URL.revokeObjectURL(songUrl.value);

  songUrl.value = url;
  songName.value = name;
  duration.value = 0;
}

function pickFile() {
  const file = fileInput.value?.files?.[0];

  if (!file) return;

  if (file.size > MAX_BYTES) {
    toast("That song is too large. The limit is 10 MB.");
    fileInput.value!.value = "";

    return;
  }

  useSong(URL.createObjectURL(file), file.name);
}

/** The saved song is for hosts only, so it's fetched with the host's headers rather than linked. */
async function loadSavedSong() {
  if (!tune.value?.song) return;

  loading.value = true;

  try {
    const response = await fetch(tune.value.song, { headers: headers() });

    if (!response.ok) throw new Error(String(response.status));

    useSong(URL.createObjectURL(await response.blob()), "Saved song");
  } catch {
    toast("Could not load the saved song");
  } finally {
    loading.value = false;
  }
}

function stopAll() {
  clearTimeout(stopTimer);
  player.value?.pause();
  clipAudio?.pause();
}

/** Plays the 3 seconds players would hear from the chosen start, before saving. */
function preview() {
  const audio = player.value;

  if (!audio) return;

  stopAll();
  audio.currentTime = form.start;
  audio
    .play()
    .then(() => (stopTimer = setTimeout(() => audio.pause(), CLIP_SECONDS * 1000)))
    .catch(() => toast("Your browser blocked the audio. Try again."));
}

/** Sets the start to wherever the song player is. */
function startHere() {
  if (player.value) form.start = Math.round(player.value.currentTime * 10) / 10;
}

/** Plays the clip as saved on the server: exactly what players hear. */
async function playSavedClip() {
  if (!tune.value) return;

  stopAll();

  try {
    const response = await fetch(tune.value.src, { headers: headers() });

    clipAudio = new Audio(URL.createObjectURL(await response.blob()));
    clipAudio.currentTime = Number(tune.value.start) || 0;
    await clipAudio.play();
    stopTimer = setTimeout(() => clipAudio?.pause(), CLIP_SECONDS * 1000);
  } catch {
    toast("Could not play the saved clip");
  }
}

async function save() {
  const file = fileInput.value?.files?.[0];
  const fd = new FormData();

  fd.append("date", props.date);
  fd.append("start", String(form.start || 0));
  fd.append("hint", form.hint.trim());
  fd.append("answers", form.answers);

  if (file) {
    fd.append("file", file, file.name);
    toast("Uploading song…");
  }

  if ((await act("host/tune", fd, "Tune saved")) && fileInput.value) fileInput.value.value = "";
}

onBeforeUnmount(() => {
  stopAll();
  useSong("", "");
});
</script>

<template>
  <div class="panel">
    <h3>Tune for {{ fmtD(date) }}</h3>
    <p class="small muted">
      <template v-if="tune?.cutFrom !== undefined">
        A clip is posted, cut from {{ clock(tune.cutFrom) }} of the song.
      </template>
      <template v-else-if="tune">A clip is posted. Uploading a song replaces it.</template>
      <template v-else>No clip yet.</template>
      Upload the whole song (MP3 or WAV). The server cuts the 3 seconds players hear, so they never get the
      rest of it.
    </p>
    <label for="hTf">Song</label>
    <input id="hTf" ref="fileInput" type="file" accept=".mp3,.wav,audio/mpeg,audio/wav" @change="pickFile" />
    <div v-if="!songUrl && tune?.song" class="row mt-sm">
      <button class="ghost" :disabled="loading" @click="loadSavedSong">
        {{ loading ? "Loading…" : "Load the saved song to move the clip" }}
      </button>
    </div>
    <template v-if="songUrl">
      <p class="small muted mt-sm">
        {{ songName }}: play it, pause where the clip should start, then use “Start here”.
      </p>
      <audio
        ref="player"
        class="full"
        :src="songUrl"
        controls
        preload="auto"
        @loadedmetadata="duration = player?.duration || 0"
      />
      <input
        v-if="duration"
        v-model.number="form.start"
        class="full"
        type="range"
        min="0"
        :max="Math.max(0, duration - CLIP_SECONDS)"
        step="0.1"
        aria-label="Clip start"
      />
    </template>
    <label for="hTs">Clip starts at (seconds)</label>
    <div class="row">
      <input id="hTs" v-model.number="form.start" class="w-sm" type="number" min="0" step="0.1" />
      <span class="small muted">{{ clock(form.start || 0) }}</span>
      <template v-if="songUrl">
        <button class="ghost" @click="startHere">Start here</button>
        <button class="ghost" @click="preview">Preview 3 seconds</button>
      </template>
      <button v-if="tune" class="ghost" @click="playSavedClip">Play saved clip</button>
    </div>
    <p v-if="startChanged" class="small muted">Saving cuts the clip again from the new start.</p>
    <label for="hTa">Accepted answers, one per line</label>
    <textarea id="hTa" v-model="form.answers" placeholder="Jingle Bell Rock" />
    <label for="hTh">Hint (optional)</label>
    <input id="hTh" v-model="form.hint" />
    <div class="row mt">
      <button @click="save">Save tune</button>
      <button v-if="tune" class="ghost" @click="act('host/tune-delete', { date }, 'Clip removed')">
        Remove clip
      </button>
    </div>
    <p class="small muted">
      Answers stay on the server, so players can't peek. To change the answers, hint or start without a new
      song, leave the song empty.
    </p>
  </div>
</template>
