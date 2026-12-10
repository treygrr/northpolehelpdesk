/*
 * Name That Christmas Tune: a 3-second clip a day and three tries to name the song (3, 2 or 1 points).
 * Accepted answers are stored only as hashes of their normalized form, so they can be checked without
 * ever being sent to players. A clip can't be fetched before its day.
 */

import { keyedHash } from "../hash.ts";
import type { Tune, TuneRound } from "../types.ts";

export const MAX_TRIES = 3;

export const MAX_CLIP_BYTES = 4_000_000;

export const MAX_GUESS_LENGTH = 80;

/** A song title reduced so small differences don't matter: case, punctuation, spaces, "&", a leading "The". */
export const normalizeTitle = (value: unknown) =>
  String(value ?? "")
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9 ]/g, " ")
    .trim()
    .replace(/^the /, "")
    .replace(/\s+/g, "");

export const answerHash = (title: string) => keyedHash(`song:${normalizeTitle(title)}`);

export const isCorrect = (tune: Tune, guess: string) => (tune.answers || []).includes(answerHash(guess));

export const isFinished = (round: TuneRound | undefined) =>
  !!round?.correct || (round?.tries?.length ?? 0) >= MAX_TRIES;

/** Clips are released on their day. */
export const isReleased = (clipDate: string, today: string) => clipDate <= today;

/** The clip as a viewer sees it: only hosts get the accepted answers. */
export const forViewer = (tune: Tune, isHost: boolean) => ({
  src: tune.src,
  start: tune.start,
  hint: tune.hint,
  answers: isHost ? tune.answerText || [] : undefined,
});

/** Another player's round: their wrong titles are blanked. */
export const hideTries = (round: TuneRound): TuneRound => ({
  ...round,
  tries: (round.tries ?? []).map(() => ""),
});
