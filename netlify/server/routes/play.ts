/*
 * What players do in the games. Every route here runs only while the games are open. Each game's rules
 * are in games/<game>.ts; these routes check the request, apply the rules and save the result.
 */

import { claimDuck, db, deleteMedia, deleteRecord, saveMedia, saveRecord } from "../data.ts";
import * as code from "../games/code.ts";
import * as connections from "../games/connections.ts";
import * as debate from "../games/debate.ts";
import * as ducks from "../games/ducks.ts";
import * as memes from "../games/memes.ts";
import * as tune from "../games/tune.ts";
import * as wordle from "../games/wordle.ts";
import { done, fail, uploadedFile, type PlayerRequest } from "../http.ts";
import { asObject, asText, upperWords } from "../input.ts";
import { WrongGuessLimit, waitMessage } from "../limits.ts";
import { dayForPlayer } from "../view.ts";
import { GOLDEN_DUCK, type Plays } from "../types.ts";

/** Wrong passwords allowed per player: a riddle can take a few tries, a word list can't. */
const codeGuesses = new WrongGuessLimit(10, 10);

/** Wrong duckling codes allowed per player: real codes are read off a duck, so few are mistyped. */
const duckGuesses = new WrongGuessLimit(5, 10);

/** Counts wrong guesses separately for test players. */
const guesserKey = ({ space, playerId }: PlayerRequest) => space.prefix + playerId;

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

  if (!debate.isSide(side)) return fail("Pick a side");

  const plays = playsOf(request);

  plays.debate = { ...plays.debate, [today]: side };

  return savePlays(request, plays);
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

  if (!wordle.isWellFormed(guess, answer)) return fail("Not enough letters");

  plays.wordle = { ...plays.wordle, [today]: wordle.nextRound(round, guess, answer) };

  return savePlays(request, plays, { day: dayForPlayer(day, plays, today) });
}

async function guessConnections(request: PlayerRequest, picked: string[]) {
  const { today } = request;
  const day = db.days[today];

  if (!Array.isArray(day?.conn)) return fail("No puzzle today");

  const plays = playsOf(request);
  const round = { ...connections.NEW_ROUND, ...plays.conn?.[today] };

  if (round.done) return fail("You've already finished today's puzzle");

  const words = [...picked].sort();

  if (words.length !== connections.WORDS_PER_GROUP) return fail("Pick four words");

  if (round.tried?.includes(connections.guessKey(words))) return fail("Already guessed");

  const groups = day.conn.map((group) => upperWords(group?.words));
  const { next, result, groupIndex } = connections.score(groups, round, words);

  plays.conn = { ...plays.conn, [today]: next };

  return savePlays(request, plays, {
    result,
    group: day.conn[groupIndex]?.name ?? null,
    day: dayForPlayer(day, plays, today),
  });
}

/** Votes arrive with the key the voter's page lists the meme under. */
async function voteForMeme(request: PlayerRequest, memeKey: string) {
  if (memes.phase(request.settings, request.today) !== "vote") return fail("Voting isn't open");

  const ownerId = memes.votedOwner(request.viewer.isHost, Object.keys(request.space.memes), memeKey);

  if (!ownerId) return fail("That meme is gone");

  if (ownerId === request.playerId) return fail("You can't vote for your own meme");

  const plays = playsOf(request);

  plays.memeVote = ownerId;

  return savePlays(request, plays);
}

/* ---------- the other games ---------- */

export async function guessTune(request: PlayerRequest) {
  const { today, body } = request;
  const clip = db.tunes[today];

  if (!clip) return fail("No clip today");

  const plays = playsOf(request);
  const round = plays.tune?.[today];

  if (tune.isFinished(round)) return fail("You've already finished today's tune");

  const guess = asText(body.guess).trim().slice(0, tune.MAX_GUESS_LENGTH);

  if (!guess) return fail("Type a song title");

  const tries = [...(round?.tries ?? []), guess];

  plays.tune = { ...plays.tune, [today]: { tries, correct: tune.isCorrect(clip, guess) } };

  return savePlays(request, plays);
}

export async function guessCode(request: PlayerRequest) {
  const { settings, body } = request;

  if (!settings.codeHash) return fail("The password hasn't been set yet");

  const plays = playsOf(request);

  if (plays.code?.solvedAt) return done({ correct: true, plays });

  const wait = codeGuesses.minutesToWait(guesserKey(request));

  if (wait) return fail(waitMessage(wait), 429);

  const correct = code.isCorrect(settings, body.guess);

  if (!correct) codeGuesses.recordWrong(guesserKey(request));

  plays.code = code.nextProgress(plays.code, correct);

  return savePlays(request, plays, { correct });
}

/** The first player to enter a duckling's code gets it. */
export async function claimDuckling(request: PlayerRequest) {
  const { body, settings, space, playerId } = request;
  const wait = duckGuesses.minutesToWait(guesserKey(request));

  if (wait) return fail(waitMessage(wait), 429);

  const codeHash = ducks.codeHash(body.code);
  const kind = settings.ducks?.[codeHash];

  if (!kind) {
    duckGuesses.recordWrong(guesserKey(request));

    return fail("That isn't a duckling code");
  }

  const gold = kind === GOLDEN_DUCK;

  if (await claimDuck(space, codeHash, { id: playerId, at: Date.now(), gold })) return done({ gold });

  const mine = space.claims[codeHash]?.id === playerId;

  return fail(mine ? "You already claimed this duckling" : "Another hunter got that duckling first");
}

export async function submitMeme({ form, settings, today, space, playerId }: PlayerRequest) {
  if (memes.phase(settings, today) !== "submit") return fail("Meme submissions are closed");

  const file = uploadedFile(form);

  if (!file) return fail("Choose an image");

  if (file.size > memes.MAX_IMAGE_BYTES) return fail("That image is too large");

  if (!memes.isImageType(file.type)) return fail("Images only, please");

  const at = Date.now();
  const caption = asText(form?.get("caption")).slice(0, memes.MAX_CAPTION_LENGTH);

  await saveMedia(`meme-${playerId}`, await file.arrayBuffer(), file.type);
  await saveRecord(space, "memes", playerId, { src: `/api/media/meme-${playerId}?v=${at}`, caption, at });

  return done();
}

export async function deleteMyMeme({ settings, today, space, playerId }: PlayerRequest) {
  if (memes.phase(settings, today) !== "submit") return fail("Meme submissions are closed");

  await deleteRecord(space, "memes", playerId);
  await deleteMedia(`meme-${playerId}`);

  return done();
}
