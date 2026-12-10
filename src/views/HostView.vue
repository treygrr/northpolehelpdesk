<script setup lang="ts">
import { computed, reactive, ref, watch } from "vue";
import { S, act, api, fmtD, name, pre, session, setHost, startTest, START, toast, endTest } from "../lib/store";
import { GAMES } from "../lib/games";
import { nCode, okSrc } from "../lib/util";
import GameHead from "../components/GameHead.vue";

/* unlock */
const pw = ref("");
async function unlock() {
  try { const d = await api("host/login", { password: pw.value }); pw.value = ""; setHost(d.hostToken); toast("Host panel unlocked"); }
  catch (e) { toast((e as Error).message); pw.value = ""; }
}
function lock() { if (session.test) endTest(); setHost(null); S.host = false; S.secret = null; }

/* Each form keeps its own copy and only reloads when the saved data changes, so live updates never
   wipe what a host is typing. */
function follow<T extends object>(source: () => unknown, fill: () => T) {
  const form = reactive(fill()) as T;
  watch(() => JSON.stringify(source()), () => Object.assign(form, fill()));
  return form;
}
const confirmBtn = reactive<Record<string, boolean>>({});
const twice = (key: string, fn: () => void) => { if (confirmBtn[key]) { confirmBtn[key] = false; fn(); } else confirmBtn[key] = true; };

const hostDate = ref(S.today < "2026-12-14" ? "2026-12-14" : S.today);
const cfg = computed(() => S.cfg);

/* daily content */
const dayForm = follow(() => [hostDate.value, S.days[hostDate.value]], () => {
  const d = S.days[hostDate.value] || {};
  const cn = d.conn || [];
  return { q: d.debate?.q || "", a: d.debate?.a || "", b: d.debate?.b || "", word: d.word || "", groups: [0, 1, 2, 3].map((i) => ({ name: cn[i]?.name || "", words: (cn[i]?.words || []).join(", ") })) };
});
function saveDay() {
  const conn = dayForm.groups.map((g) => ({ name: g.name.trim(), words: g.words.split(",").map((s: string) => s.trim().toUpperCase()).filter(Boolean) }));
  const w = dayForm.word.trim().toUpperCase().replace(/[^A-Z]/g, "");
  const doc: Record<string, unknown> = {};
  if (dayForm.q.trim()) doc.debate = { q: dayForm.q.trim(), a: dayForm.a.trim() || "Yes", b: dayForm.b.trim() || "No" };
  if (w) { if (w.length < 4) { toast("Word needs 4 to 7 letters"); return; } doc.word = w; }
  if (conn.some((g) => g.name || g.words.length)) {
    if (!conn.every((g) => g.name && g.words.length === 4)) { toast("Each group needs a name and exactly 4 words"); return; }
    doc.conn = conn;
  }
  act("host/day", { date: hostDate.value, doc }, "Saved " + fmtD(hostDate.value));
}

/* tune */
const tune = computed(() => S.tunes[hostDate.value]);
const tuneForm = follow(() => [hostDate.value, tune.value], () => ({ start: Number(tune.value?.start) || 0, answers: (tune.value?.answers || []).join("\n"), hint: tune.value?.hint || "" }));
const tuneFile = ref<HTMLInputElement>();
async function saveTune() {
  const f = tuneFile.value?.files?.[0];
  const fd = new FormData();
  fd.append("date", hostDate.value); fd.append("start", String(tuneForm.start || 0)); fd.append("hint", tuneForm.hint.trim()); fd.append("answers", tuneForm.answers);
  if (f) { if (f.size > 4_000_000) { toast("That file is too large. Trim the clip to under 4 MB."); return; } fd.append("file", f, f.name); toast("Uploading clip…"); }
  if (await act("host/tune", fd, "Tune saved") && tuneFile.value) tuneFile.value.value = "";
}

/* dates */
const dates = follow(() => [cfg.value.start, cfg.value.end, cfg.value.voteOpen, cfg.value.voteClose], () => ({ start: cfg.value.start || "2026-12-14", end: cfg.value.end || "2026-12-17", voteOpen: cfg.value.voteOpen || "2026-12-15", voteClose: cfg.value.voteClose || "2026-12-16" }));

/* code game */
const codeForm = follow(() => cfg.value.clues, () => ({ password: "", clues: (cfg.value.clues || []).map((c: any) => (c.on ? c.on + " | " : "") + c.text).join("\n") }));
async function saveCode() {
  const clues = codeForm.clues.split("\n").map((l: string) => l.trim()).filter(Boolean).map((l: string) => { const m = l.match(/^(\d{4}-\d{2}-\d{2})\s*\|\s*(.*)$/); return m ? { on: m[1], text: m[2] } : { text: l }; });
  const pw = codeForm.password.trim();
  if (await act("host/settings", pw ? { clues, password: pw } : { clues }, "Code game saved")) codeForm.password = "";
}

/* ducks */
const duckForm = follow(() => cfg.value.duckCodes, () => ({ regular: (cfg.value.duckCodes?.regular || []).join("\n"), golden: [].concat(cfg.value.duckCodes?.golden || []).join("\n") }));
function saveDucks() {
  const split = (s: string) => s.split("\n").map((x) => x.trim()).filter((x) => nCode(x));
  const regular = split(duckForm.regular), golden = split(duckForm.golden);
  if (!regular.length && !golden.length) { toast("Add some duckling codes"); return; }
  act("host/settings", { ducks: { regular, golden } }, regular.length + golden.length + " duckling codes saved");
}

/* players, infiltration */
const players = computed(() => Object.keys(S.players).sort((a, b) => name(a).localeCompare(name(b))));
const gamesOf = (id: string) => GAMES.filter((g) => S.players[id].games?.[g.k]).length;
const agents = computed(() => Object.keys(S.players).filter((id) => S.players[id].games?.infil));
const I = computed(() => S.infil);
const sec = computed(() => S.secret || {});
const chain = computed<string[]>(() => sec.value.chain || []);
const codesSorted = computed(() => Object.keys(sec.value.codes || {}).sort((a, b) => name(a).localeCompare(name(b))));
const tagAgent = ref(""), calloutAgent = ref("");
watch(chain, (c) => { if (!c.includes(tagAgent.value)) tagAgent.value = c[0] || ""; if (!c.includes(calloutAgent.value)) calloutAgent.value = c[0] || ""; }, { immediate: true });
const testDay = ref(cfg.value.start || "2026-12-14");
</script>

<template>
  <template v-if="!S.host">
    <GameHead title="Host panel" text="Enter the host password to manage the games." />
    <form class="panel" style="max-width:460px" @submit.prevent="unlock">
      <label for="hp1">Host password</label><input id="hp1" v-model="pw" type="password" autocomplete="current-password" required>
      <div class="row" style="margin-top:14px"><button>Unlock</button></div>
      <p class="note">The host password is set in the site's Netlify settings as HOST_PASSWORD.</p>
    </form>
  </template>
  <template v-else>
    <GameHead title="Host panel" text="Changes go live for everyone right away. To change the host password, update HOST_PASSWORD in the site's Netlify settings and redeploy.">
      <div class="row">
        <button :class="cfg.closed ? 'gold' : 'ghost'" @click="act('host/settings', { closed: !cfg.closed }, cfg.closed ? 'The games are open again' : 'The games are closed. Scores are frozen.')">{{ cfg.closed ? "Reopen the games" : "End the games now" }}</button>
        <button class="ghost" @click="lock">Lock panel</button>
      </div>
    </GameHead>
    <div class="host">
      <div class="panel" style="border-color:#f4b52e;border-width:2px">
        <h3>Test mode</h3>
        <p class="small">See the site exactly as players will on any game day: puzzles, hints, tune clips and meme voting included. Sign up as a test player and play anything. Test players, points and claims are kept apart from the real games and can be wiped at any time.</p>
        <p v-if="session.test"><b>Test mode is on</b> ({{ fmtD(session.test) }}). Use the gold bar at the top to switch days or exit.</p>
        <template v-else>
          <label for="tmDate">Day to test</label>
          <div class="row"><input id="tmDate" v-model="testDay" type="date" style="flex:1 1 180px"><button @click="startTest(testDay)">Start test mode</button></div>
        </template>
      </div>

      <div class="panel">
        <h3>Daily content</h3>
        <label for="hDate">Date</label><input id="hDate" v-model="hostDate" type="date">
        <label for="hQ">Debate question</label><input id="hQ" v-model="dayForm.q">
        <div class="conn-in"><input v-model="dayForm.a" placeholder="Side A" aria-label="Side A"><input v-model="dayForm.b" placeholder="Side B" aria-label="Side B"></div>
        <label for="hW">Wordle word (4 to 7 letters)</label><input id="hW" v-model="dayForm.word" maxlength="7">
        <label>Connections groups (name, then 4 words separated by commas)</label>
        <div v-for="(g, i) in dayForm.groups" :key="i" class="conn-in">
          <input v-model="g.name" :placeholder="'Group ' + (i + 1) + ' name'" :aria-label="'Group ' + (i + 1) + ' name'">
          <input v-model="g.words" placeholder="WORD, WORD, WORD, WORD" :aria-label="'Group ' + (i + 1) + ' words'">
        </div>
        <div class="row" style="margin-top:14px"><button @click="saveDay">Save this day</button></div>
      </div>

      <div class="panel">
        <h3>Tune for {{ fmtD(hostDate) }}</h3>
        <p class="small muted">{{ tune ? "A clip is posted. Uploading replaces it." : "No clip yet." }} Upload an MP3 or similar; players hear 3 seconds from the start point.</p>
        <label for="hTf">Audio file</label><input id="hTf" ref="tuneFile" type="file" accept="audio/*,video/mp4">
        <label for="hTs">Start at (seconds)</label><input id="hTs" v-model.number="tuneForm.start" type="number" min="0" step="0.5">
        <label for="hTa">Accepted answers, one per line</label><textarea id="hTa" v-model="tuneForm.answers" placeholder="Jingle Bell Rock" />
        <label for="hTh">Hint (optional)</label><input id="hTh" v-model="tuneForm.hint">
        <div class="row" style="margin-top:14px">
          <button @click="saveTune">Save tune</button>
          <button v-if="tune" class="ghost" @click="act('host/tune-delete', { date: hostDate }, 'Clip removed')">Remove clip</button>
        </div>
        <p class="small muted">Answers stay on the server, so players can't peek. To change answers without a new file, leave the file empty.</p>
      </div>

      <div class="panel">
        <h3>Game dates</h3>
        <div class="conn-in">
          <div><label for="hSt">Games start</label><input id="hSt" v-model="dates.start" type="date"></div>
          <div><label for="hEn">Games end (last day)</label><input id="hEn" v-model="dates.end" type="date"></div>
          <div><label for="hVo">Meme voting opens</label><input id="hVo" v-model="dates.voteOpen" type="date"></div>
          <div><label for="hVc">Meme voting closes</label><input id="hVc" v-model="dates.voteClose" type="date"></div>
        </div>
        <div class="row" style="margin-top:12px"><button @click="act('host/settings', { ...dates }, 'Dates saved')">Save dates</button></div>
        <p class="small muted">Page text such as "December 14 to 17" doesn't change with these dates.</p>
        <h3 style="margin-top:18px">Meme Wars entries</h3>
        <p class="small muted">{{ Object.keys(S.memes).length }} entries</p>
        <div class="memes" style="grid-template-columns:repeat(auto-fill,minmax(130px,1fr))">
          <template v-for="(m, id) in S.memes" :key="id">
            <div v-if="okSrc(m.src)" class="meme">
              <img :src="m.src" alt="">
              <div class="act" style="padding:8px"><span class="small">{{ name(String(id)) }}</span><button class="ghost" @click="act('host/meme-delete', { id }, 'Meme removed')">Remove</button></div>
            </div>
          </template>
        </div>
      </div>

      <div class="panel">
        <h3>Players ({{ players.length }})</h3>
        <p class="small muted">Removing a player deletes their sign-up, points, meme and duckling claims, and takes them out of the Infiltration chain. It can't be undone.</p>
        <table v-if="players.length" class="small"><tbody>
          <tr v-for="id in players" :key="id">
            <td>{{ name(id) }}</td><td class="n">{{ gamesOf(id) }} games</td>
            <td class="n"><button class="ghost" style="min-height:36px;padding:4px 12px;font-size:14px" @click="twice('rm' + id, () => act('host/remove-player', { id }, 'Player removed'))">{{ confirmBtn['rm' + id] ? "Click again to remove" : "Remove" }}</button></td>
          </tr>
        </tbody></table>
        <p v-else class="muted">No one has signed up yet.</p>
      </div>

      <div class="panel">
        <h3>Missing Christmas Code</h3>
        <label for="hPw">New password {{ cfg.codeSet ? "(one is set)" : "(not set)" }}</label>
        <input id="hPw" v-model="codeForm.password" autocomplete="off" placeholder="Leave blank to keep the current one">
        <label for="hCl">Clues, one per line. Start a line with a date like 2026-12-10 | to hold it until that day.</label>
        <textarea id="hCl" v-model="codeForm.clues" />
        <div class="row" style="margin-top:12px"><button @click="saveCode">Save code game</button></div>
      </div>

      <div class="panel">
        <h3>Santa's Lost Ducklings</h3>
        <p class="small muted">{{ cfg.duckTotal || 0 }} duckling codes set. Write each code on a duck. Saving replaces the list; codes already claimed keep counting only if they stay in the list.</p>
        <label for="hDk">Regular duck codes, one per line</label><textarea id="hDk" v-model="duckForm.regular" placeholder="QUACK-01" />
        <label for="hDg">Golden duck codes, one per line</label><textarea id="hDg" v-model="duckForm.golden" style="min-height:90px" />
        <div class="row" style="margin-top:12px"><button @click="saveDucks">Save duck codes</button></div>
      </div>

      <div class="panel">
        <h3>Infiltration Protocol</h3>
        <template v-if="!I.dealt">
          <p>{{ agents.length }} agents opted in: {{ agents.map(name).join(", ") || "none yet" }}.</p>
          <button :disabled="agents.length < 3 || pre()" @click="act('host/deal', {}, 'Missions dealt')">Deal secret missions</button>
          <p class="small muted">{{ pre() ? "Dealing opens " + fmtD(START()) + ", when the games start." : "Needs at least 3 agents. Dealing closes sign-ups for this game." }}</p>
        </template>
        <template v-else>
          <p>{{ (I.alive || []).length }} still standing.<template v-if="I.winner"> Winner: {{ name(I.winner) }}</template></p>
          <details v-if="sec.codes" open style="margin:6px 0 14px">
            <summary><b>Token hand-out list</b></summary>
            <p class="small muted">Give each agent the token printed with their agent ID.</p>
            <table class="small"><tbody>
              <tr v-for="id in codesSorted" :key="id"><td>{{ name(id) }}</td><td><b>{{ sec.codes[id] }}</b></td><td class="n">{{ (I.alive || []).includes(id) ? "" : "out" }}</td></tr>
            </tbody></table>
            <p v-if="codesSorted.length > 12" class="small muted">More than 12 agents, so some agent IDs repeat with a number. Print an extra token sheet and write the number on the copies.</p>
          </details>
          <template v-if="!I.winner">
            <label for="hAg">Record a completed mission. Which agent got their target?</label>
            <div class="row"><select id="hAg" v-model="tagAgent" style="flex:1 1 200px"><option v-for="id in chain" :key="id" :value="id">{{ name(id) }}</option></select><button @click="act('host/tag', { agent: tagAgent }, 'Mission recorded')">Record it</button></div>
            <label for="hCo">Record a call-out. Which agent was caught by their target?</label>
            <div class="row"><select id="hCo" v-model="calloutAgent" style="flex:1 1 200px"><option v-for="id in chain" :key="id" :value="id">{{ name(id) }}</option></select><button @click="act('host/callout', { agent: calloutAgent }, 'Call-out recorded')">Record it</button></div>
            <p class="small muted">The caught agent is out and their target takes their item. Whoever was hunting the caught agent now hunts that target.</p>
          </template>
          <details style="margin-top:14px">
            <summary>Show the secret chain (don't show players)</summary>
            <ol class="small"><li v-for="(id, i) in chain" :key="id">{{ name(id) }}<template v-if="sec.codes?.[id]"> ({{ sec.codes[id] }})</template> → {{ name(chain[(i + 1) % chain.length]) }}: {{ sec.m?.[id] || "" }}</li></ol>
          </details>
          <div class="row" style="margin-top:12px"><button class="ghost" @click="twice('reset', () => act('host/reset', {}, 'Infiltration reset'))">{{ confirmBtn.reset ? "Click again to wipe all missions" : "Reset game" }}</button></div>
        </template>
      </div>
    </div>
  </template>
</template>
