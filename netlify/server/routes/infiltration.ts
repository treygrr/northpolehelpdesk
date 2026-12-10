/*
 * Host actions for the Infiltration Protocol: dealing missions and recording what happened. The rules
 * themselves are in games/infiltration.ts.
 */

import { deleteRecord, saveInfilSecret, saveInfilStanding, saveRecord, type Space } from "../data.ts";
import * as infiltration from "../games/infiltration.ts";
import { done, fail, type PostRequest } from "../http.ts";
import { asText } from "../input.ts";
import { beforeStart } from "../schedule.ts";
import type { InfilSecret } from "../types.ts";

/** Saves the chain and the public standing after a change. */
async function publish(space: Space, secret: InfilSecret, tags: Record<string, number>) {
  await saveInfilSecret(space, secret);
  await saveInfilStanding(space, infiltration.standing(space.infil, secret.chain, tags));
}

/** Tells an agent their new target after the chain changes (or that they've won). */
async function brief(space: Space, secret: InfilSecret, agent: string) {
  if (secret.chain.length > 0)
    await saveRecord(space, "missions", agent, infiltration.briefing(secret, agent));
}

export async function deal({ space, settings, today }: PostRequest) {
  if (beforeStart(settings, today)) return fail("Missions can be dealt once the games start");

  const agents = Object.keys(space.players).filter((id) => space.players[id].games?.infil);

  if (agents.length < infiltration.MIN_AGENTS) return fail(`Need at least ${infiltration.MIN_AGENTS} agents`);

  const secret = infiltration.deal(agents);

  for (const agent of secret.chain) await brief(space, secret, agent);

  await saveInfilSecret(space, secret);
  await saveInfilStanding(space, { dealt: today, alive: [...agents].sort(), tags: {}, winner: null });

  return done({ agents: agents.length });
}

async function recordKnockout({ space, body }: PostRequest, how: "mission" | "callout") {
  const agent = asText(body.agent);

  if (!space.secret || space.infil?.winner) return fail("No game in progress");

  if (!space.secret.chain.includes(agent) || space.secret.chain.length < 2) {
    return fail("That agent isn't in the game");
  }

  const { secret, hunter, credit, out } = infiltration.knockout(space.secret, agent, how);

  await saveRecord(space, "missions", out, { out: true, codename: secret.codes[out] });
  await brief(space, secret, hunter);
  await publish(space, secret, infiltration.withTag(space.infil?.tags, credit));

  return done({ credit, out });
}

export const recordMission = (request: PostRequest) => recordKnockout(request, "mission");

export const recordCallout = (request: PostRequest) => recordKnockout(request, "callout");

export async function reset({ space }: PostRequest) {
  for (const id of Object.keys(space.missions)) await deleteRecord(space, "missions", id);

  await saveInfilSecret(space, null);
  await saveInfilStanding(space, null);

  return done();
}

/** Takes a removed player out of the game, whether or not it's still running. */
export async function removeAgent(space: Space, playerId: string) {
  const current = space.infil ?? {};
  const tags = infiltration.withoutTags(current.tags, playerId);

  if (space.secret?.chain.includes(playerId) && !current.winner) {
    const { secret, hunter } = infiltration.withoutAgent(space.secret, playerId);
    const { [playerId]: _theirCode, ...codes } = secret.codes;
    const updated = { ...secret, codes };

    await brief(space, updated, hunter);
    await publish(space, updated, tags);

    return;
  }

  const alive = current.alive ?? [];

  if (!current.tags?.[playerId] && !alive.includes(playerId)) return;

  await saveInfilStanding(space, { ...current, tags, alive: alive.filter((id) => id !== playerId) });
}
