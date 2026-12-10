/*
 * Christmas Wordle: guess the day's word (4 to 7 letters) in six tries. After each guess every letter is
 * coloured: right letter in the right spot, in the word somewhere else, or not in the word. The word itself
 * never reaches a player until they've finished.
 */

import { upperWords } from "../input.ts";
import type { WordleRound } from "../types.ts";

export const MAX_GUESSES = 6;

export const MIN_LETTERS = 4;

/** "g": right letter, right spot. "y": in the word somewhere else. "x": not in the word. */
export type TileColor = "g" | "y" | "x";

/** A guess must use letters only and match the word's length. */
export const isWellFormed = (guess: string, answer: string) =>
  guess.length === answer.length && /^[A-Z]+$/.test(guess);

export function colors(guess: string, answer: string): TileColor[] {
  const result: TileColor[] = Array(answer.length).fill("x");
  // Letters of the answer not matched in place; each can turn one other guess letter yellow.
  const unmatched = new Map<string, number>();

  for (let i = 0; i < answer.length; i++) {
    if (guess[i] === answer[i]) result[i] = "g";
    else unmatched.set(answer[i], (unmatched.get(answer[i]) ?? 0) + 1);
  }

  for (let i = 0; i < answer.length; i++) {
    const available = unmatched.get(guess[i]) ?? 0;

    if (result[i] === "g" || available === 0) continue;

    result[i] = "y";
    unmatched.set(guess[i], available - 1);
  }

  return result;
}

/** The round after one more guess. */
export function nextRound(round: WordleRound | undefined, guess: string, answer: string): WordleRound {
  const guesses = [...(round?.guesses ?? []), guess];
  const won = guess === answer;

  return { guesses, won, done: won || guesses.length >= MAX_GUESSES };
}

/** What a player sees of the day's word: its length and their colours, and the word once they finish. */
export function forPlayer(word: string, round: WordleRound | undefined) {
  const answer = word.toUpperCase();
  const marks = upperWords(round?.guesses).map((guess) => colors(guess, answer));

  return { len: answer.length, marks, ...(round?.done ? { word: answer } : {}) };
}

/** Another player's round: the guesses are blanked, but how many they took still shows. */
export const hideGuesses = (round: WordleRound): WordleRound => ({
  ...round,
  guesses: (round.guesses ?? []).map(() => ""),
});
