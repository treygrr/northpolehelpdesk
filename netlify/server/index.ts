/* North Pole Help Desk game server (Netlify Server).
   HTTP under /api/* for actions; a WebSocket at /api/ws pushes each viewer their own copy of the game
   state whenever anything changes. GET /api/state stays as a fallback for clients without a socket. */
import {
  getWebSockets,
  onShutdown,
  upgradeWebSocket,
  type Config,
  type Context,
  type WebSocket,
} from "@netlify/server";
import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import {
  changed,
  claimOnce,
  db,
  delMedia,
  delRec,
  ensureLoaded,
  getMedia,
  putMedia,
  putRec,
  serial,
  setDay,
  setInfil,
  setOnChange,
  setSecret,
  setSettings,
  setTune,
  space,
  wipeTest,
  type Json,
  type Space,
} from "./data.ts";
import {
  AGENT_IDS,
  GAME_KEYS,
  MISSIONS,
  buildState,
  hmac,
  isDate,
  isOver,
  isPre,
  memeFromAnon,
  memePhase,
  merge,
  upperWords,
  nCode,
  nSong,
  realToday,
  settings,
  today,
  viewDay,
  type Viewer,
} from "./rules.ts";

export const config: Config = { path: "/api/*", scale: { max: 1 } };

/* ---------- tokens ---------- */
const sign = (body: string) => `${Buffer.from(body).toString("base64url")}.${hmac(body)}`;
function verify(tok: string | null | undefined): string | null {
  if (!tok) return null;
  const [b, s] = String(tok).split(".");
  if (!b || !s) return null;
  const body = Buffer.from(b, "base64url").toString();
  const want = hmac(body);
  if (want.length !== s.length || !timingSafeEqual(Buffer.from(want), Buffer.from(s))) return null;
  const [kind, id, exp] = body.split("|");
  if (!(Number(exp) >= Date.now())) return null;
  return `${kind}|${id}`;
}
const DAY = 24 * 60 * 60 * 1000;
const userToken = (id: string, test: boolean) => sign(`${test ? "t" : "u"}|${id}|${Date.now() + 60 * DAY}`);
const hostToken = () => sign(`h|host|${Date.now() + 7 * DAY}`);
const pinHash = (pin: string, salt: string) => scryptSync(pin, salt, 32).toString("hex");

/** Works out who is asking from their tokens. Preview days are for hosts only. */
function viewerFrom(
  token: string | null | undefined,
  host: string | null | undefined,
  preview: string | null | undefined,
): Viewer {
  const isHost = verify(host) === "h|host";
  const test = isHost && isDate(preview);
  const auth = verify(token);
  const me = auth && auth.startsWith(test ? "t|" : "u|") ? auth.slice(2) : null;
  return { me, host: isHost, test, previewDay: test ? preview! : null };
}

const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "cache-control": "no-store" } });
const fail = (msg: string, status = 400) => json({ error: msg }, status);
const shuffle = <T>(a: T[]) => {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = randomBytes(4).readUInt32BE() % (i + 1);
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
};
const findByName = (sp: Space, name: string) =>
  Object.keys(sp.players).find(
    (id) => String(sp.players[id]?.name || "").toLowerCase() === name.toLowerCase(),
  );

/* ---------- live updates ---------- */
interface Sub {
  viewer: Viewer;
  last: string;
}
const subs = new Map<WebSocket, Sub>();

async function push(ws: WebSocket, sub: Sub) {
  if (ws.readyState !== ws.OPEN) return;
  const sp = await space(sub.viewer.test);
  const body = JSON.stringify({ t: "state", data: buildState(sp, sub.viewer) });
  if (body === sub.last) return; // nothing this viewer can see changed
  sub.last = body;
  ws.send(body);
}
let pending: ReturnType<typeof setTimeout> | null = null;
function broadcast() {
  if (pending) return;
  pending = setTimeout(async () => {
    pending = null;
    for (const [ws, sub] of subs) await push(ws, sub).catch((e) => console.error("push failed", e));
  }, 50);
}
setOnChange(broadcast);

// "Today" changes at midnight in New York: re-send so puzzles roll over without a reload.
let lastDay = "";
setInterval(() => {
  const d = realToday();
  if (lastDay && d !== lastDay) broadcast();
  lastDay = d;
}, 30_000).unref();

onShutdown(() => {
  // 1012 = restarting: the page reconnects straight away and lands on the new instance.
  for (const ws of getWebSockets()) ws.close(1012, "Server restarting");
});

function openSocket(req: Request): Response {
  const { socket, response } = upgradeWebSocket(req, { idleTimeout: 30 });
  socket.onmessage = async (ev) => {
    try {
      const msg = JSON.parse(String(ev.data));
      if (msg?.t !== "hello") return;
      // The page sends its tokens after connecting (and again after logging in or out).
      const sub = { viewer: viewerFrom(msg.token, msg.host, msg.preview), last: "" };
      subs.set(socket, sub);
      await push(socket, sub);
    } catch (e) {
      console.error("bad socket message", e);
    }
  };
  socket.onclose = () => {
    subs.delete(socket);
  };
  return response;
}

/* ---------- requests ---------- */
export default async (req: Request, context: Context) => {
  try {
    await ensureLoaded(context?.deploy?.context);
    const url = new URL(req.url);
    const route = url.pathname.replace(/^\/api\/?/, "");
    if (route === "ws")
      return req.headers.get("upgrade")?.toLowerCase() === "websocket"
        ? openSocket(req)
        : fail("Connect with a WebSocket", 426);

    const v = viewerFrom(
      (req.headers.get("authorization") || "").replace(/^Bearer /, ""),
      req.headers.get("x-host"),
      req.headers.get("x-preview-date"),
    );
    const sp = await space(v.test);

    if (req.method === "GET" && route.startsWith("media/")) return media(route.slice(6), v);
    if (req.method === "GET" && route === "state") return json(buildState(sp, v));
    if (req.method !== "POST") return fail("Not found", 404);

    // Read the upload first (it can be slow), then run the change on its own, in order.
    // Afterwards everyone connected gets the new state.
    const input = await readInput(req);
    const res = await serial(() => post(route, input, v, sp));
    if (res.ok) changed();
    return res;
  } catch (e) {
    console.error(e);
    return fail("Something went wrong on the server. Try again.", 500);
  }
};

interface Input {
  json: Json;
  form: FormData | null;
}
async function readInput(req: Request): Promise<Input> {
  if ((req.headers.get("content-type") || "").startsWith("multipart/form-data")) {
    try {
      return { json: {}, form: await req.formData() };
    } catch {
      return { json: {}, form: null };
    }
  }
  try {
    return { json: ((await req.json()) as Json) || {}, form: null };
  } catch {
    return { json: {}, form: null };
  }
}

async function media(raw: string, v: Viewer): Promise<Response> {
  const name = raw.replace(/[^a-zA-Z0-9._-]/g, "");
  const tm = name.match(/^tune-(\d{4}-\d{2}-\d{2})$/);
  if (tm && tm[1] > today(v) && !v.host) return new Response("Not found", { status: 404 });
  const r = await getMedia(name);
  if (!r) return new Response("Not found", { status: 404 });
  return new Response(r.data as ArrayBuffer, {
    headers: {
      "content-type": String((r.metadata as Json)?.type || "application/octet-stream"),
      "cache-control": "public, max-age=300",
    },
  });
}

async function post(route: string, input: Input, v: Viewer, sp: Space): Promise<Response> {
  const body = async (): Promise<Json> => input.json;
  const s = settings();
  const t = today(v);

  /* accounts */
  if (route === "signup") {
    const b = await body();
    const name = String(b.name || "")
      .trim()
      .slice(0, 40);
    const pin = String(b.pin || "");
    if (!name) return fail("Enter your name");
    if (!/^\d{4}$/.test(pin)) return fail("Your PIN must be 4 digits");
    if (findByName(sp, name)) return fail("That name is taken. If it's you, log in instead.");
    const games: Json = {};
    for (const k of GAME_KEYS) games[k] = !!b.games?.[k] && !(k === "infil" && sp.infil?.dealt);
    const id = randomUUID().replace(/-/g, "").slice(0, 16);
    const salt = randomBytes(8).toString("hex");
    await putRec(sp, "players", id, { name, games, at: Date.now(), salt, pin: pinHash(pin, salt) });
    return json({ token: userToken(id, v.test), id });
  }
  if (route === "login") {
    const b = await body();
    const id = findByName(sp, String(b.name || "").trim());
    if (!id) return fail("No player with that name. Check the spelling or sign up.");
    const f = sp.fails[id] || { n: 0, until: 0 };
    if (f.until > Date.now())
      return fail("Too many wrong PINs. Try again in a few minutes or ask a host.", 429);
    const p = sp.players[id];
    if (pinHash(String(b.pin || ""), p.salt) !== p.pin) {
      const n = (f.n || 0) + 1;
      await putRec(sp, "fails", id, n >= 5 ? { n: 0, until: Date.now() + 15 * 60 * 1000 } : { n, until: 0 });
      return fail("Wrong PIN", 401);
    }
    if (sp.fails[id]) await delRec(sp, "fails", id);
    return json({ token: userToken(id, v.test), id });
  }
  if (route === "host/login") {
    const b = await body();
    const want = process.env.HOST_PASSWORD;
    if (!want) return fail("The host password hasn't been configured on Netlify yet.", 503);
    const a = createHash("sha256")
      .update(String(b.password || ""))
      .digest();
    const w = createHash("sha256").update(want).digest();
    if (!timingSafeEqual(a, w)) return fail("Wrong host password", 401);
    return json({ hostToken: hostToken() });
  }

  if (route.startsWith("host/")) {
    if (!v.host) return fail("Host login required", 401);
    return hostAction(route, input, body, v, sp, s);
  }

  /* player actions */
  const me = v.me;
  const player = me ? sp.players[me] : null;
  if (!me || !player) return fail("Please log in again", 401);

  if (route === "me") {
    const b = await body();
    const p = { ...player };
    if (typeof b.name === "string") {
      const name = b.name.trim().slice(0, 40);
      if (!name) return fail("Enter your name");
      const other = findByName(sp, name);
      if (other && other !== me) return fail("That name is taken");
      p.name = name;
    }
    if (b.games && typeof b.games === "object") {
      const g: Json = {};
      for (const k of GAME_KEYS) g[k] = k === "infil" && sp.infil?.dealt ? !!p.games?.infil : !!b.games[k];
      p.games = g;
    }
    await putRec(sp, "players", me, p);
    return json({ ok: true });
  }

  if (isPre(s, t)) return fail("The games haven't started yet");
  if (isOver(s, t)) return fail("The games are over");
  const plays: Json = structuredClone(sp.plays[me] || {});
  const save = async (patch: Json, extra: Json = {}) => {
    merge(plays, patch);
    await putRec(sp, "plays", me, plays);
    return json({ ok: true, plays, ...extra });
  };

  if (route === "play") {
    const b = await body();
    const day = db.days[t];
    if (b.debate) {
      if (!day?.debate) return fail("No debate today");
      if (b.debate !== "a" && b.debate !== "b") return fail("Pick a side");
      return save({ debate: { [t]: b.debate } });
    }
    if (b.wordle) {
      if (!day?.word) return fail("No word today");
      const w = String(day.word).toUpperCase();
      const cur = plays.wordle?.[t] || { guesses: [] };
      if (cur.done) return fail("You've already played today's word");
      const g = String(b.wordle.guess || "").toUpperCase();
      if (g.length !== w.length || !/^[A-Z]+$/.test(g)) return fail("Not enough letters");
      const guesses = [...(cur.guesses || []), g];
      const won = g === w;
      merge(plays, { wordle: { [t]: { guesses, won, done: won || guesses.length >= 6 } } });
      await putRec(sp, "plays", me, plays);
      return json({ ok: true, plays, day: viewDay(day, plays, t) });
    }
    if (b.conn) {
      if (!Array.isArray(day?.conn)) return fail("No puzzle today");
      const cur = plays.conn?.[t] || { found: [], mistakes: 0, tried: [] };
      if (cur.done) return fail("You've already finished today's puzzle");
      const sel = upperWords(b.conn.words).sort();
      if (sel.length !== 4) return fail("Pick four words");
      const key = sel.join("|");
      if ((cur.tried || []).includes(key)) return fail("Already guessed");
      const groups: string[][] = day.conn.map((g: Json) => upperWords(g?.words));
      const gi = groups.findIndex((g) => sel.every((w: string) => g.includes(w)));
      const next = {
        found: [...(cur.found || [])],
        mistakes: cur.mistakes || 0,
        tried: [...(cur.tried || [])],
        done: false,
      };
      let result = "miss";
      if (gi >= 0 && !next.found.includes(gi)) {
        next.found.push(gi);
        result = "hit";
      } else {
        next.mistakes++;
        next.tried.push(key);
        if (groups.some((g) => sel.filter((w: string) => g.includes(w)).length === 3)) result = "one";
      }
      next.done = next.found.length === 4 || next.mistakes >= 4;
      merge(plays, { conn: { [t]: next } });
      await putRec(sp, "plays", me, plays);
      return json({
        ok: true,
        plays,
        result,
        group: gi >= 0 ? day.conn[gi].name : null,
        day: viewDay(day, plays, t),
      });
    }
    if (b.memeVote) {
      if (memePhase(s, t) !== "vote") return fail("Voting isn't open");
      const target = memeFromAnon(sp, String(b.memeVote));
      if (!target) return fail("That meme is gone");
      if (target === me) return fail("You can't vote for your own meme");
      return save({ memeVote: target });
    }
    return fail("Unknown play");
  }
  if (route === "tune-guess") {
    const b = await body();
    const tune = db.tunes[t];
    if (!tune) return fail("No clip today");
    const cur = plays.tune?.[t] || { tries: [] };
    const tries: string[] = cur.tries || [];
    if (cur.correct || tries.length >= 3) return fail("You've already finished today's tune");
    const g = String(b.guess || "")
      .trim()
      .slice(0, 80);
    if (!g) return fail("Type a song title");
    const correct = (tune.answers || []).includes(hmac(`song:${nSong(g)}`));
    return save({ tune: { [t]: { tries: [...tries, g], correct } } });
  }
  if (route === "code-guess") {
    const b = await body();
    if (!s.codeHash) return fail("The password hasn't been set yet");
    const c = plays.code || {};
    if (c.solvedAt) return json({ ok: true, correct: true, plays });
    const correct = hmac(`pw:${nCode(b.guess)}`) === s.codeHash;
    return save(
      { code: { tries: (c.tries || 0) + 1, ...(correct ? { solvedAt: Date.now() } : {}) } },
      { correct },
    );
  }
  if (route === "duck-claim") {
    const b = await body();
    const h = hmac(`duck:${nCode(b.code)}`);
    const kind = (s.ducks || {})[h];
    if (!kind) return fail("That isn't a duckling code");
    if (!(await claimOnce(sp, h, { id: me, at: Date.now(), gold: kind === "g" }))) {
      return fail(
        sp.claims[h]?.id === me
          ? "You already claimed this duckling"
          : "Another hunter got that duckling first",
      );
    }
    return json({ ok: true, gold: kind === "g" });
  }
  if (route === "meme") {
    if (memePhase(s, t) !== "submit") return fail("Meme submissions are closed");
    const fd = input.form;
    const file = fd?.get("file");
    if (!fd || !(file instanceof File) || !file.size) return fail("Choose an image");
    if (file.size > 3_000_000) return fail("That image is too large");
    if (!/^image\/(jpeg|png|webp|gif)$/.test(file.type)) return fail("Images only, please");
    const at = Date.now();
    await putMedia(`meme-${me}`, await file.arrayBuffer(), file.type);
    await putRec(sp, "memes", me, {
      src: `/api/media/meme-${me}?v=${at}`,
      caption: String(fd.get("caption") || "").slice(0, 140),
      at,
    });
    return json({ ok: true });
  }
  if (route === "meme-delete") {
    if (memePhase(s, t) !== "submit") return fail("Meme submissions are closed");
    await delRec(sp, "memes", me);
    await delMedia(`meme-${me}`);
    return json({ ok: true });
  }
  return fail("Not found", 404);
}

async function hostAction(
  route: string,
  input: Input,
  body: () => Promise<Json>,
  v: Viewer,
  sp: Space,
  s: Json,
): Promise<Response> {
  if (route === "host/day") {
    const b = await body();
    if (!isDate(b.date)) return fail("Pick a date");
    const doc = b.doc || {};
    if (
      doc.conn &&
      !(
        Array.isArray(doc.conn) &&
        doc.conn.length === 4 &&
        doc.conn.every((g: Json) => g?.name && Array.isArray(g.words) && g.words.length === 4)
      )
    )
      return fail("Each group needs a name and exactly 4 words");
    await setDay(b.date, doc.debate || doc.word || doc.conn ? doc : null);
    return json({ ok: true });
  }
  if (route === "host/tune") {
    const fd = input.form;
    if (!fd) return fail("Choose an audio file");
    const date = String(fd.get("date") || "");
    if (!isDate(date)) return fail("Pick a date");
    const old = db.tunes[date] || {};
    const file = fd.get("file");
    const ans = String(fd.get("answers") || "")
      .split("\n")
      .map((x) => x.trim())
      .filter(Boolean);
    let src = old.src;
    if (file instanceof File && file.size) {
      if (file.size > 4_000_000) return fail("That file is too large. Trim the clip to under 4 MB.");
      await putMedia(`tune-${date}`, await file.arrayBuffer(), file.type || "audio/mpeg");
      src = `/api/media/tune-${date}?v=${Date.now()}`;
    }
    if (!src) return fail("Choose an audio file");
    const answerText: string[] = ans.length ? ans : old.answerText || [];
    if (!answerText.length) return fail("Add at least one accepted answer");
    await setTune(date, {
      src,
      start: Number(fd.get("start")) || 0,
      hint: String(fd.get("hint") || "").slice(0, 120),
      answerText,
      answers: answerText.map((a) => hmac(`song:${nSong(a)}`)),
    });
    return json({ ok: true });
  }
  if (route === "host/tune-delete") {
    const b = await body();
    if (!isDate(b.date)) return fail("Pick a date");
    await setTune(b.date, null);
    await delMedia(`tune-${b.date}`);
    return json({ ok: true });
  }
  if (route === "host/settings") {
    const b = await body();
    const n: Json = { ...s };
    for (const k of ["voteOpen", "voteClose", "start", "end"]) if (isDate(b[k])) n[k] = b[k];
    if (Array.isArray(b.clues))
      n.clues = b.clues
        .slice(0, 50)
        .map((c: Json) => ({
          text: String(c?.text || "").slice(0, 500),
          ...(isDate(c?.on) ? { on: c.on } : {}),
        }))
        .filter((c: Json) => c.text);
    if (b.password && nCode(b.password)) n.codeHash = hmac(`pw:${nCode(b.password)}`);
    if (b.ducks) {
      const clean = (list: unknown) =>
        (Array.isArray(list) ? list : String(list || "").split("\n"))
          .map((x) => String(x).trim().slice(0, 40))
          .filter((x: string) => nCode(x));
      const regular: string[] = clean(b.ducks.regular);
      const golden: string[] = clean(b.ducks.golden).slice(0, 20);
      const map: Json = {};
      regular.forEach((x) => (map[hmac(`duck:${nCode(x)}`)] = "d"));
      golden.forEach((x) => (map[hmac(`duck:${nCode(x)}`)] = "g"));
      n.ducks = map;
      n.duckCodes = { regular, golden };
    }
    if (typeof b.closed === "boolean") n.closed = b.closed;
    await setSettings(n);
    return json({ ok: true });
  }
  if (route === "host/remove-player") {
    const b = await body();
    const id = String(b.id || "");
    if (!id || !sp.players[id]) return fail("That player doesn't exist");
    const sec = sp.secret ? structuredClone(sp.secret) : null;
    const pub = sp.infil || {};
    if (sec && Array.isArray(sec.chain) && sec.chain.includes(id) && !pub.winner) {
      sec.m ||= {};
      const ch: string[] = sec.chain;
      const hunter = ch[(ch.indexOf(id) - 1 + ch.length) % ch.length];
      const nc = ch.filter((x) => x !== id);
      delete sec.m[id];
      if (sec.codes) delete sec.codes[id];
      sec.chain = nc;
      if (nc.length > 1)
        await putRec(sp, "missions", hunter, {
          target: nc[(nc.indexOf(hunter) + 1) % nc.length],
          mission: sec.m[hunter],
          codename: sec.codes?.[hunter],
        });
      else if (nc.length === 1)
        await putRec(sp, "missions", nc[0], { won: true, codename: sec.codes?.[nc[0]] });
      await setSecret(sp, sec);
      const tags = { ...(pub.tags || {}) };
      delete tags[id];
      await setInfil(sp, { ...pub, alive: [...nc].sort(), tags, winner: nc.length === 1 ? nc[0] : null });
    } else if (pub.tags?.[id] || (pub.alive || []).includes(id)) {
      const tags = { ...(pub.tags || {}) };
      delete tags[id];
      await setInfil(sp, { ...pub, tags, alive: (pub.alive || []).filter((x: string) => x !== id) });
    }
    for (const [h, c] of Object.entries(sp.claims)) if (c?.id === id) await delRec(sp, "claims", h);
    for (const c of ["players", "plays", "memes", "missions", "fails"] as const)
      if (sp[c][id]) await delRec(sp, c, id);
    await delMedia(`meme-${id}`);
    return json({ ok: true });
  }
  if (route === "host/meme-delete") {
    const b = await body();
    const id = String(b.id || "");
    if (sp.memes[id]) await delRec(sp, "memes", id);
    await delMedia(`meme-${id}`);
    return json({ ok: true });
  }
  if (route === "host/deal") {
    if (isPre(s, today(v))) return fail("Missions can be dealt once the games start");
    const ids = shuffle(Object.keys(sp.players).filter((id) => sp.players[id].games?.infil));
    if (ids.length < 3) return fail("Need at least 3 agents");
    const ms = shuffle(MISSIONS);
    const names = shuffle(AGENT_IDS);
    const m: Json = {},
      codes: Json = {};
    ids.forEach((id, i) => {
      m[id] = ms[i % ms.length];
      codes[id] = names[i % names.length] + (i >= names.length ? ` ${Math.floor(i / names.length) + 1}` : "");
    });
    for (let i = 0; i < ids.length; i++)
      await putRec(sp, "missions", ids[i], {
        target: ids[(i + 1) % ids.length],
        mission: m[ids[i]],
        codename: codes[ids[i]],
      });
    await setSecret(sp, { chain: ids, m, codes });
    await setInfil(sp, { dealt: today(v), alive: [...ids].sort(), tags: {}, winner: null });
    return json({ ok: true, agents: ids.length });
  }
  if (route === "host/tag" || route === "host/callout") {
    const b = await body();
    const pub = sp.infil || {};
    if (!sp.secret || pub.winner) return fail("No game in progress");
    const sec = structuredClone(sp.secret);
    sec.m ||= {};
    const ch: string[] = sec.chain || [];
    const i = ch.indexOf(b.agent);
    if (i < 0 || ch.length < 2) return fail("That agent isn't in the game");
    let credit: string, out: string;
    if (route === "host/tag") {
      credit = b.agent;
      out = ch[(i + 1) % ch.length];
      sec.m[credit] = sec.m[out];
    } else {
      out = b.agent;
      credit = ch[(i + 1) % ch.length];
    }
    const hunter = ch[(ch.indexOf(out) - 1 + ch.length) % ch.length];
    delete sec.m[out];
    const nc = ch.filter((x) => x !== out);
    sec.chain = nc;
    const codes: Json = sec.codes || {};
    await putRec(sp, "missions", out, { out: true, codename: codes[out] });
    if (nc.length > 1)
      await putRec(sp, "missions", hunter, {
        target: nc[(nc.indexOf(hunter) + 1) % nc.length],
        mission: sec.m[hunter],
        codename: codes[hunter],
      });
    else await putRec(sp, "missions", nc[0], { won: true, codename: codes[nc[0]] });
    await setSecret(sp, sec);
    const tags = { ...(pub.tags || {}) };
    tags[credit] = (tags[credit] || 0) + 1;
    await setInfil(sp, { ...pub, alive: [...nc].sort(), tags, winner: nc.length === 1 ? nc[0] : null });
    return json({ ok: true, credit, out });
  }
  if (route === "host/reset") {
    for (const id of Object.keys(sp.missions)) await delRec(sp, "missions", id);
    await setSecret(sp, null);
    await setInfil(sp, null);
    return json({ ok: true });
  }
  if (route === "host/test-reset") {
    if (!v.test) return fail("Start test mode first");
    const removed = await wipeTest();
    return json({ ok: true, removed });
  }
  return fail("Not found", 404);
}
