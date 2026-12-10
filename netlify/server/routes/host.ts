/*
 * Host panel actions, other than Infiltration (routes/infiltration.ts). Every route here needs a host
 * token.
 */

import {
  db,
  deleteMedia,
  deleteRecord,
  saveDay,
  saveMedia,
  saveSettings,
  saveTune,
  wipeTestSpace,
  type Collection,
} from "../data.ts";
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

async function uploadClip(date: string, file: File): Promise<string> {
  await saveMedia(`tune-${date}`, await file.arrayBuffer(), file.type || "audio/mpeg");

  return `/api/media/tune-${date}?v=${Date.now()}`;
}

/** The answers typed in the form, or the ones saved before if the box was left empty. */
function acceptedAnswers(form: FormData, previous: Tune | undefined): string[] {
  const typed = lines(form.get("answers"));

  return typed.length ? typed : (previous?.answerText ?? []);
}

/** Where the clip starts, and the hint. */
const clipSettings = (form: FormData) => ({
  start: Number(form.get("start")) || 0,
  hint: asText(form.get("hint")).slice(0, 120),
});

/** Saves a day's Name That Tune clip. Answers can change without uploading the clip again. */
export async function saveTuneClip({ form }: PostRequest) {
  const date = asText(form?.get("date"));

  if (!form || !isDate(date)) return fail("Pick a date");

  const file = uploadedFile(form);

  if (file && file.size > tune.MAX_CLIP_BYTES)
    return fail("That file is too large. Trim the clip to under 4 MB.");

  const previous = db.tunes[date];
  const src = file ? await uploadClip(date, file) : previous?.src;

  if (!src) return fail("Choose an audio file");

  const answerText = acceptedAnswers(form, previous);

  if (!answerText.length) return fail("Add at least one accepted answer");

  await saveTune(date, { src, ...clipSettings(form), answerText, answers: answerText.map(tune.answerHash) });

  return done();
}

export async function deleteTuneClip({ body }: PostRequest) {
  if (!isDate(body.date)) return fail("Pick a date");

  await saveTune(body.date, null);
  await deleteMedia(`tune-${body.date}`);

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
