/*
 * Who is asking. Players and hosts carry signed tokens: "<kind>|<id>|<expiry>" in base64url, then a dot
 * and its keyed hash. A token can't be changed without the site's secret, and it expires on its own.
 */

import { createHash, scryptSync, timingSafeEqual } from "node:crypto";
import { keyedHash } from "./hash.ts";
import { isDate } from "./input.ts";

/** Who is asking: a player (or nobody), whether they're a host, and the day a host is testing, if any. */
export interface Viewer {
  playerId: string | null;
  isHost: boolean;
  isTest: boolean;
  previewDay: string | null;
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** The kind a token is for. Test players are separate from live ones, so a test login can't play for real. */
const KIND = { player: "u", testPlayer: "t", host: "h" } as const;

const sign = (payload: string) => `${Buffer.from(payload).toString("base64url")}.${keyedHash(payload)}`;

/** Compares two strings in constant time, so the answer can't be found by timing. */
function sameText(given: string, expected: string): boolean {
  const givenHash = createHash("sha256").update(given).digest();
  const expectedHash = createHash("sha256").update(expected).digest();

  return timingSafeEqual(givenHash, expectedHash);
}

/** The kind and id a token was issued for, or null if it's missing, forged or expired. */
function readToken(token: string | null | undefined): { kind: string; id: string } | null {
  const [encoded, signature] = String(token ?? "").split(".");

  if (!encoded || !signature) return null;

  const payload = Buffer.from(encoded, "base64url").toString();

  if (!sameText(signature, keyedHash(payload))) return null;

  const [kind, id, expires] = payload.split("|");

  if (!(Number(expires) >= Date.now())) return null;

  return { kind, id };
}

export const playerToken = (playerId: string, isTest: boolean) =>
  sign(`${isTest ? KIND.testPlayer : KIND.player}|${playerId}|${Date.now() + 60 * DAY_MS}`);

export const hostToken = () => sign(`${KIND.host}|host|${Date.now() + 7 * DAY_MS}`);

export const hashPin = (pin: string, salt: string) => scryptSync(pin, salt, 32).toString("hex");

/** Whether the password is the host password. Null when no host password is configured. */
export function isHostPassword(password: string): boolean | null {
  const expected = process.env.HOST_PASSWORD;

  if (!expected) return null;

  return sameText(password, expected);
}

/** Works out who is asking from their tokens. Only hosts can act as if it's another day (test mode). */
export function viewerFrom(tokens: {
  player: string | null | undefined;
  host: string | null | undefined;
  previewDay: string | null | undefined;
}): Viewer {
  const isHost = readToken(tokens.host)?.kind === KIND.host;
  const isTest = isHost && isDate(tokens.previewDay);
  const player = readToken(tokens.player);
  const expectedKind = isTest ? KIND.testPlayer : KIND.player;

  return {
    playerId: player?.kind === expectedKind ? player.id : null,
    isHost,
    isTest,
    previewDay: isTest ? (tokens.previewDay as string) : null,
  };
}

/** The viewer for an HTTP request, from its Authorization, X-Host and X-Preview-Date headers. */
export const viewerFromHeaders = (headers: Headers) =>
  viewerFrom({
    player: (headers.get("authorization") || "").replace(/^Bearer /, ""),
    host: headers.get("x-host"),
    previewDay: headers.get("x-preview-date"),
  });
