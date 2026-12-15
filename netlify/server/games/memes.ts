/*
 * Christmas Meme Wars: one meme per player while submissions are open, then a vote for a favourite (not
 * your own). While people submit, each player sees only their own entry. While voting is open, memes go by
 * anonymous ids and nobody else's vote is shown. Names and votes are revealed once voting closes.
 */

import { keyedHash } from "../hash.ts";
import type { Meme, Settings } from "../types.ts";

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

/*
 * Meme images are shown with <img>, which can't send login headers. So the server signs each image address
 * it hands out, and only hands one to people who may see that meme: a valid signature is the permission.
 */
const signature = (name: string) => keyedHash(`media:${name}`).slice(0, 22);

const signedSrc = (name: string, version?: number) =>
  `/api/media/${name}?${version ? `v=${version}&` : ""}sig=${signature(name)}`;

export const isSignedFor = (name: string, sig: string | null) => sig === signature(name);

/** While voting is open, players know memes only by their anonymous ids. */
const isAnonymous = ({ isHost, phase: current }: Audience) => !isHost && current === "vote";

/** The key a meme is listed under: anonymous for players while voting is open. */
export const keyFor = (audience: Audience, ownerId: string) =>
  isAnonymous(audience) ? anonymousId(ownerId) : ownerId;

/**
 * A meme as this audience sees it. While voting is open, players get its image by its anonymous id and
 * no upload time, so nothing in it points to whose it is.
 */
export function asSeen(audience: Audience, ownerId: string, meme: Meme) {
  const mine = ownerId === audience.me ? { mine: true } : {};

  if (!isAnonymous(audience)) {
    return { src: signedSrc(`meme-${ownerId}`, meme.at), caption: meme.caption, at: meme.at, ...mine };
  }

  return { src: signedSrc(`vote-${anonymousId(ownerId)}`), caption: meme.caption, ...mine };
}

/**
 * Whose meme a vote is for, from the key the voter's page lists it under (see keyFor): hosts' pages use the
 * owner's id, players' the anonymous one. A player's vote by owner id is refused, since accepting it would
 * reveal who entered.
 */
export const votedOwner = (isHost: boolean, ownerIds: string[], key: string) =>
  isHost && ownerIds.includes(key) ? key : ownerOf(ownerIds, key);

/** A vote as this audience sees it: until voting closes, players see their own vote and others as "hidden". */
export function voteAsSeen(audience: Audience, voterId: string, votedFor: string) {
  if (audience.isHost || audience.phase === "done") return votedFor;

  return voterId === audience.me ? keyFor(audience, votedFor) : "hidden";
}
