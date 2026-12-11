/*
 * GET /api/media/<name>: meme images and tune clips, each only to the people who may see it. Answers are
 * private (browsers may cache them, the CDN may not), since who may see a file depends on who's asking.
 */

import { getSpace, readMedia } from "../data.ts";
import type { Viewer } from "../auth.ts";
import * as memes from "../games/memes.ts";
import * as tune from "../games/tune.ts";
import { gameDay } from "../schedule.ts";

/** Browsers must use the stored type, never guess one from the content. */
const SAFE_HEADERS = { "x-content-type-options": "nosniff" };

/** The whole song is for hosts; a day's clip for everyone once its day comes. */
function tuneFile(name: string, viewer: Viewer): string | null {
  const song = name.match(/^tune-song-(\d{4}-\d{2}-\d{2})$/);

  if (song) return viewer.isHost ? name : null;

  const clipDay = name.match(/^tune-(\d{4}-\d{2}-\d{2})$/)?.[1];

  if (!clipDay) return null;

  return viewer.isHost || tune.isReleased(clipDay, gameDay(viewer)) ? name : null;
}

/** The meme an anonymous id stands for, in the live games or in test mode. */
async function ownerOfVote(anonymous: string) {
  for (const isTest of [false, true]) {
    const owner = memes.ownerOf(Object.keys((await getSpace(isTest)).memes), anonymous);

    if (owner) return owner;
  }

  return null;
}

/**
 * Memes go by owner ("meme-<id>") or by anonymous id while voting ("vote-<id>"). An image needs the
 * signature from its address, which only people who may see it are given; hosts may open any.
 */
async function memeFile(name: string, viewer: Viewer, sig: string | null): Promise<string | null> {
  const owner = name.match(/^meme-([\w-]+)$/)?.[1];
  const anonymous = name.match(/^vote-([\w-]+)$/)?.[1];

  if (!owner && !anonymous) return null;

  if (!viewer.isHost && !memes.isSignedFor(name, sig)) return null;

  if (owner) return name;

  const ownerOfAnonymous = await ownerOfVote(anonymous!);

  return ownerOfAnonymous ? `meme-${ownerOfAnonymous}` : null;
}

export async function serveMedia(rawName: string, viewer: Viewer, sig: string | null): Promise<Response> {
  const name = rawName.replace(/[^a-zA-Z0-9._-]/g, "");
  const stored = tuneFile(name, viewer) ?? (await memeFile(name, viewer, sig));
  const file = stored ? await readMedia(stored) : null;

  if (!file) return new Response("Not found", { status: 404, headers: SAFE_HEADERS });

  return new Response(file.data, {
    headers: { "content-type": file.contentType, "cache-control": "private, max-age=300", ...SAFE_HEADERS },
  });
}
