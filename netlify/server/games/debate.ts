/*
 * Christmas Debate: one question a day with two sides. Players pick a side and can change it until the
 * day ends. Each day voted in is worth 1 point.
 */

import type { DebateSide } from "../types.ts";

export const isSide = (value: unknown): value is DebateSide => value === "a" || value === "b";
