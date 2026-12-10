/*
 * The Festive Infiltration Protocol. Agents form a secret chain: each hunts the next, the last hunts the
 * first. Completing your mission takes your target's item: they're out, and you take over their target
 * and mission. If your target calls you out first, you're out and they take your item. Whoever hunted the
 * agent who's out now hunts that agent's target. Last agent standing wins.
 *
 * Points: 3 per item taken; 10 for the last agent standing, or 3 each if several are left at the end.
 * Everything here is pure: routes/infiltration.ts saves the results.
 */

import { randomBytes } from "node:crypto";
import type { InfilSecret, InfilStanding, Mission } from "../types.ts";

export const MIN_AGENTS = 3;

export const MISSIONS = [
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
export const CODENAMES = [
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

function shuffled<T>(items: readonly T[]): T[] {
  const result = [...items];

  for (let i = result.length - 1; i > 0; i--) {
    const swapWith = randomBytes(4).readUInt32BE() % (i + 1);

    [result[i], result[swapWith]] = [result[swapWith], result[i]];
  }

  return result;
}

/** The agent this one is hunting. */
export const targetOf = (chain: string[], agent: string) => chain[(chain.indexOf(agent) + 1) % chain.length];

/** The agent hunting this one. */
export const hunterOf = (chain: string[], agent: string) =>
  chain[(chain.indexOf(agent) - 1 + chain.length) % chain.length];

/** With more agents than tokens, codenames repeat with a number: "Snow Server 2". */
function codename(shuffledNames: string[], index: number) {
  const name = shuffledNames[index % shuffledNames.length];
  const round = Math.floor(index / shuffledNames.length);

  return round === 0 ? name : `${name} ${round + 1}`;
}

/** A new game: the agents in a random chain, each with a random mission and codename. */
export function deal(agentIds: string[]): InfilSecret {
  const chain = shuffled(agentIds);
  const missions = shuffled(MISSIONS);
  const names = shuffled(CODENAMES);
  const secret: InfilSecret = { chain, missions: {}, codes: {} };

  chain.forEach((agent, index) => {
    secret.missions[agent] = missions[index % missions.length];
    secret.codes[agent] = codename(names, index);
  });

  return secret;
}

/** What an agent is told: their target and mission, or that they've won. */
export function briefing({ chain, missions, codes }: InfilSecret, agent: string): Mission {
  if (chain.length === 1) return { won: true, codename: codes[agent] };

  return { target: targetOf(chain, agent), mission: missions[agent], codename: codes[agent] };
}

/** The chain without one agent. Returns who hunted them, since that agent now has a new target. */
export function withoutAgent(secret: InfilSecret, agent: string) {
  const { [agent]: _theirMission, ...missions } = secret.missions;
  const chain = secret.chain.filter((id) => id !== agent);

  return { secret: { ...secret, chain, missions }, hunter: hunterOf(secret.chain, agent) };
}

/**
 * The game after a host records how an agent fared. "mission": they completed it, so their target is out
 * and they take over their target's mission. "callout": their target caught them, so they're out.
 */
export function knockout(secret: InfilSecret, agent: string, how: "mission" | "callout") {
  const target = targetOf(secret.chain, agent);
  const [credit, out] = how === "mission" ? [agent, target] : [target, agent];
  const missions =
    how === "mission" ? { ...secret.missions, [agent]: secret.missions[target] } : secret.missions;

  return { ...withoutAgent({ ...secret, missions }, out), credit, out };
}

/** The public standing for a chain: who's left, items taken, and the winner once one agent is left. */
export function standing(previous: InfilStanding | null, chain: string[], tags: Record<string, number>) {
  const alive = [...chain].sort();

  return { ...previous, alive, tags, winner: alive.length === 1 ? alive[0] : null };
}

/** Item counts with one more for an agent. */
export const withTag = (tags: Record<string, number> = {}, agent: string) => ({
  ...tags,
  [agent]: (tags[agent] ?? 0) + 1,
});

/** Item counts without an agent (a removed player). */
export function withoutTags(tags: Record<string, number> = {}, agent: string) {
  const { [agent]: _removed, ...rest } = tags;

  return rest;
}
