<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from "vue";
import { S, act, canPlay, fmtD, myPlay, session, toast } from "../../lib/store";
import { okSrc } from "../../lib/util";
import GameHead from "../../components/GameHead.vue";
import JoinGate from "../../components/JoinGate.vue";
import NotYet from "../../components/NotYet.vue";

const t = computed(() => S.tunes[S.today]);
const v = computed(() => myPlay().tune?.[S.today] || { tries: [] as string[] });
const tries = computed<string[]>(() => v.value.tries || []);
const done = computed(() => !!v.value.correct || tries.value.length >= 3);
const shown = computed(() =>
  tries.value.filter((_, i) => !(v.value.correct && i === tries.value.length - 1)),
);
const guess = ref("");
const ring = ref<SVGCircleElement>();

let audio: HTMLAudioElement | null = null,
  audioSrc = "",
  stopT: ReturnType<typeof setTimeout> | undefined;

function resetRing() {
  const r = ring.value;

  if (r) {
    r.style.transition = "none";
    r.style.strokeDashoffset = "289";
  }
}

async function play() {
  const tune = t.value;

  if (!tune || !okSrc(tune.src)) return;

  if (!audio || audioSrc !== tune.src) {
    let src = tune.src;

    if (session.test) {
      // In test mode a future day's clip needs the host headers, so fetch it rather than linking it.
      try {
        const r = await fetch(tune.src, {
          headers: { "x-host": session.host || "", "x-preview-date": session.test },
        });

        src = URL.createObjectURL(await r.blob());
      } catch {
        toast("Could not load the clip");
        return;
      }
    }

    audio = new Audio(src);
    audio.preload = "auto";
    audioSrc = tune.src;
  }

  const a = audio;
  const go = () => {
    a.currentTime = Number(tune.start) || 0;
    a.play()
      .then(() => {
        const r = ring.value;

        if (r) {
          resetRing();
          r.getBoundingClientRect();
          r.style.transition = "stroke-dashoffset 3s linear";
          r.style.strokeDashoffset = "0";
        }

        clearTimeout(stopT);
        stopT = setTimeout(() => {
          a.pause();
          resetRing();
        }, 3000);
      })
      .catch(() => toast("Your browser blocked the audio. Tap Play again."));
  };

  if (a.readyState >= 1) go();
  else {
    a.addEventListener("loadedmetadata", go, { once: true });
    a.load();
  }
}

async function submit() {
  const g = guess.value.trim();

  if (!g || !canPlay()) return;

  const d = await act("tune-guess", { guess: g });

  if (!d) return;

  guess.value = "";

  const r = d.plays.tune[S.today];

  if (r.correct) toast("You got it!");
  else toast(r.tries.length >= 3 ? "Out of guesses" : "Not quite");
}

onBeforeUnmount(() => {
  clearTimeout(stopT);
  audio?.pause();
});
</script>

<template>
  <GameHead
    title="Name That Christmas Tune"
    text="Listen to a 3 second clip and name the song. Three guesses a day. Replays are free."
  />
  <NotYet v-if="!t || !okSrc(t.src)" what="Today's clip" />
  <JoinGate v-else game="tune">
    <div class="panel player">
      <button class="playbtn" aria-label="Play the 3 second clip" @click="play">
        <svg viewBox="0 0 100 100">
          <circle cx="50" cy="50" r="46" fill="none" stroke="rgba(255,255,255,.25)" stroke-width="6" />
          <circle
            ref="ring"
            cx="50"
            cy="50"
            r="46"
            fill="none"
            stroke="#fff"
            stroke-width="6"
            stroke-dasharray="289"
            stroke-dashoffset="289"
          />
        </svg>
        <span class="px fs-24">Play</span>
      </button>
      <div class="full">
        <p class="muted">
          {{ fmtD(S.today) }}
          <template v-if="t.hint">· Hint: {{ t.hint }}</template>
        </p>
        <p v-if="done" class="q md">
          {{
            v.correct
              ? `You got it! +${Math.max(1, 4 - tries.length)} points`
              : "Out of guesses. Try again tomorrow."
          }}
        </p>
        <template v-else>
          <form class="row" @submit.prevent="submit">
            <input v-model="guess" class="grow" placeholder="Song title" autocomplete="off" />
            <button>Guess</button>
          </form>
          <p class="small muted">
            {{ 3 - tries.length }} {{ 3 - tries.length === 1 ? "guess" : "guesses" }} left
          </p>
        </template>
        <div class="tries">
          <span v-for="(x, i) in shown" :key="i">{{ x }}</span>
        </div>
      </div>
    </div>
  </JoinGate>
</template>
