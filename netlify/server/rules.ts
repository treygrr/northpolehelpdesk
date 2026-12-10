/* Game rules that don't touch storage: dates and phases, normalizing answers, Wordle colours. */

import { db } from "./data.ts";
import { SEED_SETTINGS } from "./seed.ts";
import type { Settings } from "./types.ts";

export const TIME_ZONE = "America/New_York";

/** Who is asking: a player (or nobody), whether they're a host, and the day a host is testing, if any. */
export interface Viewer {
  playerId: string | null;
  isHost: boolean;
  isTest: boolean;
  previewDay: string | null;
}

export const isDate = (value: unknown): value is string =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);

/** Today in New York as YYYY-MM-DD, or NPD_FAKE_TODAY when it's set (local testing). */
export function realToday(): string {
  if (process.env.NPD_FAKE_TODAY) return process.env.NPD_FAKE_TODAY;

  const format = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });

  return format.format(new Date());
}

/** The day the games act as if it is for this viewer: the real day, or the one a host is testing. */
export const gameDay = (viewer: Viewer) => viewer.previewDay || realToday();

/** Saved settings, with defaults for anything never set. */
export const currentSettings = (): Settings => ({ ...SEED_SETTINGS, ...db.settings });

export const beforeStart = (settings: Settings, day: string) => day < settings.start;

export const gamesOver = (settings: Settings, day: string) => !!settings.closed || day > settings.end;

export type MemePhase = "submit" | "vote" | "done";

export function memePhase(settings: Settings, day: string): MemePhase {
  if (day < settings.voteOpen) return "submit";

  if (day <= settings.voteClose) return "vote";

  return "done";
}

/* ---------- normalizing what people type ---------- */

/** A code as letters and digits only, upper-cased: "quack-01" and "QUACK 01" are the same code. */
export const normalizeCode = (value: unknown) =>
  String(value ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");

/** A song title reduced so small differences don't matter: case, punctuation, spaces, "&", a leading "The". */
export const normalizeSongTitle = (value: unknown) =>
  String(value ?? "")
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9 ]/g, " ")
    .trim()
    .replace(/^the /, "")
    .replace(/\s+/g, "");

/** A list of words, upper-cased. Anything that isn't a list gives none. */
export const upperWords = (list: unknown): string[] =>
  Array.isArray(list) ? list.map((word) => String(word).toUpperCase()) : [];

/** A posted value as text: numbers become text, anything else is empty. */
export const asText = (value: unknown) =>
  typeof value === "string" || typeof value === "number" ? String(value) : "";

/** A posted value as an object, or an empty one. */
export const asObject = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

/* ---------- Wordle ---------- */

/** "g": right letter, right spot. "y": in the word somewhere else. "x": not in the word. */
export type TileColor = "g" | "y" | "x";

export function wordleColors(guess: string, answer: string): TileColor[] {
  const colors: TileColor[] = Array(answer.length).fill("x");
  // Letters of the answer not matched in place; each can turn one other guess letter yellow.
  const unmatched = new Map<string, number>();

  for (let i = 0; i < answer.length; i++) {
    if (guess[i] === answer[i]) colors[i] = "g";
    else unmatched.set(answer[i], (unmatched.get(answer[i]) ?? 0) + 1);
  }

  for (let i = 0; i < answer.length; i++) {
    const available = unmatched.get(guess[i]) ?? 0;

    if (colors[i] === "g" || available === 0) continue;

    colors[i] = "y";
    unmatched.set(guess[i], available - 1);
  }

  return colors;
}
