/*
 * Game data: kept in memory, written through to Netlify Blobs.
 * The server runs as a single instance (scale.max = 1 in index.ts), so memory is the working copy and Blobs
 * is the durable one. Every change goes through serial(), so two requests never interleave a
 * read-modify-write.
 *
 * Storage keys are the same ones the old Functions API used, so existing data carries over:
 *   p/<id> player   y/<id> plays   m/<id> meme   k/<hash> duckling claim   x/<id> mission
 *   f/<id> failed logins   c/infil Infiltration standing   s/infil Infiltration secret
 *     (all of the above per "space": the live games, or test mode under "test/")
 *   d/<date> day   t/<date> tune   c/settings   s/session (signing secret)   media/<name> files
 * Test mode has its own players and plays, but shares days, tunes and settings with the live games.
 */

import { getStore } from "@netlify/blobs";
import { randomBytes } from "node:crypto";
import { SEED_DAYS, SEED_SETTINGS } from "./seed.ts";
import type {
  Day,
  DuckClaim,
  FailedLogins,
  InfilSecret,
  InfilStanding,
  Meme,
  Mission,
  Player,
  Plays,
  Settings,
  Tune,
} from "./types.ts";

/** Per-player records, and the key prefix each is stored under. */
const COLLECTIONS = {
  players: "p/",
  plays: "y/",
  memes: "m/",
  claims: "k/",
  missions: "x/",
  fails: "f/",
} as const;

interface CollectionRecord {
  players: Player;
  plays: Plays;
  memes: Meme;
  claims: DuckClaim;
  missions: Mission;
  fails: FailedLogins;
}

export type Collection = keyof typeof COLLECTIONS;

type SpacePrefix = "" | "test/";

/** One set of players and everything they've done: the live games, or test mode. */
export type Space = { [C in Collection]: Record<string, CollectionRecord[C]> } & {
  prefix: SpacePrefix;
  infil: InfilStanding | null;
  secret: InfilSecret | null;
};

/** Everything in memory. Days, tunes and settings are shared by both spaces. */
export const db = {
  storeName: "",
  signingSecret: "",
  settings: SEED_SETTINGS,
  days: {} as Record<string, Day>,
  tunes: {} as Record<string, Tune>,
  live: null as Space | null,
  test: null as Space | null,
};

// A fresh store handle per use: cheap, and never holds an expired token.
const blobs = () => getStore({ name: db.storeName, consistency: "strong" });

/** Runs a task for every item, at most `limit` at a time. */
async function forEachLimited<T>(items: T[], limit: number, task: (item: T) => Promise<void>) {
  let next = 0;
  const worker = async () => {
    while (next < items.length) await task(items[next++]);
  };

  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}

/** Loads every record under a prefix, keyed by the rest of its key. */
async function loadPrefix<T>(prefix: string): Promise<Record<string, T>> {
  const store = blobs();
  const { blobs: entries } = await store.list({ prefix });
  const records: Record<string, T> = {};

  await forEachLimited(entries, 8, async ({ key }) => {
    const value = await store.get(key, { type: "json" });

    if (value) records[key.slice(prefix.length)] = value;
  });
  return records;
}

/** Older data named the missions list "m". */
function readSecret(
  stored: (Partial<InfilSecret> & { m?: Record<string, string> }) | null,
): InfilSecret | null {
  if (!stored) return null;

  return {
    chain: stored.chain ?? [],
    missions: stored.missions ?? stored.m ?? {},
    codes: stored.codes ?? {},
  };
}

async function loadSpace(prefix: SpacePrefix): Promise<Space> {
  const [players, plays, memes, claims, missions, fails] = await Promise.all([
    loadPrefix<Player>(prefix + COLLECTIONS.players),
    loadPrefix<Plays>(prefix + COLLECTIONS.plays),
    loadPrefix<Meme>(prefix + COLLECTIONS.memes),
    loadPrefix<DuckClaim>(prefix + COLLECTIONS.claims),
    loadPrefix<Mission>(prefix + COLLECTIONS.missions),
    loadPrefix<FailedLogins>(prefix + COLLECTIONS.fails),
  ]);
  const store = blobs();
  const infil = (await store.get(`${prefix}c/infil`, { type: "json" })) ?? null;
  const secret = readSecret(await store.get(`${prefix}s/infil`, { type: "json" }));

  return { prefix, players, plays, memes, claims, missions, fails, infil, secret };
}

/** The games were shortened by a day after the old API launched; fix settings saved before that. */
function fixOldDates(settings: Settings): Settings | null {
  if (settings.datesV2 || settings.end !== "2026-12-18") return null;

  return {
    ...settings,
    end: "2026-12-17",
    voteOpen: settings.voteOpen === "2026-12-16" ? "2026-12-15" : settings.voteOpen,
    voteClose: settings.voteClose === "2026-12-17" ? "2026-12-16" : settings.voteClose,
    datesV2: true,
  };
}

/** Loads the signing secret, settings, days and tunes, seeding them the first time. */
async function loadShared() {
  const store = blobs();

  await store.set("s/session", randomBytes(32).toString("hex"), { onlyIfNew: true });
  db.signingSecret = (await store.get("s/session", { type: "text" })) as string;

  let settings: Settings | null = await store.get("c/settings", { type: "json" });

  if (!settings) {
    await store.setJSON("c/settings", SEED_SETTINGS, { onlyIfNew: true });
    for (const [date, day] of Object.entries(SEED_DAYS)) {
      await store.setJSON(`d/${date}`, day, { onlyIfNew: true });
    }

    settings = (await store.get("c/settings", { type: "json" })) as Settings;
  }

  const fixed = fixOldDates(settings);

  if (fixed) await store.setJSON("c/settings", fixed);

  const [days, tunes] = await Promise.all([loadPrefix<Day>("d/"), loadPrefix<Tune>("t/")]);

  db.settings = fixed ?? settings;
  db.days = days;
  db.tunes = tunes;
}

let ready: Promise<void> | null = null;

/** Loads everything once per instance. The store name comes from the first request's deploy context. */
export function ensureLoaded(deployContext: string | undefined): Promise<void> {
  if (ready) return ready;

  db.storeName = !deployContext || deployContext === "production" ? "npd" : "npd-preview";
  ready = (async () => {
    await loadShared();
    db.live = await loadSpace("");
    /*
     * A deploy briefly overlaps the old instance, which may still save a change after this one loaded.
     * Reload twice while the old one drains (it gets 90 seconds) so nothing written there is missed.
     */
    for (const delay of [20_000, 100_000]) {
      setTimeout(() => void reload().catch((error) => console.error("reload failed", error)), delay).unref();
    }
  })().catch((error) => {
    ready = null;
    throw error;
  });
  return ready;
}

async function reload() {
  await serial(async () => {
    await loadShared();
    db.live = await loadSpace("");

    if (db.test) db.test = await loadSpace("test/");
  });
  notifyChanged();
}

/** The live space, or the test space (loaded on first use). */
export async function getSpace(test: boolean): Promise<Space> {
  if (!test) return db.live!;

  db.test ??= await loadSpace("test/");
  return db.test;
}

/* ---------- changes: Blobs first, then memory ---------- */

let queue: Promise<unknown> = Promise.resolve();

/** Runs one change at a time, in arrival order. */
export function serial<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task);

  queue = run.catch(() => undefined);
  return run;
}

let changeListener = () => {};

/** Sets what to call after data changes (the live update broadcast). */
export const onDataChange = (listener: () => void) => {
  changeListener = listener;
};

export const notifyChanged = () => changeListener();

export async function saveRecord<C extends Collection>(
  space: Space,
  collection: C,
  id: string,
  record: CollectionRecord[C],
) {
  await blobs().setJSON(space.prefix + COLLECTIONS[collection] + id, record);
  space[collection][id] = record;
}

export async function deleteRecord(space: Space, collection: Collection, id: string) {
  await blobs().delete(space.prefix + COLLECTIONS[collection] + id);
  delete space[collection][id];
}

/** Claims a duckling only if nobody has. Returns false if someone got there first. */
export async function claimDuck(space: Space, codeHash: string, claim: DuckClaim): Promise<boolean> {
  if (space.claims[codeHash]) return false;

  const { modified } = await blobs().setJSON(space.prefix + COLLECTIONS.claims + codeHash, claim, {
    onlyIfNew: true,
  });

  if (modified) space.claims[codeHash] = claim;

  return modified;
}

/** Saves a value under a key, or deletes the key when the value is null. */
async function saveOrDelete(key: string, value: object | null) {
  if (value) await blobs().setJSON(key, value);
  else await blobs().delete(key);
}

export async function saveInfilStanding(space: Space, standing: InfilStanding | null) {
  await saveOrDelete(`${space.prefix}c/infil`, standing);
  space.infil = standing;
}

export async function saveInfilSecret(space: Space, secret: InfilSecret | null) {
  await saveOrDelete(`${space.prefix}s/infil`, secret);
  space.secret = secret;
}

export async function saveDay(date: string, day: Day | null) {
  await saveOrDelete(`d/${date}`, day);

  if (day) db.days[date] = day;
  else delete db.days[date];
}

export async function saveTune(date: string, tune: Tune | null) {
  await saveOrDelete(`t/${date}`, tune);

  if (tune) db.tunes[date] = tune;
  else delete db.tunes[date];
}

export async function saveSettings(settings: Settings) {
  await blobs().setJSON("c/settings", settings);
  db.settings = settings;
}

/** Deletes everything in the test space. Returns how many records went. */
export async function wipeTestSpace(): Promise<number> {
  const store = blobs();
  const { blobs: entries } = await store.list({ prefix: "test/" });

  await forEachLimited(entries, 8, ({ key }) => store.delete(key));
  db.test = null;
  return entries.length;
}

/* ---------- media (meme images, tune clips): read from Blobs on demand ---------- */

export async function saveMedia(name: string, data: ArrayBuffer | Uint8Array, contentType: string) {
  const buffer = data instanceof Uint8Array ? data.slice().buffer : data;

  await blobs().set(`media/${name}`, buffer, { metadata: { type: contentType } });
}

export async function deleteMedia(name: string) {
  await blobs().delete(`media/${name}`);
}

export async function readMedia(name: string) {
  const found = await blobs().getWithMetadata(`media/${name}`, { type: "arrayBuffer" });

  if (!found) return null;

  return { data: found.data, contentType: String(found.metadata?.type || "application/octet-stream") };
}
