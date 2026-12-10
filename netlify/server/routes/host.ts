/* Host panel actions. Every route here needs a host token. */

import {
  db,
  deleteMedia,
  deleteRecord,
  saveDay,
  saveInfilSecret,
  saveInfilStanding,
  saveMedia,
  saveSettings,
  saveTune,
  wipeTestSpace,
  type Collection,
} from "../data.ts";
import { keyedHash } from "../hash.ts";
import { done, fail, uploadedFile, type PostRequest } from "../http.ts";
import { dealMissions, recordKnockout, removeAgent } from "../infiltration.ts";
import { asObject, asText, beforeStart, isDate, normalizeCode, normalizeSongTitle } from "../rules.ts";
import {
  GOLDEN_DUCK,
  REGULAR_DUCK,
  type Clue,
  type Day,
  type DuckKind,
  type Settings,
  type Tune,
} from "../types.ts";

const MAX_CLIP_BYTES = 4_000_000;
const MAX_CLUES = 50;
const MAX_GOLDEN_DUCKS = 20;

const songHash = (title: string) => keyedHash(`song:${normalizeSongTitle(title)}`);
const lines = (text: unknown) =>
  asText(text)
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

/* ---------- daily content ---------- */

const isValidConnections = (groups: unknown) =>
  Array.isArray(groups) &&
  groups.length === 4 &&
  groups.every((group) => group?.name && Array.isArray(group.words) && group.words.length === 4);

/** Saves one day's debate, Wordle word and Connections groups. An empty day is deleted. */
export async function saveDayContent({ body }: PostRequest) {
  if (!isDate(body.date)) return fail("Pick a date");

  const day = asObject(body.doc) as Day;

  if (day.conn && !isValidConnections(day.conn)) return fail("Each group needs a name and exactly 4 words");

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

  if (file && file.size > MAX_CLIP_BYTES) return fail("That file is too large. Trim the clip to under 4 MB.");

  const previous = db.tunes[date];
  const src = file ? await uploadClip(date, file) : previous?.src;

  if (!src) return fail("Choose an audio file");

  const answerText = acceptedAnswers(form, previous);

  if (!answerText.length) return fail("Add at least one accepted answer");

  await saveTune(date, { src, ...clipSettings(form), answerText, answers: answerText.map(songHash) });
  return done();
}

export async function deleteTuneClip({ body }: PostRequest) {
  if (!isDate(body.date)) return fail("Pick a date");

  await saveTune(body.date, null);
  await deleteMedia(`tune-${body.date}`);
  return done();
}

/* ---------- settings ---------- */

function cleanClues(clues: unknown[]): Clue[] {
  return clues
    .slice(0, MAX_CLUES)
    .map(asObject)
    .map((clue) => ({ text: asText(clue.text).slice(0, 500), ...(isDate(clue.on) ? { on: clue.on } : {}) }))
    .filter((clue) => clue.text);
}

/** The duckling codes, hashed for checking, and in plain text for the host panel. */
function duckCodes(posted: Record<string, unknown>): Pick<Settings, "ducks" | "duckCodes"> {
  const codes = (list: unknown) =>
    (Array.isArray(list) ? list.map(asText) : lines(list))
      .map((code) => code.trim().slice(0, 40))
      .filter((code) => normalizeCode(code));
  const regular = codes(posted.regular);
  const golden = codes(posted.golden).slice(0, MAX_GOLDEN_DUCKS);
  const ducks: Record<string, DuckKind> = {};

  for (const code of regular) ducks[keyedHash(`duck:${normalizeCode(code)}`)] = REGULAR_DUCK;
  for (const code of golden) ducks[keyedHash(`duck:${normalizeCode(code)}`)] = GOLDEN_DUCK;
  return { ducks, duckCodes: { regular, golden } };
}

/** Changes any of: game dates, code game clues and password, duckling codes, closing the games early. */
export async function updateSettings({ body, settings }: PostRequest) {
  const next: Settings = { ...settings };

  for (const key of ["voteOpen", "voteClose", "start", "end"] as const) {
    const date = body[key];

    if (isDate(date)) next[key] = date;
  }

  if (Array.isArray(body.clues)) next.clues = cleanClues(body.clues);

  const password = normalizeCode(body.password);

  if (password) next.codeHash = keyedHash(`pw:${password}`);

  if (body.ducks) Object.assign(next, duckCodes(asObject(body.ducks)));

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

/* ---------- Infiltration Protocol ---------- */

export async function deal({ space, settings, today }: PostRequest) {
  if (beforeStart(settings, today)) return fail("Missions can be dealt once the games start");

  return dealMissions(space, today);
}

export const recordMission = ({ space, body }: PostRequest) =>
  recordKnockout(space, asText(body.agent), "mission");

export const recordCallout = ({ space, body }: PostRequest) =>
  recordKnockout(space, asText(body.agent), "callout");

export async function resetInfiltration({ space }: PostRequest) {
  for (const id of Object.keys(space.missions)) await deleteRecord(space, "missions", id);
  await saveInfilSecret(space, null);
  await saveInfilStanding(space, null);
  return done();
}

/* ---------- test mode ---------- */

export async function wipeTestData({ viewer }: PostRequest) {
  if (!viewer.isTest) return fail("Start test mode first");

  return done({ removed: await wipeTestSpace() });
}
