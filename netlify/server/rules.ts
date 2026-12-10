/* Game rules and the view of the game each person gets. No storage here. */
import { createHmac } from "node:crypto";
import { db, type Json, type Space } from "./data.ts";
import { SEED_SETTINGS } from "./seed.ts";

export const TZ = "America/New_York";
export const GAME_KEYS = ["debate", "memes", "tune", "wordle", "conn", "infil", "code", "ducks"] as const;

export const MISSIONS = [
  "Get your target to hum or sing any Christmas song",
  'Get your target to say the word "reindeer"',
  "Get your target to name their favorite Christmas movie",
  "Get your target to wear a Santa hat or holiday headband for a moment",
  "Get your target to tell you what they want for Christmas",
  'Get your target to say "Ho ho ho"',
  "Get your target to name three of Santa's reindeer",
  "Get your target to take a candy cane from you",
  "Get your target to show you a holiday photo on their phone",
  "Get your target to describe their favorite holiday food",
  'Get your target to say "Feliz Navidad"',
  "Get your target to tell you about the worst gift they ever got",
  "Get your target to compliment someone's holiday sweater",
  'Get your target to say the word "mistletoe"',
  "Get your target to share a holiday family tradition",
  "Get your target to name an elf from any movie or story",
  'Get your target to high-five you while you say "Merry Christmas"',
  "Get your target to sign a holiday card",
  'Get your target to say "Have you tried turning Christmas off and on again?"',
  "Get your target to taste a holiday cookie you offer",
  "Get your target to admit whether they believe Die Hard is a Christmas movie",
  'Get your target to say "snowflake"',
  "Get your target to tell you their ideal snow day plan",
  "Get your target to hum Jingle Bells",
];
// Agent IDs: the codenames printed on the 12 physical tokens. Assigned at random when missions are dealt.
export const AGENT_IDS = [
  "Peppermint Padlock",
  "Reboot Rudolph",
  "Snow Server",
  "Byte-Sized Cookie",
  "Jingle Bytes",
  "Ctrl Alt Elf",
  "Wi-Fi Wreath",
  "Cyber Snowflake",
  "Mouse-tletoe",
  "Cloud Claus",
  "Java Cocoa",
  "Firewall Fireplace",
];

/** Who is asking: a player (me), a host, and whether it's host test mode on some day. */
export interface Viewer {
  me: string | null;
  host: boolean;
  test: boolean;
  previewDay: string | null;
}

export const hmac = (v: string) => createHmac("sha256", db.sessionSecret).update(v).digest("base64url");
export const nCode = (s: unknown) =>
  String(s ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
export const nSong = (s: unknown) =>
  String(s ?? "")
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9 ]/g, " ")
    .trim()
    .replace(/^the /, "")
    .replace(/\s+/g, "");
export const isDate = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);

export const realToday = () =>
  process.env.NPD_FAKE_TODAY ||
  new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
export const today = (v: Viewer) => v.previewDay || realToday();
export const settings = (): Json => ({ ...SEED_SETTINGS, ...db.settings });
export const isPre = (s: Json, t: string) => t < (s.start || "2026-12-14");
export const isOver = (s: Json, t: string) => !!s.closed || t > (s.end || "2026-12-17");
export function memePhase(s: Json, t: string): "submit" | "vote" | "done" {
  if (t < (s.voteOpen || "2026-12-15")) return "submit";
  if (t <= (s.voteClose || "2026-12-16")) return "vote";
  return "done";
}

/** A list of words from stored or posted data, upper-cased. Anything that isn't a list gives none. */
export const upperWords = (list: unknown): string[] =>
  Array.isArray(list) ? list.map((x) => String(x).toUpperCase()) : [];

export function merge(a: Json, b: Json) {
  for (const k in b) {
    if (b[k] && typeof b[k] === "object" && !Array.isArray(b[k])) {
      a[k] = a[k] && typeof a[k] === "object" ? a[k] : {};
      merge(a[k], b[k]);
    } else a[k] = b[k];
  }
  return a;
}

/** Wordle tile colours: g = right spot, y = in the word, x = not in it. */
export function markWord(g: string, w: string) {
  const r: string[] = Array(w.length).fill("x"),
    c: Record<string, number> = {};
  for (let i = 0; i < w.length; i++) {
    if (g[i] === w[i]) r[i] = "g";
    else c[w[i]] = (c[w[i]] || 0) + 1;
  }
  for (let i = 0; i < w.length; i++)
    if (r[i] !== "g" && c[g[i]]) {
      r[i] = "y";
      c[g[i]]--;
    }
  return r;
}

/** Today's puzzles for one player: the Wordle word only once they've finished, plus the colours of their own
    guesses; Connections groups only once found (or the game is over for them), plus the leftover words. */
export function viewDay(v: Json, p: Json, t: string): Json {
  const o: Json = { ...v };
  if (v.word) {
    const w = String(v.word).toUpperCase();
    const cur = p.wordle?.[t];
    delete o.word;
    o.len = w.length;
    o.marks = upperWords(cur?.guesses).map((g) => markWord(g, w));
    if (cur?.done) o.word = w;
  }
  if (Array.isArray(v.conn)) {
    const cur = p.conn?.[t];
    const open = (i: number) => !!cur?.done || (cur?.found || []).includes(i);
    o.conn = v.conn.map((g: Json, i: number) => (open(i) ? g : { name: null, words: null }));
    o.connLeft = v.conn.flatMap((g: Json, i: number) => (open(i) ? [] : upperWords(g?.words))).sort();
  }
  return o;
}

/** Other players' plays: today's guesses blanked (counts kept for the scoreboard). */
function hidePlays(p: Json, t: string): Json {
  const o: Json = { ...p };
  const w = p.wordle?.[t],
    tu = p.tune?.[t],
    c = p.conn?.[t];
  if (w) o.wordle = { ...p.wordle, [t]: { ...w, guesses: (w.guesses || []).map(() => "") } };
  if (tu) o.tune = { ...p.tune, [t]: { ...tu, tries: (tu.tries || []).map(() => "") } };
  if (c) {
    const { tried: _tried, ...rest } = c;
    o.conn = { ...p.conn, [t]: rest };
  }
  return o;
}

/** During voting, memes are known by an opaque id so nobody can tell whose is whose. */
export const anonMeme = (id: string) => `a${hmac(`meme:${id}`).slice(0, 14)}`;
export const memeFromAnon = (sp: Space, anon: string) =>
  Object.keys(sp.memes).find((id) => anonMeme(id) === anon) || null;

/** Everything one viewer is allowed to see. */
export function buildState(sp: Space, v: Viewer): Json {
  const t = today(v);
  const s = settings();
  const host = v.host;
  const me = v.me && sp.players[v.me] ? v.me : null;
  const phase = memePhase(s, t);
  // Memes: hidden while people submit (you see only yours), anonymous while voting, named once voting closes.
  const anon = !host && phase === "vote";
  const memeKey = (id: string) => (anon ? anonMeme(id) : id);

  const players: Json = {};
  for (const [id, p] of Object.entries(sp.players))
    players[id] = { name: String(p?.name || ""), games: p?.games || {}, at: p?.at, meme: !!sp.memes[id] };

  const memes: Json = {};
  for (const [id, m] of Object.entries(sp.memes)) {
    if (!host && phase === "submit" && id !== me) continue;
    memes[memeKey(id)] = { src: m.src, caption: m.caption, at: m.at, ...(id === me ? { mine: true } : {}) };
  }

  const plays: Json = {};
  for (const [id, p0] of Object.entries(sp.plays)) {
    let p = host || id === me ? p0 : hidePlays(p0, t);
    if (p.memeVote && !sp.memes[p.memeVote]) {
      const { memeVote: _gone, ...rest } = p;
      p = rest;
    } else if (p.memeVote && !host && phase !== "done") {
      // Until voting closes you see your own vote; everyone else's only as "voted", which keeps tallies secret.
      p = { ...p, memeVote: id === me ? memeKey(p.memeVote) : "hidden" };
    }
    plays[id] = p;
  }

  const days: Json = {};
  const myPlays = (me && sp.plays[me]) || {};
  for (const [d, val] of Object.entries(db.days))
    if (host || d < t) days[d] = val;
    else if (d === t) days[d] = viewDay(val, myPlays, t);

  const tunes: Json = {};
  for (const [d, val] of Object.entries(db.tunes))
    if (host || d <= t)
      tunes[d] = {
        src: val.src,
        start: val.start,
        hint: val.hint,
        answers: host ? val.answerText || [] : undefined,
      };

  const clues = (s.clues || []).filter((c: Json) => host || !c.on || c.on <= t);
  const cfg = {
    voteOpen: s.voteOpen,
    voteClose: s.voteClose,
    start: s.start,
    end: s.end,
    closed: !!s.closed,
    clues,
    codeSet: !!s.codeHash,
    duckTotal: Object.keys(s.ducks || {}).length,
    goldTotal: Object.values(s.ducks || {}).filter((x) => x === "g").length,
    memeCount: Object.keys(sp.memes).length,
    duckCodes: host ? s.duckCodes || null : undefined,
  };
  const out: Json = {
    test: v.test,
    today: t,
    me,
    host,
    players,
    plays,
    memes,
    days,
    tunes,
    cfg,
    infil: sp.infil || {},
    claims: sp.claims,
  };
  if (me) out.mission = sp.missions[me] ?? null;
  if (host) out.secret = sp.secret;
  return out;
}
