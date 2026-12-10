/*
 * App state, the API, and the live connection.
 * The server pushes this viewer's state over a WebSocket whenever anything changes. If the socket is down,
 * the page polls GET /api/state every 15 seconds until it reconnects. Actions are plain HTTP POSTs.
 */

import { reactive, ref } from "vue";
import { GAMES, ROUTES, type GameKey } from "./games";
import { fmtD, pDate, fmtShort, ymd } from "./util";

/**
 * Game data as the server sends it. Its shape is checked where it's used, so this is the one place the
 * page allows `any`.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = Record<string, any>;

export const S = reactive({
  live: false,
  today: ymd(new Date()),
  me: null as string | null,
  host: false,
  test: false,
  players: {} as Record<string, Json>,
  plays: {} as Record<string, Json>,
  memes: {} as Record<string, Json>,
  days: {} as Record<string, Json>,
  tunes: {} as Record<string, Json>,
  cfg: {} as Json,
  infil: {} as Json,
  claims: {} as Record<string, Json>,
  mission: null as Json | null,
  secret: null as Json | null,
});

/* ---------- session: player token, host token, test day ---------- */
const ss = (k: string) => {
  try {
    return sessionStorage.getItem(k);
  } catch {
    return null;
  }
};

const ls = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};

const setStore = (st: "local" | "session", k: string, v: string | null) => {
  try {
    const s = st === "local" ? localStorage : sessionStorage;

    if (v === null) s.removeItem(k);
    else s.setItem(k, v);
  } catch {
    /* private mode */
  }
};

export const session = reactive({ test: ss("npd-test"), host: ss("npd-host"), token: null as string | null });

const tokenKey = () => (session.test ? "npd-token-test" : "npd-token");

session.token = ls(tokenKey());

export function setToken(t: string | null) {
  session.token = t;
  setStore("local", tokenKey(), t);
  hello();
}

export function setHost(t: string | null) {
  session.host = t;
  setStore("session", "npd-host", t);
  hello();
}

export function logout() {
  setToken(null);
  S.me = null;
  toast("Logged out");
}

export function startTest(day: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day || "")) {
    toast("Pick a day to test");
    return;
  }

  session.test = day;
  setStore("session", "npd-test", day);
  session.token = ls(tokenKey());
  toast(`Test mode: ${fmtD(day)}`);
  hello();
  location.hash = "board";
}

export function endTest() {
  session.test = null;
  setStore("session", "npd-test", null);
  session.token = ls(tokenKey());
  hello();
}

/* ---------- toast and banner ---------- */
export const toastMsg = ref("");

let toastT: ReturnType<typeof setTimeout> | undefined;

export function toast(m: string) {
  toastMsg.value = m;
  clearTimeout(toastT);
  toastT = setTimeout(() => (toastMsg.value = ""), 2800);
}

export const offline = ref(false);

/* ---------- route (hash) ---------- */
const readRoute = () => {
  const h = location.hash.slice(1);

  return ROUTES.includes(h) ? h : "board";
};

export const route = ref(readRoute());

addEventListener("hashchange", () => {
  route.value = readRoute();
});

/* ---------- API ---------- */
function headers(): Record<string, string> {
  const h: Record<string, string> = {};

  if (session.token) h.authorization = `Bearer ${session.token}`;

  if (session.host) h["x-host"] = session.host;

  if (session.test) h["x-preview-date"] = session.test;

  return h;
}

export async function api(path: string, body?: Json | FormData): Promise<Json> {
  const h = headers();
  let payload: BodyInit | undefined;

  if (body instanceof FormData) payload = body;
  else if (body) {
    h["content-type"] = "application/json";
    payload = JSON.stringify(body);
  }

  let r: Response;

  try {
    r = await fetch(`/api/${path}`, {
      method: body ? "POST" : "GET",
      headers: h,
      body: payload,
      cache: "no-store",
    });
  } catch {
    throw new Error("Can't reach the game server. Check your connection.");
  }

  let d: Json = {};

  try {
    d = await r.json();
  } catch {
    /* empty */
  }

  if (r.status === 401 && path.startsWith("host/") && path !== "host/login") setHost(null);

  if (!r.ok) throw new Error(d.error || "Something went wrong. Try again.");

  return d;
}

export function apply(d: Json) {
  if (session.test && !d.test) {
    endTest();
    toast("Test mode ended. Unlock the Host panel to start it again.");
    return;
  }

  S.live = true;

  if (d.today) S.today = d.today;

  S.me = d.me;
  S.host = !!d.host;
  S.test = !!d.test;

  if (!d.host && session.host) {
    session.host = null;
    setStore("session", "npd-host", null);
  }

  S.players = d.players || {};
  S.plays = d.plays || {};
  S.memes = d.memes || {};
  S.days = d.days || {};
  S.tunes = d.tunes || {};
  S.cfg = d.cfg || {};
  S.infil = d.infil || {};
  S.claims = d.claims || {};
  S.mission = d.mission || null;
  S.secret = d.secret || null;

  if (session.token && !d.me) {
    session.token = null;
    setStore("local", tokenKey(), null);
  }
}

export async function refresh() {
  try {
    apply(await api("state"));
    offline.value = false;
  } catch {
    offline.value = true;
  }
}

let busy = false;

/** Runs an action. Shows its error as a toast and returns null on failure. */
export async function act(path: string, body: Json | FormData = {}, okMsg?: string): Promise<Json | null> {
  if (busy) return null;

  busy = true;
  try {
    const d = await api(path, body);

    if (d.plays && S.me) {
      S.plays[S.me] = d.plays;

      if (d.day) S.days[S.today] = d.day;
    }

    if (okMsg) toast(okMsg);

    return d;
  } catch (e) {
    toast((e as Error).message);
    return null;
  } finally {
    busy = false;

    if (!socketOpen()) refresh();
  }
}

/* ---------- live connection ---------- */
let ws: WebSocket | null = null;
let retry = 0;
let pollT: ReturnType<typeof setInterval> | undefined;
const socketOpen = () => ws?.readyState === WebSocket.OPEN;

function hello() {
  if (socketOpen())
    ws!.send(JSON.stringify({ t: "hello", token: session.token, host: session.host, preview: session.test }));
  else refresh();
}

function startPolling() {
  if (pollT) return;

  pollT = setInterval(() => {
    if (document.visibilityState === "visible") refresh();
  }, 15000);
}

function stopPolling() {
  clearInterval(pollT);
  pollT = undefined;
}

export function connect() {
  const sock = new WebSocket(
    `${(location.protocol === "https:" ? "wss://" : "ws://") + location.host}/api/ws`,
  );

  ws = sock;
  sock.onopen = () => {
    retry = 0;
    stopPolling();
    offline.value = false;
    hello();
  };

  sock.onmessage = (ev) => {
    try {
      const msg = JSON.parse(ev.data);

      if (msg.t === "state") {
        apply(msg.data);
        offline.value = false;
      }
    } catch {
      /* ignore */
    }
  };

  sock.onclose = (ev) => {
    if (ws !== sock) return;

    ws = null;
    startPolling();
    refresh();

    // 1012: the server is restarting (a deploy); its replacement is ready, so reconnect now.
    const wait = ev.code === 1012 ? 0 : Math.min(15000, 1000 * 2 ** retry++);

    setTimeout(connect, wait);
  };
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && !socketOpen()) refresh();
});

/* ---------- derived game info ---------- */
export const name = (id: string) => S.players[id]?.name || "Someone";

export const myPlay = (): Json => (S.me && S.plays[S.me]) || {};

export const opted = (k: GameKey) => !!S.players[S.me || ""]?.games?.[k];

export const joined = () => !!(S.me && S.players[S.me]);

export const day = (): Json | null => S.days[S.today] || null;

export const START = () => S.cfg.start || "2026-12-14";

export const END = () => S.cfg.end || "2026-12-17";

export const pre = () => S.today < START();

export const over = () => !!S.cfg.closed || S.today > END();

export const voteOpen = () => S.cfg.voteOpen || "2026-12-15";

export const voteClose = () => S.cfg.voteClose || "2026-12-16";

export function memePhase(): "submit" | "vote" | "done" {
  if (S.today < voteOpen()) return "submit";

  return S.today <= voteClose() ? "vote" : "done";
}

export const myMemeId = () => Object.keys(S.memes).find((id) => S.memes[id].mine) || null;

export function canPlay() {
  if (pre()) {
    toast(`The games start ${fmtD(START())}`);
    return false;
  }

  if (over()) {
    toast("The games are over");
    return false;
  }

  if (!S.me) {
    toast("Log in or sign up to play");
    return false;
  }

  return true;
}

/** Vote counts per meme. Only known once voting closes (the server hides votes until then). */
export function memeVotes() {
  const v: Record<string, number> = {};

  if (memePhase() !== "done") return v;

  for (const [id, p] of Object.entries(S.plays)) {
    const m = p.memeVote;

    if (m && m !== id && S.memes[m] && S.players[id]) v[m] = (v[m] || 0) + 1;
  }

  return v;
}

export function memeRanks() {
  const v = memeVotes();
  const ids = Object.keys(S.memes).filter((id) => v[id] > 0);

  return ids
    .map((id) => ({ id, votes: v[id], place: 1 + ids.filter((o) => v[o] > v[id]).length }))
    .sort((a, b) => a.place - b.place);
}

export function codeSolvers() {
  return Object.entries(S.plays)
    .filter(([id, p]) => S.players[id] && p.code?.solvedAt)
    .map(([id, p]) => ({ id, at: p.code.solvedAt as number }))
    .sort((a, b) => a.at - b.at);
}

export function duckOwners() {
  const own: Record<string, Json> = {};

  for (const [h, c] of Object.entries(S.claims || {})) if (c && S.players[c.id]) own[h] = c;
  return own;
}

export type Score = Record<GameKey, number> & { total: number };

export function scores(): Record<string, Score> {
  const out: Record<string, Score> = {};

  for (const id of Object.keys(S.players)) {
    const p = S.plays[id] || {};
    const o = { debate: 0, memes: 0, tune: 0, wordle: 0, conn: 0, infil: 0, code: 0, ducks: 0, total: 0 };

    o.debate = Object.keys(p.debate || {}).length;
    for (const v of Object.values<Json>(p.wordle || {}))
      if (v?.won) o.wordle += Math.max(1, 7 - (v.guesses || []).length);
    for (const v of Object.values<Json>(p.conn || {})) {
      const f = (v?.found || []).length;

      o.conn += f + (f === 4 && !v.mistakes ? 1 : 0);
    }

    for (const v of Object.values<Json>(p.tune || {}))
      if (v?.correct) o.tune += Math.max(1, 4 - (v.tries || []).length);

    if (S.players[id].meme) o.memes += 2;

    if (p.memeVote) o.memes += 1; // the server only sends valid votes

    out[id] = o;
  }

  if (memePhase() === "done")
    memeRanks().forEach((x) => {
      if (out[x.id]) out[x.id].memes += [10, 6, 3][x.place - 1] || 0;
    });

  for (const [id, c] of Object.entries<number>(S.infil.tags || {})) if (out[id]) out[id].infil += 3 * c;

  if (S.infil.winner && out[S.infil.winner]) out[S.infil.winner].infil += 10;
  else if (S.infil.dealt && over() && (S.infil.alive || []).length > 1)
    for (const id of S.infil.alive) if (out[id]) out[id].infil += 3;

  codeSolvers().forEach((x, i) => {
    out[x.id].code += [15, 10, 8][i] ?? 5;
  });
  for (const o of Object.values(duckOwners())) if (out[o.id]) out[o.id].ducks += o.gold ? 5 : 1;
  for (const o of Object.values(out)) o.total = GAMES.reduce((a, g) => a + o[g.k], 0);
  return out;
}

export function ranked() {
  const sc = scores();
  const ids = Object.keys(sc).sort((a, b) => sc[b].total - sc[a].total || name(a).localeCompare(name(b)));

  return ids.map((id) => ({ id, s: sc[id], rank: 1 + ids.filter((o) => sc[o].total > sc[id].total).length }));
}

/** One-line status of a game for today, and its style: "on" (to do), "done", or "". */
export function status(k: GameKey): [string, string] {
  const p = myPlay();
  const d = day();

  if (pre()) return [`Starts ${fmtShort(START())}`, ""];

  if (over()) return ["Game over", "done"];

  switch (k) {
    case "debate":
      if (!d?.debate) return ["No question today", ""];

      return p.debate?.[S.today] ? ["Voted", "done"] : ["Vote now", "on"];
    case "memes": {
      const ph = memePhase();

      if (ph === "submit") return myMemeId() ? ["Meme submitted", "done"] : ["Submissions open", "on"];

      if (ph === "vote") return p.memeVote ? ["Voted", "done"] : ["Voting open", "on"];

      return ["Results are in", "done"];
    }

    case "tune": {
      const v = p.tune?.[S.today];

      if (!S.tunes[S.today]) return ["No clip yet", ""];

      if (v?.correct) return ["Solved", "done"];

      return (v?.tries || []).length >= 3 ? ["Out of tries", "done"] : ["Play today's clip", "on"];
    }

    case "wordle": {
      const v = p.wordle?.[S.today];

      if (!(d?.word || d?.len)) return ["No word today", ""];

      if (!v?.done) return ["Play now", "on"];

      return v.won ? ["Solved", "done"] : ["Missed it", "done"];
    }

    case "conn":
      if (!d?.conn) return ["No puzzle today", ""];

      return p.conn?.[S.today]?.done ? ["Done", "done"] : ["Play now", "on"];
    case "infil":
      if (!S.infil.dealt) return ["Not dealt yet", ""];

      if (S.infil.winner) return ["Game over", "done"];

      return (S.infil.alive || []).includes(S.me) ? ["Mission active", "on"] : ["Out of the game", "done"];
    case "code":
      return p.code?.solvedAt ? ["Cracked it", "done"] : ["Hunt for clues", "on"];
    case "ducks": {
      const n = Object.values(duckOwners()).filter((o) => o.id === S.me).length;

      return [n ? `${n} found` : "Keep looking", n ? "done" : "on"];
    }
  }
}

export { fmtD, pDate };
