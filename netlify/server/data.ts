/* Game data: kept in memory, written through to Netlify Blobs.
   The server runs as a single instance (scale.max = 1 in netlify.toml), so memory is the working copy and
   Blobs is the durable one. Every change goes through serial(), so two requests never interleave a
   read-modify-write.

   Storage keys are the same ones the old Functions API used, so data carries over:
   p/<id> player   y/<id> plays   m/<id> meme   k/<hash> duckling claim   x/<id> mission   f/<id> failed logins
   c/infil  public Infiltration state     s/infil  secret chain        (all of the above are per "space")
   d/<date> day   t/<date> tune   c/settings   s/session (token signing secret)   media/<name> files
   Test mode keeps its own player space under "test/", sharing days, tunes and settings with the live games. */
import { getStore } from "@netlify/blobs";
import { randomBytes } from "node:crypto";
import { SEED_DAYS, SEED_SETTINGS } from "./seed.ts";

/** A record loaded from storage or a request body. Its shape is checked where it's used, so this is the one
    place the server allows `any`. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Json = Record<string, any>;

const COLLECTIONS = {
  players: "p/",
  plays: "y/",
  memes: "m/",
  claims: "k/",
  missions: "x/",
  fails: "f/",
} as const;
export type Collection = keyof typeof COLLECTIONS;

export interface Space {
  prefix: "" | "test/";
  players: Record<string, Json>;
  plays: Record<string, Json>;
  memes: Record<string, Json>;
  claims: Record<string, Json>;
  missions: Record<string, Json>;
  fails: Record<string, Json>;
  infil: Json | null;
  secret: Json | null;
}

export const db = {
  storeName: "",
  sessionSecret: "",
  settings: {} as Json,
  days: {} as Record<string, Json>,
  tunes: {} as Record<string, Json>,
  live: null as Space | null,
  test: null as Space | null,
};

// A fresh store handle per use: cheap, and never holds an expired token.
const store = () => getStore({ name: db.storeName, consistency: "strong" });

async function pool<T>(items: T[], n: number, fn: (x: T) => Promise<void>) {
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) await fn(items[i++]);
    }),
  );
}

async function loadPrefix(prefix: string): Promise<Record<string, Json>> {
  const s = store();
  const { blobs } = await s.list({ prefix });
  const out: Record<string, Json> = {};
  await pool(blobs, 8, async (b) => {
    const v = await s.get(b.key, { type: "json" });
    if (v) out[b.key.slice(prefix.length)] = v;
  });
  return out;
}

async function loadSpace(prefix: "" | "test/"): Promise<Space> {
  const sp: Space = {
    prefix,
    players: {},
    plays: {},
    memes: {},
    claims: {},
    missions: {},
    fails: {},
    infil: null,
    secret: null,
  };
  await Promise.all(
    (Object.keys(COLLECTIONS) as Collection[]).map(async (c) => {
      sp[c] = await loadPrefix(prefix + COLLECTIONS[c]);
    }),
  );
  const s = store();
  sp.infil = (await s.get(`${prefix}c/infil`, { type: "json" })) ?? null;
  sp.secret = (await s.get(`${prefix}s/infil`, { type: "json" })) ?? null;
  return sp;
}

async function loadShared() {
  const s = store();
  await s.set("s/session", randomBytes(32).toString("hex"), { onlyIfNew: true });
  db.sessionSecret = (await s.get("s/session", { type: "text" })) as string;
  let settings = (await s.get("c/settings", { type: "json" })) as Json | null;
  if (!settings) {
    await s.setJSON("c/settings", SEED_SETTINGS, { onlyIfNew: true });
    for (const [d, v] of Object.entries(SEED_DAYS)) await s.setJSON(`d/${d}`, v, { onlyIfNew: true });
    settings = (await s.get("c/settings", { type: "json" })) as Json;
  } else if (!settings.datesV2 && settings.end === "2026-12-18") {
    // One-time fix from the old API: the games were shortened by a day.
    settings = {
      ...settings,
      end: "2026-12-17",
      voteOpen: settings.voteOpen === "2026-12-16" ? "2026-12-15" : settings.voteOpen,
      voteClose: settings.voteClose === "2026-12-17" ? "2026-12-16" : settings.voteClose,
      datesV2: true,
    };
    await s.setJSON("c/settings", settings);
  }
  const [days, tunes] = await Promise.all([loadPrefix("d/"), loadPrefix("t/")]);
  db.settings = settings;
  db.days = days;
  db.tunes = tunes;
}

let ready: Promise<void> | null = null;

/** Loads everything once per instance. The store name comes from the first request's deploy context. */
export function ensureLoaded(deployContext: string | undefined): Promise<void> {
  if (!ready) {
    db.storeName = !deployContext || deployContext === "production" ? "npd" : "npd-preview";
    ready = (async () => {
      await loadShared();
      db.live = await loadSpace("");
      // A deploy briefly overlaps the old instance, which may still save a change after this one loaded.
      // Reload twice while the old one drains (it gets 90 seconds) so nothing written there is missed.
      for (const ms of [20_000, 100_000])
        setTimeout(() => void resync().catch((e) => console.error("resync failed", e)), ms).unref();
    })().catch((e) => {
      ready = null;
      throw e;
    });
  }
  return ready;
}

async function resync() {
  await serial(async () => {
    await loadShared();
    db.live = await loadSpace("");
    if (db.test) db.test = await loadSpace("test/");
  });
  changed();
}

/** The live space, or the test space (loaded on first use). */
export async function space(test: boolean): Promise<Space> {
  if (!test) return db.live!;
  if (!db.test) db.test = await loadSpace("test/");
  return db.test;
}

/* ---------- writes: Blobs first, then memory ---------- */

let chain: Promise<unknown> = Promise.resolve();
/** Runs one change at a time, in arrival order. */
export function serial<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(fn, fn);
  chain = run.catch(() => undefined);
  return run;
}

let onChange: () => void = () => {};
export const setOnChange = (fn: () => void) => {
  onChange = fn;
};
export const changed = () => onChange();

export async function putRec(sp: Space, c: Collection, id: string, v: Json) {
  await store().setJSON(sp.prefix + COLLECTIONS[c] + id, v);
  sp[c][id] = v;
}
export async function delRec(sp: Space, c: Collection, id: string) {
  await store().delete(sp.prefix + COLLECTIONS[c] + id);
  delete sp[c][id];
}
/** Claims a duckling only if nobody has. Returns false if someone got there first. */
export async function claimOnce(sp: Space, hash: string, v: Json): Promise<boolean> {
  if (sp.claims[hash]) return false;
  const { modified } = await store().setJSON(`${sp.prefix}k/${hash}`, v, { onlyIfNew: true });
  if (modified) sp.claims[hash] = v;
  return !!modified;
}
export async function setInfil(sp: Space, v: Json | null) {
  const k = `${sp.prefix}c/infil`;
  if (v) await store().setJSON(k, v);
  else await store().delete(k);
  sp.infil = v;
}
export async function setSecret(sp: Space, v: Json | null) {
  const k = `${sp.prefix}s/infil`;
  if (v) await store().setJSON(k, v);
  else await store().delete(k);
  sp.secret = v;
}
export async function setDay(date: string, v: Json | null) {
  if (v) {
    await store().setJSON(`d/${date}`, v);
    db.days[date] = v;
  } else {
    await store().delete(`d/${date}`);
    delete db.days[date];
  }
}
export async function setTune(date: string, v: Json | null) {
  if (v) {
    await store().setJSON(`t/${date}`, v);
    db.tunes[date] = v;
  } else {
    await store().delete(`t/${date}`);
    delete db.tunes[date];
  }
}
export async function setSettings(v: Json) {
  await store().setJSON("c/settings", v);
  db.settings = v;
}

/** Wipes the test space. */
export async function wipeTest(): Promise<number> {
  const s = store();
  const { blobs } = await s.list({ prefix: "test/" });
  await pool(blobs, 8, async (b) => {
    await s.delete(b.key);
  });
  db.test = null;
  return blobs.length;
}

/* ---------- media (meme images, tune clips): read from Blobs on demand ---------- */
export async function putMedia(name: string, data: ArrayBuffer, type: string) {
  await store().set(`media/${name}`, data, { metadata: { type } });
}
export async function delMedia(name: string) {
  await store().delete(`media/${name}`);
}
export async function getMedia(name: string) {
  return store().getWithMetadata(`media/${name}`, { type: "arrayBuffer" });
}
