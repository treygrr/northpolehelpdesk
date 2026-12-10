import { getStore } from "@netlify/blobs";
import type { Config, Context } from "@netlify/functions";
import { createHmac, randomBytes, randomUUID, scryptSync, timingSafeEqual, createHash } from "node:crypto";
import { SEED_DAYS, SEED_SETTINGS } from "./seed.mts";

/* North Pole Help Desk game API.
   Storage keys (one Blobs store; production and previews use separate stores):
   p/<id> player   y/<id> plays   m/<id> meme   d/<date> day   t/<date> tune
   c/settings  c/infil   s/infil (secret chain)  s/session (signing secret)
   x/<id> mission   k/<hash> duckling claim   f/<id> failed logins   media/<name> files */

const TZ = "America/New_York";
const MISSIONS = ["Get your target to hum or sing any Christmas song", "Get your target to say the word \"reindeer\"", "Get your target to name their favorite Christmas movie", "Get your target to wear a Santa hat or holiday headband for a moment", "Get your target to tell you what they want for Christmas", "Get your target to say \"Ho ho ho\"", "Get your target to name three of Santa's reindeer", "Get your target to take a candy cane from you", "Get your target to show you a holiday photo on their phone", "Get your target to describe their favorite holiday food", "Get your target to say \"Feliz Navidad\"", "Get your target to tell you about the worst gift they ever got", "Get your target to compliment someone's holiday sweater", "Get your target to say the word \"mistletoe\"", "Get your target to share a holiday family tradition", "Get your target to name an elf from any movie or story", "Get your target to high-five you while you say \"Merry Christmas\"", "Get your target to sign a holiday card", "Get your target to say \"Have you tried turning Christmas off and on again?\"", "Get your target to taste a holiday cookie you offer", "Get your target to admit whether they believe Die Hard is a Christmas movie", "Get your target to say \"snowflake\"", "Get your target to tell you their ideal snow day plan", "Get your target to hum Jingle Bells"];

// Agent IDs: the codenames printed on the 12 physical tokens. Assigned at random when missions are dealt.
const AGENT_IDS = ["Peppermint Padlock", "Reboot Rudolph", "Snow Server", "Byte-Sized Cookie", "Jingle Bytes", "Ctrl Alt Elf", "Wi-Fi Wreath", "Cyber Snowflake", "Mouse-tletoe", "Cloud Claus", "Java Cocoa", "Firewall Fireplace"];

type Json = Record<string, any>;
let store: ReturnType<typeof getStore>;
let secret = "";
let storeName = "";
let ready = false;
// Set by any write in this request; the handler bumps the shared version once at the end.
let dirty = false;

// Test mode: a host can preview the site as any day. Player data then lives under "test/" so the real games are untouched.
let TEST = false;
let previewDay: string | null = null;
const PLAYER_KEYS = ["p/", "y/", "m/", "k/", "x/", "f/", "s/infil", "c/infil", "snap"];
const K = (key: string) => (TEST && PLAYER_KEYS.some((p) => key.startsWith(p)) ? "test/" + key : key);
const today = () => previewDay || (Netlify.env.get("NPD_FAKE_TODAY") as string) || new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const json = (data: any, status = 200) => Response.json(data, { status, headers: { "cache-control": "no-store" } });
const fail = (msg: string, status = 400) => json({ error: msg }, status);
const nCode = (s: any) => String(s ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const nSong = (s: any) => String(s ?? "").toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9 ]/g, " ").trim().replace(/^the /, "").replace(/\s+/g, "");
const hmac = (v: string) => createHmac("sha256", secret).update(v).digest("base64url");
const isDate = (s: any) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
const shuffle = <T,>(a: T[]) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = randomBytes(4).readUInt32BE() % (i + 1); [b[i], b[j]] = [b[j], b[i]]; } return b; };

async function getJ(k: string): Promise<any> { return store.get(K(k), { type: "json" }); }
// Failed-login counters don't appear in the game state, so they don't invalidate the snapshot.
async function putJ(k: string, data: any) { await store.setJSON(K(k), data); if (!k.startsWith("f/")) dirty = true; }
async function del(k: string) { await store.delete(K(k)); if (!k.startsWith("f/")) dirty = true; }

/* Snapshot: every record the game state needs, kept together in one blob ("snap", or "test/snap").
   "c/ver" gets a new random value after every request that writes. A snapshot is valid while its ver
   matches, so a /state call normally costs one or two small reads. A rebuild lists the prefixes and
   downloads only records whose etag changed since the last snapshot, a few at a time.
   The ver is read before the data, so a write that lands mid-rebuild changes ver and the next
   reader rebuilds again: a snapshot can be briefly stale but never stays stale. */
const SNAP_PREFIXES = ["p/", "y/", "m/", "d/", "t/", "k/", "x/"];
type Rec = { e: string; d: any };
type Snap = { ver: string; raw: Record<string, Record<string, Rec>>; settings: Json | null; infil: Json | null; secret: Json | null };
let memSnap: Record<string, Snap> = {};

const getVer = async () => ((await store.get("c/ver", { type: "text" })) as string | null) || "0";
const recs = (s: Snap, p: string): Record<string, any> => Object.fromEntries(Object.entries(s.raw[p] || {}).map(([id, r]) => [id, r.d]));

async function pool<T>(items: T[], n: number, fn: (x: T) => Promise<void>) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) await fn(items[i++]); }));
}

async function snapshot(ver?: string): Promise<Snap> {
  const v = ver ?? (await getVer());
  const key = K("snap");
  const mem = memSnap[key];
  if (mem?.ver === v) return mem;
  const stored = (await store.get(key, { type: "json" })) as Snap | null;
  if (stored?.ver === v) return (memSnap[key] = stored);
  const base = stored || mem;
  const raw: Snap["raw"] = {};
  const todo: { p: string; id: string; key: string }[] = [];
  await Promise.all(SNAP_PREFIXES.map(async (p) => {
    const prefix = K(p);
    const { blobs } = await store.list({ prefix });
    const prev = base?.raw?.[p] || {};
    raw[p] = {};
    for (const b of blobs) {
      const id = b.key.slice(prefix.length);
      if (prev[id] && prev[id].e === b.etag) raw[p][id] = prev[id];
      else todo.push({ p, id, key: b.key });
    }
  }));
  await pool(todo, 8, async ({ p, id, key: k }) => {
    const r = await store.getWithMetadata(k, { type: "json" });
    if (r?.data) raw[p][id] = { e: r.etag ?? "", d: r.data };
  });
  const [settings, infil, sec] = await Promise.all([getJ("c/settings"), getJ("c/infil"), getJ("s/infil")]);
  const snap: Snap = { ver: v, raw, settings, infil, secret: sec };
  await store.setJSON(key, snap);
  return (memSnap[key] = snap);
}

async function init(context: Context) {
  const dc = (context as any)?.deploy?.context;
  const name = !dc || dc === "production" ? "npd" : "npd-preview";
  // Always open the store per request: Netlify hands each request a short-lived Blobs token,
  // so a store kept from an earlier request fails with "Token expired".
  if (storeName !== name) { memSnap = {}; secret = ""; ready = false; storeName = name; }
  store = getStore({ name, consistency: "strong" });
  if (!secret) {
    await store.set("s/session", randomBytes(32).toString("hex"), { onlyIfNew: true });
    secret = (await store.get("s/session", { type: "text" })) as string;
  }
  // One-time setup per warm instance, not per request.
  if (!ready) {
    const s0 = await getJ("c/settings");
    if (s0 && !s0.datesV2 && s0.end === "2026-12-18") {
      await putJ("c/settings", { ...s0, end: "2026-12-17", voteOpen: s0.voteOpen === "2026-12-16" ? "2026-12-15" : s0.voteOpen, voteClose: s0.voteClose === "2026-12-17" ? "2026-12-16" : s0.voteClose, datesV2: true });
    }
    if (!s0) {
      await store.setJSON("c/settings", SEED_SETTINGS, { onlyIfNew: true });
      for (const [d, v] of Object.entries(SEED_DAYS)) await store.setJSON("d/" + d, v, { onlyIfNew: true });
      dirty = true;
    }
    ready = true;
  }
}

/* tokens */
const sign = (body: string) => Buffer.from(body).toString("base64url") + "." + hmac(body);
function verify(tok: string | null): string | null {
  if (!tok) return null;
  const [b, s] = tok.split(".");
  if (!b || !s) return null;
  const body = Buffer.from(b, "base64url").toString();
  const want = hmac(body);
  if (want.length !== s.length || !timingSafeEqual(Buffer.from(want), Buffer.from(s))) return null;
  const [kind, id, exp] = body.split("|");
  if (Number(exp) < Date.now()) return null;
  return kind + "|" + id;
}
const userToken = (id: string) => sign(`${TEST ? "t" : "u"}|${id}|${Date.now() + 1000 * 60 * 60 * 24 * 60}`);
const hostToken = () => sign(`h|host|${Date.now() + 1000 * 60 * 60 * 24 * 7}`);
const pinHash = (pin: string, salt: string) => scryptSync(pin, salt, 32).toString("hex");

/* game rules */
async function settings(): Promise<Json> { return { ...SEED_SETTINGS, ...((await getJ("c/settings")) || {}) }; }
const isPre = (s: Json) => today() < (s.start || "2026-12-14");
const isOver = (s: Json) => !!s.closed || today() > (s.end || "2026-12-17");
const memePhase = (s: Json) => { const t = today(); return t < (s.voteOpen || "2026-12-15") ? "submit" : t <= (s.voteClose || "2026-12-16") ? "vote" : "done"; };
function merge(a: Json, b: Json) { for (const k in b) { if (b[k] && typeof b[k] === "object" && !Array.isArray(b[k])) { a[k] = a[k] && typeof a[k] === "object" ? a[k] : {}; merge(a[k], b[k]); } else a[k] = b[k]; } return a; }
function evalWord(g: string, w: string) { return g === w; }
// Wordle tile colours: g = right spot, y = in the word, x = not in it. Same rules the page used to apply itself.
function markWord(g: string, w: string) {
  const r: string[] = Array(w.length).fill("x"), c: Record<string, number> = {};
  for (let i = 0; i < w.length; i++) { if (g[i] === w[i]) r[i] = "g"; else c[w[i]] = (c[w[i]] || 0) + 1; }
  for (let i = 0; i < w.length; i++) if (r[i] !== "g" && c[g[i]]) { r[i] = "y"; c[g[i]]--; }
  return r;
}
/* What a player may see of today's puzzles: the Wordle word only once they've finished, plus the colours of
   their own guesses; Connections groups only once they've found them (or finished), plus the leftover words. */
function viewDay(v: Json, p: Json, t: string): Json {
  const o: Json = { ...v };
  if (v.word) {
    const w = String(v.word).toUpperCase();
    const cur = p.wordle?.[t];
    delete o.word;
    o.len = w.length;
    o.marks = (cur?.guesses || []).map((g: any) => markWord(String(g).toUpperCase(), w));
    if (cur?.done) o.word = w;
  }
  if (Array.isArray(v.conn)) {
    const cur = p.conn?.[t];
    const open = (i: number) => !!cur?.done || (cur?.found || []).includes(i);
    o.conn = v.conn.map((g: Json, i: number) => (open(i) ? g : { name: null, words: null }));
    o.connLeft = v.conn.flatMap((g: Json, i: number) => (open(i) ? [] : (Array.isArray(g?.words) ? g.words : []).map((x: any) => String(x).toUpperCase()))).sort();
  }
  return o;
}
// Other players' plays for today: keep the counts the scoreboard needs, drop the guesses themselves.
function hidePlays(p: Json, t: string): Json {
  const o: Json = { ...p };
  const w = p.wordle?.[t], tu = p.tune?.[t], c = p.conn?.[t];
  if (w) o.wordle = { ...p.wordle, [t]: { ...w, guesses: (w.guesses || []).map(() => "") } };
  if (tu) o.tune = { ...p.tune, [t]: { ...tu, tries: (tu.tries || []).map(() => "") } };
  if (c) { const { tried, ...rest } = c; o.conn = { ...p.conn, [t]: rest }; }
  return o;
}

export default async (req: Request, context: Context) => {
  dirty = false;
  try {
    return await handle(req, context);
  } finally {
    // Tell every reader the data changed. Runs even if the request failed partway through a write.
    if (dirty) { try { await store.set("c/ver", randomUUID()); } catch (e) { console.error(e); } }
  }
};

async function handle(req: Request, context: Context): Promise<Response> {
  try {
    TEST = false;
    previewDay = null;
    await init(context);
    const url = new URL(req.url);
    const route = url.pathname.replace(/^\/api\/?/, "");
    const authRaw = (req.headers.get("authorization") || "").replace(/^Bearer /, "");
    const host = verify(req.headers.get("x-host")) === "h|host";
    const pv = req.headers.get("x-preview-date");
    if (host && isDate(pv)) { TEST = true; previewDay = pv; }
    const auth = verify(authRaw);
    const me = auth && auth.startsWith(TEST ? "t|" : "u|") ? auth.slice(2) : null;
    const body = async () => { try { return (await req.json()) as Json; } catch { return {}; } };

    /* media files */
    if (req.method === "GET" && route.startsWith("media/")) {
      const name = route.slice(6).replace(/[^a-zA-Z0-9._-]/g, "");
      const tm = name.match(/^tune-(\d{4}-\d{2}-\d{2})$/);
      if (tm && tm[1] > today() && !host) return new Response("Not found", { status: 404 });
      const r = await store.getWithMetadata("media/" + name, { type: "arrayBuffer" });
      if (!r) return new Response("Not found", { status: 404 });
      return new Response(r.data as ArrayBuffer, { headers: { "content-type": String((r.metadata as any)?.type || "application/octet-stream"), "cache-control": "public, max-age=300" } });
    }

    if (req.method === "GET" && route === "state") {
      const t = today();
      // The client sends back the tag it last got. Same data, same viewer, same day: answer with an empty 204.
      const ver = await getVer();
      const tag = createHash("sha256").update([ver, me || "", host ? "h" : "", TEST ? previewDay : "", t].join("|")).digest("base64url").slice(0, 22);
      if (req.headers.get("x-state-ver") === tag) return new Response(null, { status: 204, headers: { "cache-control": "no-store", "x-state-ver": tag } });
      const snap = await snapshot(ver);
      const [players, plays, memes, days, tunes, claims] = ["p/", "y/", "m/", "d/", "t/", "k/"].map((p) => recs(snap, p));
      const s: Json = { ...SEED_SETTINGS, ...(snap.settings || {}) };
      const infil = snap.infil;
      const pub: Json = {};
      for (const [id, p] of Object.entries(players)) pub[id] = { name: String(p?.name || ""), games: p?.games || {}, at: p?.at };
      const pubTunes: Json = {};
      for (const [d, v] of Object.entries(tunes)) if (host || d <= t) pubTunes[d] = { src: v.src, start: v.start, hint: v.hint, answers: host ? (v.answerText || []) : undefined };
      const pubDays: Json = {};
      const myPlays: Json = (me && plays[me]) || {};
      // Hosts see everything (the host panel edits these). Players get today's puzzles without the answers.
      for (const [d, v] of Object.entries(days)) if (host || d < t) pubDays[d] = v; else if (d === t) pubDays[d] = viewDay(v, myPlays, t);
      const pubPlays: Json = {};
      for (const [id, p] of Object.entries(plays)) pubPlays[id] = host || id === me ? p : hidePlays(p, t);
      const clues = (s.clues || []).filter((c: Json) => host || !c.on || c.on <= t);
      const cfg = { voteOpen: s.voteOpen, voteClose: s.voteClose, start: s.start, end: s.end, closed: !!s.closed, clues, codeSet: !!s.codeHash, duckTotal: Object.keys(s.ducks || {}).length, goldTotal: Object.values(s.ducks || {}).filter((v) => v === "g").length, duckCodes: host ? s.duckCodes || null : undefined };
      const out: Json = { ver: tag, test: TEST, today: t, me: me && players[me] ? me : null, host, players: pub, plays: pubPlays, memes, days: pubDays, tunes: pubTunes, cfg, infil: infil || {}, claims };
      if (out.me) out.mission = snap.raw["x/"]?.[me!]?.d ?? null;
      if (host) out.secret = snap.secret;
      return json(out);
    }

    if (req.method !== "POST") return fail("Not found", 404);

    /* accounts */
    if (route === "signup") {
      const b = await body();
      const name = String(b.name || "").trim().slice(0, 40);
      const pin = String(b.pin || "");
      if (!name) return fail("Enter your name");
      if (!/^\d{4}$/.test(pin)) return fail("Your PIN must be 4 digits");
      const players = recs(await snapshot(), "p/");
      if (Object.values(players).some((p: any) => String(p?.name || "").toLowerCase() === name.toLowerCase())) return fail("That name is taken. If it's you, log in instead.");
      const infil = (await getJ("c/infil")) || {};
      const games: Json = {};
      for (const k of ["debate", "memes", "tune", "wordle", "conn", "infil", "code", "ducks"]) games[k] = !!(b.games && b.games[k]) && !(k === "infil" && infil.dealt);
      const id = randomUUID().replace(/-/g, "").slice(0, 16);
      const salt = randomBytes(8).toString("hex");
      await putJ("p/" + id, { name, games, at: Date.now(), salt, pin: pinHash(pin, salt) });
      return json({ token: userToken(id), id });
    }
    if (route === "login") {
      const b = await body();
      const name = String(b.name || "").trim().toLowerCase();
      const players = recs(await snapshot(), "p/");
      const id = Object.keys(players).find((k) => String(players[k]?.name || "").toLowerCase() === name);
      if (!id) return fail("No player with that name. Check the spelling or sign up.");
      const f = (await getJ("f/" + id)) || { n: 0, until: 0 };
      if (f.until > Date.now()) return fail("Too many wrong PINs. Try again in a few minutes or ask a host.", 429);
      const p = players[id];
      if (pinHash(String(b.pin || ""), p.salt) !== p.pin) {
        const n = f.n + 1;
        await putJ("f/" + id, n >= 5 ? { n: 0, until: Date.now() + 15 * 60 * 1000 } : { n, until: 0 });
        return fail("Wrong PIN", 401);
      }
      if (f.n) await del("f/" + id);
      return json({ token: userToken(id), id });
    }
    if (route === "host/login") {
      const b = await body();
      const want = Netlify.env.get("HOST_PASSWORD");
      if (!want) return fail("The host password hasn't been configured on Netlify yet.", 503);
      const a = createHash("sha256").update(String(b.password || "")).digest();
      const w = createHash("sha256").update(want).digest();
      if (!timingSafeEqual(a, w)) return fail("Wrong host password", 401);
      return json({ hostToken: hostToken() });
    }

    /* host actions */
    if (route.startsWith("host/")) {
      if (!host) return fail("Host login required", 401);
      const s = await settings();
      if (route === "host/day") {
        const b = await body();
        if (!isDate(b.date)) return fail("Pick a date");
        const doc = b.doc || {};
        if (!doc.debate && !doc.word && !doc.conn) await del("d/" + b.date); else await putJ("d/" + b.date, doc);
        return json({ ok: true });
      }
      if (route === "host/tune") {
        const fd = await req.formData();
        const date = String(fd.get("date") || "");
        if (!isDate(date)) return fail("Pick a date");
        const old = (await getJ("t/" + date)) || {};
        const file = fd.get("file") as File | null;
        const ans = String(fd.get("answers") || "").split("\n").map((x) => x.trim()).filter(Boolean);
        let src = old.src;
        if (file && typeof file === "object" && file.size) {
          if (file.size > 4_000_000) return fail("That file is too large. Trim the clip to under 4 MB.");
          const at = Date.now();
          await store.set("media/tune-" + date, await file.arrayBuffer(), { metadata: { type: file.type || "audio/mpeg" } });
          src = `/api/media/tune-${date}?v=${at}`;
        }
        if (!src) return fail("Choose an audio file");
        const answerText: string[] = ans.length ? ans : old.answerText || [];
        if (!answerText.length) return fail("Add at least one accepted answer");
        await putJ("t/" + date, { src, start: Number(fd.get("start")) || 0, hint: String(fd.get("hint") || "").slice(0, 120), answerText, answers: answerText.map((a) => hmac("song:" + nSong(a))) });
        return json({ ok: true });
      }
      if (route === "host/tune-delete") { const b = await body(); await del("t/" + b.date); await del("media/tune-" + b.date); return json({ ok: true }); }
      if (route === "host/settings") {
        const b = await body();
        const n: Json = { ...s };
        if (isDate(b.voteOpen)) n.voteOpen = b.voteOpen;
        if (isDate(b.voteClose)) n.voteClose = b.voteClose;
        if (isDate(b.start)) n.start = b.start;
        if (isDate(b.end)) n.end = b.end;
        if (Array.isArray(b.clues)) n.clues = b.clues.slice(0, 50).map((c: Json) => ({ text: String(c.text || "").slice(0, 500), ...(isDate(c.on) ? { on: c.on } : {}) })).filter((c: Json) => c.text);
        if (b.password && nCode(b.password)) n.codeHash = hmac("pw:" + nCode(b.password));
        if (b.ducks) {
          const raw: string[] = (b.ducks.regular || []).map((x: any) => String(x).trim().slice(0, 40)).filter((x: string) => nCode(x));
          const reg = raw.map(nCode);
          const rawG: string[] = (Array.isArray(b.ducks.golden) ? b.ducks.golden : String(b.ducks.golden || "").split("\n")).map((x: any) => String(x).trim().slice(0, 40)).filter((x: string) => nCode(x)).slice(0, 20);
          const map: Json = {};
          reg.forEach((c) => (map[hmac("duck:" + c)] = "d"));
          rawG.forEach((x) => (map[hmac("duck:" + nCode(x))] = "g"));
          n.ducks = map;
          n.duckCodes = { regular: raw, golden: rawG };
        }
        if (typeof b.closed === "boolean") n.closed = b.closed;
        await putJ("c/settings", n);
        return json({ ok: true });
      }
      if (route === "host/remove-player") {
        const b = await body();
        const id = String(b.id || "");
        if (!id || !(await getJ("p/" + id))) return fail("That player doesn't exist");
        const sec = await getJ("s/infil"); if (sec) sec.m ||= {};
        const pub = (await getJ("c/infil")) || {};
        if (sec && Array.isArray(sec.chain) && sec.chain.includes(id) && !pub.winner) {
          const ch: string[] = sec.chain;
          const i = ch.indexOf(id);
          const hunter = ch[(i - 1 + ch.length) % ch.length];
          const nc = ch.filter((x) => x !== id);
          delete sec.m[id];
          if (sec.codes) delete sec.codes[id];
          sec.chain = nc;
          if (nc.length > 1) await putJ("x/" + hunter, { target: nc[(nc.indexOf(hunter) + 1) % nc.length], mission: sec.m[hunter], codename: (sec.codes || {})[hunter] });
          else if (nc.length === 1) await putJ("x/" + nc[0], { won: true, codename: (sec.codes || {})[nc[0]] });
          await putJ("s/infil", sec);
          const tags = { ...(pub.tags || {}) };
          delete tags[id];
          await putJ("c/infil", { ...pub, alive: [...nc].sort(), tags, winner: nc.length === 1 ? nc[0] : null });
        } else if (pub.tags && pub.tags[id]) {
          const tags = { ...pub.tags };
          delete tags[id];
          await putJ("c/infil", { ...pub, tags, alive: (pub.alive || []).filter((x: string) => x !== id) });
        }
        const claims = recs(await snapshot(), "k/");
        for (const [h, c] of Object.entries(claims)) if ((c as any)?.id === id) await del("k/" + h);
        for (const k of ["p/", "y/", "m/", "x/", "f/"]) await del(k + id);
        await del("media/meme-" + id);
        return json({ ok: true });
      }
      if (route === "host/meme-delete") { const b = await body(); await del("m/" + b.id); await del("media/meme-" + b.id); return json({ ok: true }); }
      if (route === "host/deal") {
        if (isPre(s)) return fail("Missions can be dealt once the games start");
        const players = recs(await snapshot(), "p/");
        const ids = shuffle(Object.keys(players).filter((id) => players[id].games?.infil));
        if (ids.length < 3) return fail("Need at least 3 agents");
        const ms = shuffle(MISSIONS);
        const m: Json = {};
        ids.forEach((id, i) => (m[id] = ms[i % ms.length]));
        const names = shuffle(AGENT_IDS);
        const codes: Json = {};
        ids.forEach((id, i) => (codes[id] = names[i % names.length] + (i >= names.length ? " " + (Math.floor(i / names.length) + 1) : "")));
        for (let i = 0; i < ids.length; i++) await putJ("x/" + ids[i], { target: ids[(i + 1) % ids.length], mission: m[ids[i]], codename: codes[ids[i]] });
        await putJ("s/infil", { chain: ids, m, codes });
        await putJ("c/infil", { dealt: today(), alive: [...ids].sort(), tags: {}, winner: null });
        return json({ ok: true, agents: ids.length });
      }
      if (route === "host/tag" || route === "host/callout") {
        const b = await body();
        const sec = await getJ("s/infil"); if (sec) sec.m ||= {};
        const pub = (await getJ("c/infil")) || {};
        if (!sec || pub.winner) return fail("No game in progress");
        const ch: string[] = sec.chain;
        const i = ch.indexOf(b.agent);
        if (i < 0 || ch.length < 2) return fail("That agent isn't in the game");
        let credit: string, out: string;
        if (route === "host/tag") {
          credit = b.agent; out = ch[(i + 1) % ch.length];
          sec.m[credit] = sec.m[out];
        } else {
          out = b.agent; credit = ch[(i + 1) % ch.length];
        }
        const hunter = ch[(ch.indexOf(out) - 1 + ch.length) % ch.length];
        delete sec.m[out];
        const nc = ch.filter((x) => x !== out);
        sec.chain = nc;
        const codes: Json = sec.codes || {};
        await putJ("x/" + out, { out: true, codename: codes[out] });
        if (nc.length > 1) await putJ("x/" + hunter, { target: nc[(nc.indexOf(hunter) + 1) % nc.length], mission: sec.m[hunter], codename: codes[hunter] });
        else await putJ("x/" + nc[0], { won: true, codename: codes[nc[0]] });
        await putJ("s/infil", sec);
        const tags = { ...(pub.tags || {}) };
        tags[credit] = (tags[credit] || 0) + 1;
        await putJ("c/infil", { ...pub, alive: [...nc].sort(), tags, winner: nc.length === 1 ? nc[0] : null });
        return json({ ok: true, credit, out });
      }
      if (route === "host/reset") {
        for (const id of Object.keys(recs(await snapshot(), "x/"))) await del("x/" + id);
        await del("s/infil"); await del("c/infil");
        return json({ ok: true });
      }
      if (route === "host/test-reset") {
        if (!TEST) return fail("Start test mode first");
        const { blobs } = await store.list({ prefix: "test/" });
        for (const b of blobs) await store.delete(b.key);
        dirty = true;
        return json({ ok: true, removed: blobs.length });
      }
      return fail("Not found", 404);
    }

    /* player actions */
    if (!me) return fail("Please log in again", 401);
    const player = await getJ("p/" + me);
    if (!player) return fail("Please log in again", 401);
    const s = await settings();
    const t = today();

    if (route === "me") {
      const b = await body();
      const p = { ...player };
      if (typeof b.name === "string") {
        const name = b.name.trim().slice(0, 40);
        if (!name) return fail("Enter your name");
        const players = recs(await snapshot(), "p/");
        if (Object.entries(players).some(([id, x]: any) => id !== me && String(x?.name || "").toLowerCase() === name.toLowerCase())) return fail("That name is taken");
        p.name = name;
      }
      if (b.games && typeof b.games === "object") {
        const infil = (await getJ("c/infil")) || {};
        const g: Json = {};
        for (const k of ["debate", "memes", "tune", "wordle", "conn", "infil", "code", "ducks"]) g[k] = k === "infil" && infil.dealt ? !!p.games?.infil : !!b.games[k];
        p.games = g;
      }
      await putJ("p/" + me, p);
      return json({ ok: true });
    }

    if (isPre(s)) return fail("The games haven't started yet");
    if (isOver(s)) return fail("The games are over");
    const plays: Json = (await getJ("y/" + me)) || {};
    const savePlays = async (patch: Json) => { merge(plays, patch); await putJ("y/" + me, plays); return json({ ok: true, plays }); };

    if (route === "play") {
      const b = await body();
      const day = await getJ("d/" + t);
      if (b.debate) {
        if (!day?.debate) return fail("No debate today");
        if (b.debate !== "a" && b.debate !== "b") return fail("Pick a side");
        return savePlays({ debate: { [t]: b.debate } });
      }
      if (b.wordle) {
        if (!day?.word) return fail("No word today");
        const w = String(day.word).toUpperCase();
        const cur = plays.wordle?.[t] || { guesses: [] };
        if (cur.done) return fail("You've already played today's word");
        const g = String(b.wordle.guess || "").toUpperCase();
        if (g.length !== w.length || !/^[A-Z]+$/.test(g)) return fail("Not enough letters");
        const guesses = [...(cur.guesses || []), g];
        const won = evalWord(g, w);
        merge(plays, { wordle: { [t]: { guesses, won, done: won || guesses.length >= 6 } } });
        await putJ("y/" + me, plays);
        return json({ ok: true, plays, day: viewDay(day, plays, t) });
      }
      if (b.conn) {
        if (!Array.isArray(day?.conn)) return fail("No puzzle today");
        const cur = plays.conn?.[t] || { found: [], mistakes: 0, tried: [] };
        if (cur.done) return fail("You've already finished today's puzzle");
        const sel = (b.conn.words || []).map((x: any) => String(x).toUpperCase()).sort();
        if (sel.length !== 4) return fail("Pick four words");
        const key = sel.join("|");
        if ((cur.tried || []).includes(key)) return fail("Already guessed");
        const groups = day.conn.map((g: Json) => (Array.isArray(g?.words) ? g.words : []).map((x: any) => String(x).toUpperCase()));
        const gi = groups.findIndex((g: string[]) => sel.every((w: string) => g.includes(w)));
        const v = { found: [...(cur.found || [])], mistakes: cur.mistakes || 0, tried: [...(cur.tried || [])], done: false };
        let result = "miss";
        if (gi >= 0 && !v.found.includes(gi)) { v.found.push(gi); result = "hit"; }
        else { v.mistakes++; v.tried.push(key); if (groups.some((g: string[]) => sel.filter((w: string) => g.includes(w)).length === 3)) result = "one"; }
        v.done = v.found.length === 4 || v.mistakes >= 4;
        merge(plays, { conn: { [t]: v } });
        await putJ("y/" + me, plays);
        return json({ ok: true, plays, result, group: gi >= 0 ? day.conn[gi].name : null, day: viewDay(day, plays, t) });
      }
      if (b.memeVote) {
        if (memePhase(s) !== "vote") return fail("Voting isn't open");
        if (b.memeVote === me) return fail("You can't vote for your own meme");
        if (!(await getJ("m/" + b.memeVote))) return fail("That meme is gone");
        return savePlays({ memeVote: String(b.memeVote) });
      }
      return fail("Unknown play");
    }
    if (route === "tune-guess") {
      const b = await body();
      const tune = await getJ("t/" + t);
      if (!tune) return fail("No clip today");
      const v = plays.tune?.[t] || { tries: [] as string[] };
      if (v.correct || (v.tries || []).length >= 3) return fail("You've already finished today's tune");
      const g = String(b.guess || "").trim().slice(0, 80);
      if (!g) return fail("Type a song title");
      const correct = (tune.answers || []).includes(hmac("song:" + nSong(g)));
      return savePlays({ tune: { [t]: { tries: [...(v.tries || []), g], correct } } });
    }
    if (route === "code-guess") {
      const b = await body();
      if (!s.codeHash) return fail("The password hasn't been set yet");
      const c = plays.code || {};
      if (c.solvedAt) return json({ ok: true, correct: true, plays });
      const correct = hmac("pw:" + nCode(b.guess)) === s.codeHash;
      merge(plays, { code: { tries: (c.tries || 0) + 1, ...(correct ? { solvedAt: Date.now() } : {}) } });
      await putJ("y/" + me, plays);
      return json({ ok: true, correct, plays });
    }
    if (route === "duck-claim") {
      const b = await body();
      const h = hmac("duck:" + nCode(b.code));
      const kind = (s.ducks || {})[h];
      if (!kind) return fail("That isn't a duckling code");
      const { modified } = await store.setJSON(K("k/" + h), { id: me, at: Date.now(), gold: kind === "g" }, { onlyIfNew: true });
      if (modified) dirty = true;
      if (!modified) { const c = await getJ("k/" + h); return fail(c?.id === me ? "You already claimed this duckling" : "Another hunter got that duckling first"); }
      return json({ ok: true, gold: kind === "g" });
    }
    if (route === "meme") {
      if (memePhase(s) !== "submit") return fail("Meme submissions are closed");
      const fd = await req.formData();
      const file = fd.get("file") as File | null;
      if (!file || typeof file !== "object" || !file.size) return fail("Choose an image");
      if (file.size > 3_000_000) return fail("That image is too large");
      if (!/^image\/(jpeg|png|webp|gif)$/.test(file.type)) return fail("Images only, please");
      const at = Date.now();
      await store.set("media/meme-" + me, await file.arrayBuffer(), { metadata: { type: file.type } });
      await putJ("m/" + me, { src: `/api/media/meme-${me}?v=${at}`, caption: String(fd.get("caption") || "").slice(0, 140), at });
      return json({ ok: true });
    }
    if (route === "meme-delete") { await del("m/" + me); await del("media/meme-" + me); return json({ ok: true }); }

    return fail("Not found", 404);
  } catch (e: any) {
    console.error(e);
    return fail("Something went wrong on the server. Try again.", 500);
  }
}

export const config: Config = { path: "/api/*" };
