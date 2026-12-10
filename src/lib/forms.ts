import { reactive, watch } from "vue";

/**
 * A form that starts from saved data and reloads only when that saved data changes, so a live update
 * from another player never wipes what someone is typing.
 */
export function follow<T extends object>(source: () => unknown, fill: () => T): T {
  const form = reactive(fill()) as T;

  watch(
    () => JSON.stringify(source()),
    () => Object.assign(form, fill()),
  );
  return form;
}

/** Splits a textarea into its non-empty, trimmed lines. */
export const lines = (text: string) =>
  text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
