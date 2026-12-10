/*
 * Reading what people post: every value from a request is untrusted until it passes through here.
 */

export const isDate = (value: unknown): value is string =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);

/** A posted value as text: numbers become text, anything else is empty. */
export const asText = (value: unknown) =>
  typeof value === "string" || typeof value === "number" ? String(value) : "";

/** A posted value as an object, or an empty one. */
export const asObject = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

/** A list of words, upper-cased. Anything that isn't a list gives none. */
export const upperWords = (list: unknown): string[] =>
  Array.isArray(list) ? list.map((word) => String(word).toUpperCase()) : [];

/** The non-empty, trimmed lines of a text box. */
export const lines = (text: unknown) =>
  asText(text)
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

/** A code as letters and digits only, upper-cased: "quack-01" and "QUACK 01" are the same code. */
export const normalizeCode = (value: unknown) =>
  String(value ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
