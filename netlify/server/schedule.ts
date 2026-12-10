/*
 * When things happen: today's date in New York, and whether the games have started or ended.
 */

import { db } from "./data.ts";
import { SEED_SETTINGS } from "./seed.ts";
import type { Viewer } from "./auth.ts";
import type { Settings } from "./types.ts";

export const TIME_ZONE = "America/New_York";

/** Today in New York as YYYY-MM-DD, or NPD_FAKE_TODAY when it's set (local testing). */
export function realToday(): string {
  if (process.env.NPD_FAKE_TODAY) return process.env.NPD_FAKE_TODAY;

  const format = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });

  return format.format(new Date());
}

/** The day the games act as if it is for this viewer: the real day, or the one a host is testing. */
export const gameDay = (viewer: Viewer) => viewer.previewDay || realToday();

/** Saved settings, with defaults for anything never set. */
export const currentSettings = (): Settings => ({ ...SEED_SETTINGS, ...db.settings });

export const beforeStart = (settings: Settings, day: string) => day < settings.start;

export const gamesOver = (settings: Settings, day: string) => !!settings.closed || day > settings.end;
