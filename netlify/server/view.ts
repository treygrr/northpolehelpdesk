/*
 * What each viewer is allowed to see. Players never receive today's answers, other players' guesses,
 * or who entered which meme before voting closes. Hosts see everything.
 */

import { db, type Space } from "./data.ts";
import { keyedHash } from "./hash.ts";
import {
  currentSettings,
  gameDay,
  memePhase,
  upperWords,
  wordleColors,
  type MemePhase,
  type Viewer,
} from "./rules.ts";
import { GOLDEN_DUCK, type ConnectionsGroup, type Day, type Plays, type Settings } from "./types.ts";

/* ---------- today's puzzles ---------- */

/**
 * Today's puzzles as one player sees them. The Wordle word is replaced by its length and the colours of
 * their guesses until they finish; Connections groups stay hidden until found, with the leftover words
 * listed for the board.
 */
export function dayForPlayer(day: Day, plays: Plays, date: string) {
  const view: Record<string, unknown> = { ...day };

  if (day.word) {
    const answer = day.word.toUpperCase();
    const round = plays.wordle?.[date];

    delete view.word;
    view.len = answer.length;
    view.marks = upperWords(round?.guesses).map((guess) => wordleColors(guess, answer));

    if (round?.done) view.word = answer;
  }

  if (Array.isArray(day.conn)) {
    const round = plays.conn?.[date];
    const isShown = (index: number) => !!round?.done || (round?.found ?? []).includes(index);
    const hidden = { name: null, words: null };

    view.conn = day.conn.map((group, index) => (isShown(index) ? group : hidden));
    view.connLeft = day.conn
      .flatMap((group: ConnectionsGroup, index) => (isShown(index) ? [] : upperWords(group?.words)))
      .sort();
  }

  return view;
}

/** Another player's plays, with today's guesses blanked out (their number still counts on the board). */
function withoutTodaysGuesses(plays: Plays, date: string): Plays {
  const view: Plays = { ...plays };
  const wordle = plays.wordle?.[date];
  const tune = plays.tune?.[date];
  const connections = plays.conn?.[date];

  if (wordle) {
    view.wordle = { ...plays.wordle, [date]: { ...wordle, guesses: (wordle.guesses ?? []).map(() => "") } };
  }

  if (tune) {
    view.tune = { ...plays.tune, [date]: { ...tune, tries: (tune.tries ?? []).map(() => "") } };
  }

  if (connections) {
    const { tried: _wrongGuesses, ...rest } = connections;

    view.conn = { ...plays.conn, [date]: rest };
  }

  return view;
}

/* ---------- memes ---------- */

/** While voting is open, memes go by an id that doesn't reveal whose they are. */
export const anonymousMemeId = (ownerId: string) => `a${keyedHash(`meme:${ownerId}`).slice(0, 14)}`;

export const memeOwnerFromAnonymousId = (space: Space, anonymousId: string) =>
  Object.keys(space.memes).find((ownerId) => anonymousMemeId(ownerId) === anonymousId) ?? null;

/** Who is looking, and when: everything the visible* functions below need. */
interface Audience {
  viewer: Viewer;
  /** The viewer's player id, if they're a signed-in player. */
  me: string | null;
  today: string;
  phase: MemePhase;
}

/** While people submit, players see only their own meme. */
const canSeeMeme = ({ viewer, phase, me }: Audience, ownerId: string) =>
  viewer.isHost || phase !== "submit" || ownerId === me;

/** The key a meme is listed under: anonymous for players while voting is open. */
const memeKey = ({ viewer, phase }: Audience, ownerId: string) =>
  !viewer.isHost && phase === "vote" ? anonymousMemeId(ownerId) : ownerId;

/**
 * A player's meme vote as this audience sees it: until voting closes, players see their own vote, and
 * everyone else's only as "hidden". Votes for removed memes are dropped.
 */
function memeVoteAsSeen(space: Space, audience: Audience, voterId: string, plays: Plays): Plays {
  const vote = plays.memeVote;

  if (!vote) return plays;

  if (!space.memes[vote]) {
    const { memeVote: _removed, ...rest } = plays;

    return rest;
  }

  if (audience.viewer.isHost || audience.phase === "done") return plays;

  return { ...plays, memeVote: voterId === audience.me ? memeKey(audience, vote) : "hidden" };
}

/* ---------- the whole state ---------- */

function visiblePlays(space: Space, audience: Audience) {
  const result: Record<string, Plays> = {};

  for (const [playerId, stored] of Object.entries(space.plays)) {
    const ownOrHost = audience.viewer.isHost || playerId === audience.me;
    const plays = ownOrHost ? stored : withoutTodaysGuesses(stored, audience.today);

    result[playerId] = memeVoteAsSeen(space, audience, playerId, plays);
  }

  return result;
}

function visibleMemes(space: Space, audience: Audience) {
  const result: Record<string, object> = {};

  for (const [ownerId, meme] of Object.entries(space.memes)) {
    if (!canSeeMeme(audience, ownerId)) continue;

    const mine = ownerId === audience.me ? { mine: true } : {};

    result[memeKey(audience, ownerId)] = { src: meme.src, caption: meme.caption, at: meme.at, ...mine };
  }

  return result;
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

/** Clips up to today. Only hosts get the accepted answers. */
function visibleTunes({ viewer, today }: Audience) {
  const result: Record<string, object> = {};

  for (const [date, tune] of Object.entries(db.tunes)) {
    if (!viewer.isHost && date > today) continue;

    const answers = viewer.isHost ? tune.answerText || [] : undefined;

    result[date] = { src: tune.src, start: tune.start, hint: tune.hint, answers };
  }

  return result;
}

/** Settings without secrets: clues not yet due and the duckling codes stay with the hosts. */
function visibleSettings(settings: Settings, space: Space, { viewer, today }: Audience) {
  const duckKinds = Object.values(settings.ducks ?? {});

  return {
    voteOpen: settings.voteOpen,
    voteClose: settings.voteClose,
    start: settings.start,
    end: settings.end,
    closed: !!settings.closed,
    clues: settings.clues.filter((clue) => viewer.isHost || !clue.on || clue.on <= today),
    codeSet: !!settings.codeHash,
    duckTotal: duckKinds.length,
    goldTotal: duckKinds.filter((kind) => kind === GOLDEN_DUCK).length,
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
  const audience: Audience = { viewer, me, today, phase: memePhase(settings, today) };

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
