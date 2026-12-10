/*
 * The Missing Christmas Code: a password hidden behind clues the hosts release day by day. The first
 * three to crack it get 15, 10 and 8 points, everyone after that 5. Only a hash of the password is kept.
 */

import { keyedHash } from "../hash.ts";
import { asObject, asText, isDate, normalizeCode } from "../input.ts";
import type { Clue, CodeProgress, Settings } from "../types.ts";

export const MAX_CLUES = 50;

export const MAX_CLUE_LENGTH = 500;

/** Spaces, case and punctuation don't matter: "Snow Globe" and "snowglobe" are the same password. */
export const passwordHash = (password: unknown) => keyedHash(`pw:${normalizeCode(password)}`);

export const isCorrect = (settings: Settings, guess: unknown) => passwordHash(guess) === settings.codeHash;

/** A player's progress after one more guess. */
export function nextProgress(progress: CodeProgress | undefined, correct: boolean): CodeProgress {
  const tries = (progress?.tries ?? 0) + 1;

  return correct ? { tries, solvedAt: Date.now() } : { tries };
}

/** Clues as a host posted them, cleaned up. A clue with a date is held back until that day. */
export function cleanClues(posted: unknown[]): Clue[] {
  return posted
    .slice(0, MAX_CLUES)
    .map(asObject)
    .map((clue) => ({
      text: asText(clue.text).slice(0, MAX_CLUE_LENGTH),
      ...(isDate(clue.on) ? { on: clue.on } : {}),
    }))
    .filter((clue) => clue.text);
}

/** The clues released by today. Hosts see them all. */
export const visibleClues = (clues: Clue[], isHost: boolean, today: string) =>
  clues.filter((clue) => isHost || !clue.on || clue.on <= today);
