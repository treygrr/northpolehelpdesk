/*
 * The Festive Infiltration Protocol. Agents form a secret chain: each hunts the next, the last hunts the
 * first. Completing your mission takes your target's item: they're out, and you take over their target and
 * mission. If your target calls you out first, you're out and they take your item. Whoever hunted the
 * agent who's out now hunts that agent's target. Last agent standing wins.
 */

import { randomBytes } from "node:crypto";
import { saveInfilSecret, saveInfilStanding, saveRecord, type Space } from "./data.ts";
import { done, fail } from "./http.ts";
import type { InfilSecret } from "./types.ts";

const MISSIONS = [
  "Get your target to hum or sing any Christmas song",
  'Get your target to say the word "reindeer"',
  "Get your target to name their favorite Christmas movie",
  "Get your target to wear a Santa hat or holiday headband for a moment",
  "Get your target to tell you what they want for Christmas",
  'Get your target to say "Ho ho ho"',
  "Get your target to name three of Santa's reindeer",
  "Get your target to take a candy cane from you",
  "Get your target to show you a holiday photo on their phone",
  "Get your target to describe their favorite holiday food",
  'Get your target to say "Feliz Navidad"',
  "Get your target to tell you about the worst gift they ever got",
  "Get your target to compliment someone's holiday sweater",
  'Get your target to say the word "mistletoe"',
  "Get your target to share a holiday family tradition",
  "Get your target to name an elf from any movie or story",
  'Get your target to high-five you while you say "Merry Christmas"',
  "Get your target to sign a holiday card",
  'Get your target to say "Have you tried turning Christmas off and on again?"',
  "Get your target to taste a holiday cookie you offer",
  "Get your target to admit whether they believe Die Hard is a Christmas movie",
  'Get your target to say "snowflake"',
  "Get your target to tell you their ideal snow day plan",
  "Get your target to hum Jingle Bells",
];

/** The codenames printed on the 12 physical tokens, assigned at random when missions are dealt. */
const CODENAMES = [
  "Peppermint Padlock",
  "Reboot Rudolph",
  "Snow Server",
  "Byte-Sized Cookie",
  "Jingle Bytes",
  "Ctrl Alt Elf",
  "Wi-Fi Wreath",
  "Cyber Snowflake",
  "Mouse-tletoe",
  "Cloud Claus",
  "Java Cocoa",
  "Firewall Fireplace",
];

const MIN_AGENTS = 3;

function shuffled<T>(items: readonly T[]): T[] {
  const result = [...items];

  for (let i = result.length - 1; i > 0; i--) {
    const swapWith = randomBytes(4).readUInt32BE() % (i + 1);

    [result[i], result[swapWith]] = [result[swapWith], result[i]];
  }

  return result;
}

/** The agent this one is hunting. */
const targetOf = (chain: string[], agent: string) => chain[(chain.indexOf(agent) + 1) % chain.length];
/** The agent hunting this one. */
const hunterOf = (chain: string[], agent: string) =>
  chain[(chain.indexOf(agent) - 1 + chain.length) % chain.length];

/** With more agents than tokens, codenames repeat with a number: "Snow Server 2". */
function codename(shuffledNames: string[], index: number) {
  const name = shuffledNames[index % shuffledNames.length];
  const round = Math.floor(index / shuffledNames.length);

  return round === 0 ? name : `${name} ${round + 1}`;
}

/** Tells an agent their current target and mission, or that they've won. */
async function briefAgent(space: Space, secret: InfilSecret, agent: string) {
  const { chain, missions, codes } = secret;

  if (chain.length === 1) {
    await saveRecord(space, "missions", agent, { won: true, codename: codes[agent] });
    return;
  }

  await saveRecord(space, "missions", agent, {
    target: targetOf(chain, agent),
    mission: missions[agent],
    codename: codes[agent],
  });
}

/** Takes an agent out of the chain. Their hunter now hunts their target. */
async function removeFromChain(space: Space, secret: InfilSecret, agent: string) {
  const hunter = hunterOf(secret.chain, agent);

  secret.chain = secret.chain.filter((id) => id !== agent);
  delete secret.missions[agent];

  if (secret.chain.length > 0) await briefAgent(space, secret, hunter);
}

/** Saves the secret and the public standing after a change to the chain. */
async function publish(space: Space, secret: InfilSecret, tags: Record<string, number>) {
  await saveInfilSecret(space, secret);

  const alive = [...secret.chain].sort();

  await saveInfilStanding(space, {
    ...space.infil,
    alive,
    tags,
    winner: alive.length === 1 ? alive[0] : null,
  });
}

export async function dealMissions(space: Space, today: string) {
  const agents = shuffled(Object.keys(space.players).filter((id) => space.players[id].games?.infil));

  if (agents.length < MIN_AGENTS) return fail(`Need at least ${MIN_AGENTS} agents`);

  const missions = shuffled(MISSIONS);
  const names = shuffled(CODENAMES);
  const secret: InfilSecret = { chain: agents, missions: {}, codes: {} };

  agents.forEach((agent, index) => {
    secret.missions[agent] = missions[index % missions.length];
    secret.codes[agent] = codename(names, index);
  });
  for (const agent of agents) await briefAgent(space, secret, agent);
  await saveInfilSecret(space, secret);
  await saveInfilStanding(space, { dealt: today, alive: [...agents].sort(), tags: {}, winner: null });
  return done({ agents: agents.length });
}

/** A host records how an agent got knocked out: `agent` either completed their mission or was called out. */
export async function recordKnockout(space: Space, agent: string, how: "mission" | "callout") {
  if (!space.secret || space.infil?.winner) return fail("No game in progress");

  const secret = structuredClone(space.secret);

  if (!secret.chain.includes(agent) || secret.chain.length < 2) return fail("That agent isn't in the game");

  const target = targetOf(secret.chain, agent);
  /*
   * Completing a mission knocks out your target, and you take over their mission.
   * Being called out knocks you out, and your target gets the credit.
   */
  const [winner, out] = how === "mission" ? [agent, target] : [target, agent];

  if (how === "mission") secret.missions[agent] = secret.missions[target];

  await saveRecord(space, "missions", out, { out: true, codename: secret.codes[out] });
  await removeFromChain(space, secret, out);

  const tags = { ...space.infil?.tags };

  tags[winner] = (tags[winner] ?? 0) + 1;
  await publish(space, secret, tags);
  return done({ credit: winner, out });
}

/** Infiltration's item counts without one agent. */
function tagsWithout(space: Space, agent: string) {
  const { [agent]: _removed, ...tags } = space.infil?.tags ?? {};

  return tags;
}

/** Takes a removed player out of the game, whether or not it's still running. */
export async function removeAgent(space: Space, playerId: string) {
  const standing = space.infil ?? {};
  const inRunningGame = space.secret?.chain.includes(playerId) && !standing.winner;

  if (inRunningGame) {
    const secret = structuredClone(space.secret!);

    await removeFromChain(space, secret, playerId);
    delete secret.codes[playerId];
    await publish(space, secret, tagsWithout(space, playerId));
    return;
  }

  const alive = standing.alive ?? [];

  if (!standing.tags?.[playerId] && !alive.includes(playerId)) return;

  const tags = tagsWithout(space, playerId);

  await saveInfilStanding(space, { ...standing, tags, alive: alive.filter((id) => id !== playerId) });
}
