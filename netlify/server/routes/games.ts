/* What players do in the games. Every route here runs only while the games are open. */

import { claimDuck, db, deleteMedia, deleteRecord, saveMedia, saveRecord } from "../data.ts";
import { keyedHash } from "../hash.ts";
import { done, fail, uploadedFile, type PlayerRequest } from "../http.ts";
import { asObject, asText, memePhase, normalizeCode, normalizeSongTitle, upperWords } from "../rules.ts";
import { dayForPlayer, memeOwnerFromAnonymousId } from "../view.ts";
import { GOLDEN_DUCK, type ConnectionsRound, type Plays, type WordleRound } from "../types.ts";

const WORDLE_GUESSES = 6;
const CONNECTIONS_MISTAKES = 4;
const TUNE_TRIES = 3;
const MAX_MEME_BYTES = 3_000_000;
const MEME_TYPES = /^image\/(jpeg|png|webp|gif)$/;

/** A copy of the player's plays to change and save. */
const playsOf = ({ space, playerId }: PlayerRequest): Plays => structuredClone(space.plays[playerId] ?? {});

async function savePlays(request: PlayerRequest, plays: Plays, extra: object = {}) {
  await saveRecord(request.space, "plays", request.playerId, plays);
  return done({ plays, ...extra });
}

/* ---------- POST /api/play: the daily debate, Wordle, Connections and the meme vote ---------- */

export async function play(request: PlayerRequest) {
  const { body } = request;

  if (body.debate) return voteInDebate(request, body.debate);

  if (body.wordle) return guessWordle(request, asText(asObject(body.wordle).guess));

  if (body.conn) return guessConnections(request, upperWords(asObject(body.conn).words));

  if (body.memeVote) return voteForMeme(request, asText(body.memeVote));

  return fail("Unknown play");
}

async function voteInDebate(request: PlayerRequest, side: unknown) {
  const { today } = request;

  if (!db.days[today]?.debate) return fail("No debate today");

  if (side !== "a" && side !== "b") return fail("Pick a side");

  const plays = playsOf(request);

  plays.debate = { ...plays.debate, [today]: side };
  return savePlays(request, plays);
}

/** The round after one more guess. */
function nextWordleRound(round: WordleRound | undefined, guess: string, answer: string): WordleRound {
  const guesses = [...(round?.guesses ?? []), guess];
  const won = guess === answer;

  return { guesses, won, done: won || guesses.length >= WORDLE_GUESSES };
}

async function guessWordle(request: PlayerRequest, rawGuess: string) {
  const { today } = request;
  const day = db.days[today];

  if (!day?.word) return fail("No word today");

  const plays = playsOf(request);
  const round = plays.wordle?.[today];

  if (round?.done) return fail("You've already played today's word");

  const answer = day.word.toUpperCase();
  const guess = rawGuess.toUpperCase();

  if (guess.length !== answer.length || !/^[A-Z]+$/.test(guess)) return fail("Not enough letters");

  plays.wordle = { ...plays.wordle, [today]: nextWordleRound(round, guess, answer) };
  return savePlays(request, plays, { day: dayForPlayer(day, plays, today) });
}

const NEW_CONNECTIONS_ROUND: ConnectionsRound = { found: [], mistakes: 0, tried: [], done: false };

/** Checks four words against the puzzle's groups. "one" means three of them share a group. */
function scoreConnectionsGuess(groups: string[][], round: ConnectionsRound, words: string[]) {
  const groupIndex = groups.findIndex((group) => words.every((word) => group.includes(word)));
  const next = { ...round, found: [...round.found], tried: [...(round.tried ?? [])] };
  let result: "hit" | "one" | "miss" = "hit";

  if (groupIndex >= 0 && !round.found.includes(groupIndex)) {
    next.found.push(groupIndex);
  } else {
    next.mistakes++;
    next.tried.push(words.join("|"));

    const oneAway = groups.some((group) => words.filter((word) => group.includes(word)).length === 3);

    result = oneAway ? "one" : "miss";
  }

  next.done = next.found.length === groups.length || next.mistakes >= CONNECTIONS_MISTAKES;
  return { next, result, groupIndex };
}

async function guessConnections(request: PlayerRequest, picked: string[]) {
  const { today } = request;
  const day = db.days[today];

  if (!Array.isArray(day?.conn)) return fail("No puzzle today");

  const plays = playsOf(request);
  const round = { ...NEW_CONNECTIONS_ROUND, ...plays.conn?.[today] };

  if (round.done) return fail("You've already finished today's puzzle");

  const words = [...picked].sort();

  if (words.length !== 4) return fail("Pick four words");

  if (round.tried?.includes(words.join("|"))) return fail("Already guessed");

  const groups = day.conn.map((group) => upperWords(group?.words));
  const { next, result, groupIndex } = scoreConnectionsGuess(groups, round, words);

  plays.conn = { ...plays.conn, [today]: next };
  return savePlays(request, plays, {
    result,
    group: day.conn[groupIndex]?.name ?? null,
    day: dayForPlayer(day, plays, today),
  });
}

/** Votes arrive with the meme's anonymous id. */
async function voteForMeme(request: PlayerRequest, anonymousId: string) {
  if (memePhase(request.settings, request.today) !== "vote") return fail("Voting isn't open");

  const ownerId = memeOwnerFromAnonymousId(request.space, anonymousId);

  if (!ownerId) return fail("That meme is gone");

  if (ownerId === request.playerId) return fail("You can't vote for your own meme");

  const plays = playsOf(request);

  plays.memeVote = ownerId;
  return savePlays(request, plays);
}

/* ---------- the other games ---------- */

export async function guessTune(request: PlayerRequest) {
  const { today, body } = request;
  const tune = db.tunes[today];

  if (!tune) return fail("No clip today");

  const plays = playsOf(request);
  const round = plays.tune?.[today];
  const tries = round?.tries ?? [];

  if (round?.correct || tries.length >= TUNE_TRIES) return fail("You've already finished today's tune");

  const guess = asText(body.guess).trim().slice(0, 80);

  if (!guess) return fail("Type a song title");

  const correct = (tune.answers || []).includes(keyedHash(`song:${normalizeSongTitle(guess)}`));

  plays.tune = { ...plays.tune, [today]: { tries: [...tries, guess], correct } };
  return savePlays(request, plays);
}

export async function guessCode(request: PlayerRequest) {
  const { settings, body } = request;

  if (!settings.codeHash) return fail("The password hasn't been set yet");

  const plays = playsOf(request);

  if (plays.code?.solvedAt) return done({ correct: true, plays });

  const correct = keyedHash(`pw:${normalizeCode(body.guess)}`) === settings.codeHash;
  const tries = (plays.code?.tries ?? 0) + 1;

  plays.code = correct ? { tries, solvedAt: Date.now() } : { tries };
  return savePlays(request, plays, { correct });
}

/** The first player to enter a duckling's code gets it. */
export async function claimDuckling({ body, settings, space, playerId }: PlayerRequest) {
  const codeHash = keyedHash(`duck:${normalizeCode(body.code)}`);
  const kind = settings.ducks?.[codeHash];

  if (!kind) return fail("That isn't a duckling code");

  const gold = kind === GOLDEN_DUCK;

  if (await claimDuck(space, codeHash, { id: playerId, at: Date.now(), gold })) return done({ gold });

  const mine = space.claims[codeHash]?.id === playerId;

  return fail(mine ? "You already claimed this duckling" : "Another hunter got that duckling first");
}

export async function submitMeme({ form, settings, today, space, playerId }: PlayerRequest) {
  if (memePhase(settings, today) !== "submit") return fail("Meme submissions are closed");

  const file = uploadedFile(form);

  if (!file) return fail("Choose an image");

  if (file.size > MAX_MEME_BYTES) return fail("That image is too large");

  if (!MEME_TYPES.test(file.type)) return fail("Images only, please");

  const at = Date.now();

  await saveMedia(`meme-${playerId}`, await file.arrayBuffer(), file.type);

  const caption = asText(form?.get("caption")).slice(0, 140);

  await saveRecord(space, "memes", playerId, { src: `/api/media/meme-${playerId}?v=${at}`, caption, at });
  return done();
}

export async function deleteMyMeme({ settings, today, space, playerId }: PlayerRequest) {
  if (memePhase(settings, today) !== "submit") return fail("Meme submissions are closed");

  await deleteRecord(space, "memes", playerId);
  await deleteMedia(`meme-${playerId}`);
  return done();
}
