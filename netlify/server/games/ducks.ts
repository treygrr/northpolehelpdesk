/*
 * Santa's Lost Ducklings: rubber ducks hidden around the office, each with a code. The first player to
 * enter a code claims that duckling: 1 point, or 5 for a golden one. Codes are kept as hashes, with the
 * plain text only in the host panel.
 */

import { keyedHash } from "../hash.ts";
import { asText, lines, normalizeCode } from "../input.ts";
import { GOLDEN_DUCK, REGULAR_DUCK, type DuckKind, type Settings } from "../types.ts";

export const MAX_GOLDEN = 20;

export const MAX_CODE_LENGTH = 40;

/** Case, spaces and dashes don't matter: "quack-01" and "QUACK01" are the same duckling. */
export const codeHash = (code: unknown) => keyedHash(`duck:${normalizeCode(code)}`);

/** Codes from the host panel, as a list or one per line. */
function cleanCodes(posted: unknown): string[] {
  const codes = Array.isArray(posted) ? posted.map(asText) : lines(posted);

  return codes.map((code) => code.trim().slice(0, MAX_CODE_LENGTH)).filter((code) => normalizeCode(code));
}

/** The settings for a new list of codes: hashed for checking, in plain text for the host panel. */
export function settingsFor(posted: Record<string, unknown>): Pick<Settings, "ducks" | "duckCodes"> {
  const regular = cleanCodes(posted.regular);
  const golden = cleanCodes(posted.golden).slice(0, MAX_GOLDEN);
  const ducks: Record<string, DuckKind> = {};

  for (const code of regular) ducks[codeHash(code)] = REGULAR_DUCK;
  for (const code of golden) ducks[codeHash(code)] = GOLDEN_DUCK;

  return { ducks, duckCodes: { regular, golden } };
}

/** How many ducklings there are to find, and how many of them are golden. */
export function totals(settings: Settings) {
  const kinds = Object.values(settings.ducks ?? {});

  return { duckTotal: kinds.length, goldTotal: kinds.filter((kind) => kind === GOLDEN_DUCK).length };
}
