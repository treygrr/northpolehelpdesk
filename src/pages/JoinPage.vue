<script setup lang="ts">
import { computed, reactive, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { S, act, api, joined, setToken, toast } from "../lib/store";
import { GAMES, type GameKey } from "../lib/games";
import HowTo from "../components/HowTo.vue";

const router = useRouter();
const me = computed(() => (joined() ? S.players[S.me!] : null));
const lock = computed(() => !!S.infil.dealt);
const login = reactive({ name: "", pin: "" });
const form = reactive({ name: "", pin: "", games: {} as Record<GameKey, boolean> });
const touched = ref(false);

async function doLogin() {
  try {
    const d = await api("login", { name: login.name.trim(), pin: login.pin.trim() });

    login.pin = "";
    setToken(d.token);
    toast("Welcome back!");
    router.push("/mygames");
  } catch (e) {
    toast((e as Error).message);
  }
}

async function save() {
  const n = form.name.trim().slice(0, 40);

  if (!n) {
    toast("Enter your name");
    return;
  }

  if (me.value) {
    if (await act("me", { name: n, games: form.games }, "Your games are saved")) touched.value = false;

    return;
  }

  if (!/^\d{4}$/.test(form.pin.trim())) {
    toast("Choose a 4-digit PIN");
    return;
  }

  try {
    const d = await api("signup", { name: n, pin: form.pin.trim(), games: form.games });

    form.pin = "";
    touched.value = false;
    setToken(d.token);
    toast(`Welcome to the games, ${n}!`);
    router.push("/mygames");
  } catch (e) {
    toast((e as Error).message);
  }
}

function all() {
  touched.value = true;
  for (const g of GAMES) if (!(g.k === "infil" && lock.value)) form.games[g.k] = true;
}

const jump = (k: string) =>
  document.getElementById(`hj-${k}`)?.scrollIntoView({ behavior: "smooth", block: "start" });

// Fill the form from the player's saved choices, unless they've started editing it.
watch(
  () => JSON.stringify(me.value || null),
  () => {
    if (touched.value) return;

    form.name = me.value?.name || "";
    for (const g of GAMES) form.games[g.k] = !!me.value?.games?.[g.k];
  },
  { immediate: true },
);
</script>

<template>
  <div class="wrap">
    <div class="head">
      <div>
        <h2>Sign up for the games</h2>
        <p>
          {{
            me
              ? `You're signed up as ${me.name}. Change your name or tick and untick games below, then save.`
              : "Enter the name your coworkers know you by, pick your games, and join. Your name appears on the leaderboard and the debate board."
          }}
        </p>
        <p class="small">
          Come back here any time to add or drop games. The Infiltration Protocol locks once missions are
          dealt.
        </p>
      </div>
    </div>
    <form v-if="!me" class="panel w-lg mb-lg" @submit.prevent="doLogin">
      <h3>Already signed up? Log in</h3>
      <div class="row bottom mt-xs">
        <div class="grow">
          <label for="lName">Your name</label>
          <input id="lName" v-model="login.name" maxlength="40" autocomplete="username" />
        </div>
        <div class="pin-field">
          <label for="lPin">PIN</label>
          <input
            id="lPin"
            v-model="login.pin"
            inputmode="numeric"
            pattern="[0-9]*"
            maxlength="4"
            autocomplete="current-password"
            type="password"
          />
        </div>
        <button>Log in</button>
      </div>
      <p class="note">Use this on a new device, or if you were logged out.</p>
    </form>
    <form @submit.prevent="save" @input="touched = true">
      <label for="jName">Your name</label>
      <input id="jName" v-model="form.name" class="w-md" maxlength="40" autocomplete="name" required />
      <div v-if="!me">
        <label for="jPin">Choose a 4-digit PIN</label>
        <input
          id="jPin"
          v-model="form.pin"
          class="w-sm"
          inputmode="numeric"
          pattern="[0-9]*"
          maxlength="4"
          autocomplete="new-password"
          type="password"
        />
        <p class="note mt-xs">
          You'll use your name and PIN to log in on other devices. Don't use your bank PIN.
        </p>
      </div>
      <label>Games</label>
      <div class="games">
        <label v-for="g in GAMES" :key="g.k" class="gc">
          <input v-model="form.games[g.k]" type="checkbox" :disabled="g.k === 'infil' && lock" />
          <b>{{ g.n }}</b>
          <span>{{ g.k === "infil" && lock ? "Missions already dealt. Sign-ups are closed." : g.d }}</span>
          <button type="button" class="link" @click.prevent="jump(g.k)">How to play</button>
        </label>
      </div>
      <div class="row mt-md">
        <button type="submit">{{ me ? "Save my games" : "Join the games" }}</button>
        <button type="button" class="ghost" @click="all">Select all</button>
      </div>
    </form>
    <div class="head mt-xl">
      <div>
        <h2>How each game works</h2>
        <p>
          Read up, then pick the games you want. All games run Monday, December 14 to Thursday, December 17.
          Winners are announced on December 17, and the top three win prizes.
        </p>
      </div>
    </div>
    <div class="hgrid">
      <div v-for="g in GAMES" :id="`hj-${g.k}`" :key="g.k" class="panel">
        <h3>{{ g.n }}</h3>
        <HowTo :game="g.k" />
      </div>
    </div>
  </div>
</template>
