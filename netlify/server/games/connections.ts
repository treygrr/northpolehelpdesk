/*
 * Christmas Connections: sixteen words in four hidden groups of four. Players pick four words at a time.
 * Four mistakes and the game ends. A group's name and words reach a player only once they've found it (or
 * finished); until then they see only the leftover words, shuffled on the page.
 */

import { upperWords } from "../input.ts";
import type { ConnectionsGroup, ConnectionsRound } from "../types.ts";

export const GROUPS = 4;

export const WORDS_PER_GROUP = 4;

export const MAX_MISTAKES = 4;

export const NEW_ROUND: ConnectionsRound = { found: [], mistakes: 0, tried: [], done: false };

/** "hit": a new group. "one": three of the four share a group. "miss": anything else. */
export type GuessResult = "hit" | "one" | "miss";

/** A puzzle a host can save: four named groups of four words. */
export const isValidPuzzle = (groups: unknown) =>
  Array.isArray(groups) &&
  groups.length === GROUPS &&
  groups.every(
    (group) => group?.name && Array.isArray(group.words) && group.words.length === WORDS_PER_GROUP,
  );

/** A guess as stored in a round's tried list, so the same wrong guess can't cost twice. */
export const guessKey = (sortedWords: string[]) => sortedWords.join("|");

/** Checks four words (sorted, upper-case) against the groups and returns the round after the guess. */
export function score(groups: string[][], round: ConnectionsRound, words: string[]) {
  const groupIndex = groups.findIndex((group) => words.every((word) => group.includes(word)));
  const next = { ...round, found: [...round.found], tried: [...(round.tried ?? [])] };
  let result: GuessResult = "hit";

  if (groupIndex >= 0 && !round.found.includes(groupIndex)) {
    next.found.push(groupIndex);
  } else {
    next.mistakes++;
    next.tried.push(guessKey(words));

    const oneAway = groups.some((group) => words.filter((word) => group.includes(word)).length === 3);

    result = oneAway ? "one" : "miss";
  }

  next.done = next.found.length === groups.length || next.mistakes >= MAX_MISTAKES;

  return { next, result, groupIndex };
}

/** What a player sees of the puzzle: groups they've found, and the words still on the board. */
export function forPlayer(groups: ConnectionsGroup[], round: ConnectionsRound | undefined) {
  const isShown = (index: number) => !!round?.done || (round?.found ?? []).includes(index);
  const hidden = { name: null, words: null };

  return {
    conn: groups.map((group, index) => (isShown(index) ? group : hidden)),
    connLeft: groups.flatMap((group, index) => (isShown(index) ? [] : upperWords(group?.words))).sort(),
  };
}

/** Another player's round: their wrong guesses would give away which words don't go together. */
export function hideWrongGuesses(round: ConnectionsRound): ConnectionsRound {
  const { tried: _wrongGuesses, ...rest } = round;

  return rest;
}
