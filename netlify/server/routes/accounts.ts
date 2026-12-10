/* Signing up, logging in, the host login, and players changing their name or games. */

import { randomBytes, randomUUID } from "node:crypto";
import { deleteRecord, saveRecord, type Space } from "../data.ts";
import { hashPin, hostToken, isHostPassword, playerToken } from "../auth.ts";
import { done, fail, reply, type PlayerRequest, type PostRequest } from "../http.ts";
import { asObject, asText } from "../rules.ts";
import { GAME_KEYS, type GameChoices } from "../types.ts";

const MAX_NAME_LENGTH = 40;
const MAX_WRONG_PINS = 5;
const LOCKOUT_MS = 15 * 60 * 1000;

const cleanName = (value: unknown) => asText(value).trim().slice(0, MAX_NAME_LENGTH);

/** Names are unique ignoring case. */
const findPlayerByName = (space: Space, name: string) =>
  Object.keys(space.players).find((id) => space.players[id].name.toLowerCase() === name.toLowerCase());

/** The games a player asked for. Once Infiltration missions are dealt, nobody can join or leave it. */
function chooseGames(requested: unknown, current: GameChoices, space: Space): GameChoices {
  const wanted = asObject(requested);
  const infilLocked = !!space.infil?.dealt;
  const games: GameChoices = {};

  for (const game of GAME_KEYS) {
    games[game] = game === "infil" && infilLocked ? !!current.infil : !!wanted[game];
  }

  return games;
}

export async function signup({ body, space, viewer }: PostRequest) {
  const name = cleanName(body.name);
  const pin = asText(body.pin);

  if (!name) return fail("Enter your name");

  if (!/^\d{4}$/.test(pin)) return fail("Your PIN must be 4 digits");

  if (findPlayerByName(space, name)) return fail("That name is taken. If it's you, log in instead.");

  const id = randomUUID().replace(/-/g, "").slice(0, 16);
  const salt = randomBytes(8).toString("hex");
  const games = chooseGames(body.games, {}, space);

  await saveRecord(space, "players", id, { name, games, at: Date.now(), salt, pin: hashPin(pin, salt) });
  return reply({ token: playerToken(id, viewer.isTest), id });
}

export async function login({ body, space, viewer }: PostRequest) {
  const id = findPlayerByName(space, asText(body.name).trim());

  if (!id) return fail("No player with that name. Check the spelling or sign up.");

  const failures = space.fails[id] ?? { count: 0, lockedUntil: 0 };

  if (failures.lockedUntil > Date.now()) {
    return fail("Too many wrong PINs. Try again in a few minutes or ask a host.", 429);
  }

  const player = space.players[id];

  if (hashPin(asText(body.pin), player.salt) !== player.pin) {
    const count = (failures.count || 0) + 1;
    const lockout = count >= MAX_WRONG_PINS ? { count: 0, lockedUntil: Date.now() + LOCKOUT_MS } : null;

    await saveRecord(space, "fails", id, lockout ?? { count, lockedUntil: 0 });
    return fail("Wrong PIN", 401);
  }

  if (space.fails[id]) await deleteRecord(space, "fails", id);

  return reply({ token: playerToken(id, viewer.isTest), id });
}

export async function hostLogin({ body }: PostRequest) {
  const matches = isHostPassword(asText(body.password));

  if (matches === null) return fail("The host password hasn't been configured on Netlify yet.", 503);

  if (!matches) return fail("Wrong host password", 401);

  return reply({ hostToken: hostToken() });
}

/** A player changes their name, their games, or both. */
export async function updateMe({ body, space, playerId, player }: PlayerRequest) {
  const updated = { ...player };

  if (typeof body.name === "string") {
    const name = cleanName(body.name);

    if (!name) return fail("Enter your name");

    const owner = findPlayerByName(space, name);

    if (owner && owner !== playerId) return fail("That name is taken");

    updated.name = name;
  }

  if (body.games && typeof body.games === "object") {
    updated.games = chooseGames(body.games, player.games ?? {}, space);
  }

  await saveRecord(space, "players", playerId, updated);
  return done();
}
