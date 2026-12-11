/*
 * What each viewer is allowed to see. Each game's rules decide what of it a player may see
 * (games/<game>.ts); this puts the whole state together. Hosts see everything.
 */

import { db, type Space } from "./data.ts";
import type { Viewer } from "./auth.ts";
import * as code from "./games/code.ts";
import * as connections from "./games/connections.ts";
import * as ducks from "./games/ducks.ts";
import * as memes from "./games/memes.ts";
import * as tune from "./games/tune.ts";
import * as wordle from "./games/wordle.ts";
import { currentSettings, gameDay } from "./schedule.ts";
import type { Day, Plays, Settings } from "./types.ts";

/** Who is looking, and when. */
interface Audience {
  viewer: Viewer;
  /** The viewer's player id, if they're a signed-in player. */
  me: string | null;
  today: string;
  memes: memes.Audience;
}

/** Today's puzzles as one player sees them (see games/wordle.ts and games/connections.ts). */
export function dayForPlayer(day: Day, plays: Plays, date: string) {
  const { word, conn, ...rest } = day;

  return {
    ...rest,
    ...(word ? wordle.forPlayer(word, plays.wordle?.[date]) : {}),
    ...(Array.isArray(conn) ? connections.forPlayer(conn, plays.conn?.[date]) : {}),
  };
}

/** Another player's plays, with today's guesses hidden (how many they took still counts on the board). */
function withoutTodaysGuesses(plays: Plays, date: string): Plays {
  const view: Plays = { ...plays };
  const wordleRound = plays.wordle?.[date];
  const tuneRound = plays.tune?.[date];
  const connectionsRound = plays.conn?.[date];

  if (wordleRound) view.wordle = { ...plays.wordle, [date]: wordle.hideGuesses(wordleRound) };

  if (tuneRound) view.tune = { ...plays.tune, [date]: tune.hideTries(tuneRound) };

  if (connectionsRound) view.conn = { ...plays.conn, [date]: connections.hideWrongGuesses(connectionsRound) };

  return view;
}

/** A player's meme vote as this audience sees it. Votes for removed memes are dropped. */
function withMemeVoteAsSeen(space: Space, audience: Audience, voterId: string, plays: Plays): Plays {
  const { memeVote, ...rest } = plays;

  if (!memeVote || !space.memes[memeVote]) return rest;

  return { ...rest, memeVote: memes.voteAsSeen(audience.memes, voterId, memeVote) };
}

function visiblePlays(space: Space, audience: Audience) {
  const result: Record<string, Plays> = {};

  for (const [playerId, stored] of Object.entries(space.plays)) {
    const ownOrHost = audience.viewer.isHost || playerId === audience.me;
    const plays = ownOrHost ? stored : withoutTodaysGuesses(stored, audience.today);

    result[playerId] = withMemeVoteAsSeen(space, audience, playerId, plays);
  }

  return result;
}

/** Memes this audience may see. Anonymous ones are listed in id order, which says nothing about whose. */
function visibleMemes(space: Space, audience: Audience) {
  const entries = Object.entries(space.memes)
    .filter(([ownerId]) => memes.canSee(audience.memes, ownerId))
    .map(
      ([ownerId, meme]) =>
        [memes.keyFor(audience.memes, ownerId), memes.asSeen(audience.memes, ownerId, meme)] as const,
    )
    .sort(([first], [second]) => first.localeCompare(second));

  return Object.fromEntries(entries);
}

/** Past days in full, today as this player sees it, and nothing ahead (hosts see every day). */
function visibleDays(space: Space, { viewer, me, today }: Audience) {
  const myPlays = (me && space.plays[me]) || {};
  const result: Record<string, object> = {};

  for (const [date, day] of Object.entries(db.days)) {
    if (viewer.isHost || date < today) result[date] = day;
    else if (date === today) result[date] = dayForPlayer(day, myPlays, today);
  }

  return result;
}

/** Clips released so far (all of them for hosts). */
function visibleTunes({ viewer, today }: Audience) {
  const result: Record<string, object> = {};

  for (const [date, clip] of Object.entries(db.tunes)) {
    if (viewer.isHost || tune.isReleased(date, today)) result[date] = tune.forViewer(clip, viewer.isHost);
  }

  return result;
}

/** Settings without secrets: clues not yet due and the duckling codes stay with the hosts. */
function visibleSettings(settings: Settings, space: Space, { viewer, today }: Audience) {
  return {
    voteOpen: settings.voteOpen,
    voteClose: settings.voteClose,
    start: settings.start,
    end: settings.end,
    closed: !!settings.closed,
    clues: code.visibleClues(settings.clues, viewer.isHost, today),
    codeSet: !!settings.codeHash,
    ...ducks.totals(settings),
    memeCount: Object.keys(space.memes).length,
    duckCodes: viewer.isHost ? (settings.duckCodes ?? null) : undefined,
  };
}

/** Every player's public profile: never their PIN hash. */
function publicPlayers(space: Space) {
  const result: Record<string, object> = {};

  for (const [id, { name, games, at }] of Object.entries(space.players)) {
    result[id] = { name, games: games ?? {}, at, meme: !!space.memes[id] };
  }

  return result;
}

/** A player's own mission, and the secret chain for hosts. */
function privateParts(space: Space, { viewer, me }: Audience) {
  return {
    ...(me ? { mission: space.missions[me] ?? null } : {}),
    ...(viewer.isHost ? { secret: space.secret } : {}),
  };
}

/** Everything one viewer is allowed to see. */
export function stateFor(space: Space, viewer: Viewer) {
  const today = gameDay(viewer);
  const settings = currentSettings();
  const me = viewer.playerId && space.players[viewer.playerId] ? viewer.playerId : null;
  const memeAudience = { isHost: viewer.isHost, me, phase: memes.phase(settings, today) };
  const audience: Audience = { viewer, me, today, memes: memeAudience };

  return {
    test: viewer.isTest,
    today,
    me,
    host: viewer.isHost,
    players: publicPlayers(space),
    plays: visiblePlays(space, audience),
    memes: visibleMemes(space, audience),
    days: visibleDays(space, audience),
    tunes: visibleTunes(audience),
    cfg: visibleSettings(settings, space, audience),
    infil: space.infil ?? {},
    claims: space.claims,
    ...privateParts(space, audience),
  };
}
