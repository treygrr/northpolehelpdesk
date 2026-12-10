/*
 * Christmas Meme Wars: one meme per player while submissions are open, then a vote for a favourite (not
 * your own). While people submit, each player sees only their own entry. While voting is open, memes go by
 * anonymous ids and nobody else's vote is shown. Names and votes are revealed once voting closes.
 */

import { keyedHash } from "../hash.ts";
import type { Settings } from "../types.ts";

export const MAX_IMAGE_BYTES = 3_000_000;

export const MAX_CAPTION_LENGTH = 140;

const IMAGE_TYPES = /^image\/(jpeg|png|webp|gif)$/;

export const isImageType = (type: string) => IMAGE_TYPES.test(type);

export type Phase = "submit" | "vote" | "done";

export function phase(settings: Settings, day: string): Phase {
  if (day < settings.voteOpen) return "submit";

  if (day <= settings.voteClose) return "vote";

  return "done";
}

/** The id a meme goes by while voting is open: it doesn't reveal whose meme it is. */
export const anonymousId = (ownerId: string) => `a${keyedHash(`meme:${ownerId}`).slice(0, 14)}`;

export const ownerOf = (ownerIds: string[], anonymous: string) =>
  ownerIds.find((ownerId) => anonymousId(ownerId) === anonymous) ?? null;

/** Who is looking at the memes, and in which phase. */
export interface Audience {
  isHost: boolean;
  /** The viewer's player id, if they're a signed-in player. */
  me: string | null;
  phase: Phase;
}

/** While people submit, players see only their own meme. */
export const canSee = ({ isHost, phase: current, me }: Audience, ownerId: string) =>
  isHost || current !== "submit" || ownerId === me;

/** The key a meme is listed under: anonymous for players while voting is open. */
export const keyFor = ({ isHost, phase: current }: Audience, ownerId: string) =>
  !isHost && current === "vote" ? anonymousId(ownerId) : ownerId;

/** A vote as this audience sees it: until voting closes, players see their own vote and others as "hidden". */
export function voteAsSeen(audience: Audience, voterId: string, votedFor: string) {
  if (audience.isHost || audience.phase === "done") return votedFor;

  return voterId === audience.me ? keyFor(audience, votedFor) : "hidden";
}
