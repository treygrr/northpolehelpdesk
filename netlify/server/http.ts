/* Request and response helpers shared by the routes. */

import type { Space } from "./data.ts";
import type { Viewer } from "./rules.ts";
import type { Player, Settings } from "./types.ts";

export const reply = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "cache-control": "no-store" } });

/** An error the page shows to the player as is. */
export const fail = (message: string, status = 400) => reply({ error: message }, status);

export const done = (extra: object = {}) => reply({ ok: true, ...extra });

/** Everything a route needs to handle a POST. */
export interface PostRequest {
  viewer: Viewer;
  space: Space;
  /** The JSON body, or empty for uploads. */
  body: Record<string, unknown>;
  /** The form, for uploads. */
  form: FormData | null;
  /** The game day for this viewer. */
  today: string;
  settings: Settings;
}

/** A POST from a signed-in player. */
export interface PlayerRequest extends PostRequest {
  playerId: string;
  player: Player;
}

export type Route<R extends PostRequest = PostRequest> = (request: R) => Promise<Response>;

/** Reads the body before the change is queued, since an upload can be slow. A bad body counts as empty. */
export async function readInput(request: Request): Promise<Pick<PostRequest, "body" | "form">> {
  const isUpload = (request.headers.get("content-type") || "").startsWith("multipart/form-data");

  try {
    if (isUpload) return { body: {}, form: await request.formData() };

    const body = await request.json();

    return { body: body && typeof body === "object" ? body : {}, form: null };
  } catch {
    return { body: {}, form: null };
  }
}

/** Gets the uploaded file, if the form has a non-empty one. */
export function uploadedFile(form: FormData | null): File | null {
  const file = form?.get("file");

  return file instanceof File && file.size > 0 ? file : null;
}
