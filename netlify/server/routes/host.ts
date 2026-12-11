/*
 * Host panel actions, other than Infiltration (routes/infiltration.ts). Every route here needs a host
 * token.
 */

import {
  db,
  deleteMedia,
  deleteRecord,
  saveDay,
  readMedia,
  saveMedia,
  saveSettings,
  saveTune,
  wipeTestSpace,
  type Collection,
} from "../data.ts";
import { AudioError, cutClip, decodeSong } from "../audio.ts";
import * as code from "../games/code.ts";
import * as connections from "../games/connections.ts";
import * as ducks from "../games/ducks.ts";
import * as tune from "../games/tune.ts";
import { done, fail, uploadedFile, type PostRequest } from "../http.ts";
import { asObject, asText, isDate, lines, normalizeCode } from "../input.ts";
import { removeAgent } from "./infiltration.ts";
import type { Day, Settings, Tune } from "../types.ts";

/* ---------- daily content ---------- */

/** Saves one day's debate, Wordle word and Connections groups. An empty day is deleted. */
export async function saveDayContent({ body }: PostRequest) {
  if (!isDate(body.date)) return fail("Pick a date");

  const day = asObject(body.doc) as Day;

  if (day.conn && !connections.isValidPuzzle(day.conn)) {
    return fail("Each group needs a name and exactly 4 words");
  }

  const isEmpty = !day.debate && !day.word && !day.conn;

  await saveDay(body.date, isEmpty ? null : day);

  return done();
}

/** The answers typed in the form, or the ones saved before if the box was left empty. */
function acceptedAnswers(form: FormData, previous: Tune | undefined): string[] {
  const typed = lines(form.get("answers"));

  return typed.length ? typed : (previous?.answerText ?? []);
}

/** The song to cut from: a new upload, or the one saved before (tunes from before the server cut clips have none). */
async function songFor(date: string, file: File | null, previous: Tune | undefined) {
  if (file) return new Uint8Array(await file.arrayBuffer());

  const saved = previous?.song ? await readMedia(tune.songMedia(date)) : null;

  return saved ? new Uint8Array(saved.data) : null;
}

type ClipFields = Pick<Tune, "src" | "start" | "song" | "cutFrom">;

/** Cuts the clip and saves it (and a new song). Returns the tune's clip fields, or a problem for the host. */
async function cutAndSave(date: string, song: Uint8Array, file: File | null, cutFrom: number) {
  let clip: Uint8Array;

  try {
    clip = cutClip(await decodeSong(song), cutFrom, tune.CLIP_SECONDS);
  } catch (error) {
    return error instanceof AudioError
      ? error.message
      : "The server couldn't read that song. Try an MP3 or WAV.";
  }

  if (file) await saveMedia(tune.songMedia(date), song, file.type || "audio/mpeg");

  await saveMedia(tune.clipMedia(date), clip, "audio/wav");

  const version = Date.now();

  return {
    src: `/api/media/${tune.clipMedia(date)}?v=${version}`,
    start: 0,
    song: `/api/media/${tune.songMedia(date)}?v=${version}`,
    cutFrom,
  } satisfies ClipFields;
}

/** The clip for this save: cut again only when there's a new song or a new start. */
async function clipFor(
  date: string,
  form: FormData,
  previous: Tune | undefined,
): Promise<ClipFields | string> {
  const file = uploadedFile(form);
  const cutFrom = Math.max(0, Number(form.get("start")) || 0);

  if (file && file.size > tune.MAX_SONG_BYTES) return "That song is too large. The limit is 10 MB.";

  const song = await songFor(date, file, previous);

  if (!song) {
    if (!previous) return "Choose a song";

    // An older tune, uploaded as a ready-made clip: the start is where playback begins.
    return { src: previous.src, start: cutFrom };
  }

  if (!file && previous?.cutFrom === cutFrom)
    return { src: previous.src, start: 0, song: previous.song, cutFrom };

  return cutAndSave(date, song, file, cutFrom);
}

/**
 * Saves a day's Name That Tune: the song, where the clip starts, the answers and a hint. The server cuts the
 * clip; changing only the start cuts it again from the saved song.
 */
export async function saveTuneClip({ form }: PostRequest) {
  const date = asText(form?.get("date"));

  if (!form || !isDate(date)) return fail("Pick a date");

  const previous = db.tunes[date];
  const answerText = acceptedAnswers(form, previous);

  if (!answerText.length) return fail("Add at least one accepted answer");

  const clip = await clipFor(date, form, previous);

  if (typeof clip === "string") return fail(clip);

  const hint = asText(form.get("hint")).slice(0, 120);

  await saveTune(date, { ...clip, hint, answerText, answers: answerText.map(tune.answerHash) });

  return done();
}

export async function deleteTuneClip({ body }: PostRequest) {
  if (!isDate(body.date)) return fail("Pick a date");

  await saveTune(body.date, null);
  await deleteMedia(tune.clipMedia(body.date));
  await deleteMedia(tune.songMedia(body.date));

  return done();
}

/* ---------- settings ---------- */

const DATE_SETTINGS = ["voteOpen", "voteClose", "start", "end"] as const;

/** Changes any of: game dates, code game clues and password, duckling codes, closing the games early. */
export async function updateSettings({ body, settings }: PostRequest) {
  const next: Settings = { ...settings };

  for (const key of DATE_SETTINGS) {
    const date = body[key];

    if (isDate(date)) next[key] = date;
  }

  if (Array.isArray(body.clues)) next.clues = code.cleanClues(body.clues);

  if (normalizeCode(body.password)) next.codeHash = code.passwordHash(body.password);

  if (body.ducks) Object.assign(next, ducks.settingsFor(asObject(body.ducks)));

  if (typeof body.closed === "boolean") next.closed = body.closed;

  await saveSettings(next);

  return done();
}

/* ---------- players and memes ---------- */

const PLAYER_COLLECTIONS: Collection[] = ["players", "plays", "memes", "missions", "fails"];

/** Deletes a player and everything of theirs: plays, meme, duckling claims, their place in Infiltration. */
export async function removePlayer({ body, space }: PostRequest) {
  const id = asText(body.id);

  if (!id || !space.players[id]) return fail("That player doesn't exist");

  await removeAgent(space, id);

  for (const [codeHash, claim] of Object.entries(space.claims)) {
    if (claim?.id === id) await deleteRecord(space, "claims", codeHash);
  }

  for (const collection of PLAYER_COLLECTIONS) {
    if (space[collection][id]) await deleteRecord(space, collection, id);
  }

  await deleteMedia(`meme-${id}`);

  return done();
}

export async function deleteMeme({ body, space }: PostRequest) {
  const ownerId = asText(body.id);

  if (space.memes[ownerId]) await deleteRecord(space, "memes", ownerId);

  await deleteMedia(`meme-${ownerId}`);

  return done();
}

/* ---------- test mode ---------- */

export async function wipeTestData({ viewer }: PostRequest) {
  if (!viewer.isTest) return fail("Start test mode first");

  return done({ removed: await wipeTestSpace() });
}
