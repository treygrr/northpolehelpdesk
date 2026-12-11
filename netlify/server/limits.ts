/*
 * Slows down guessing, so a script can't try every duckling code or a word list of passwords. Counted in
 * memory: a restart clears the counts, which is fine for limits measured in minutes.
 */

const MINUTE_MS = 60_000;

export class WrongGuessLimit {
  readonly #max: number;
  readonly #windowMs: number;
  readonly #wrong = new Map<string, number[]>();

  /** Allows `max` wrong guesses per player in any `minutes`-long stretch. */
  constructor(max: number, minutes: number) {
    this.#max = max;
    this.#windowMs = minutes * MINUTE_MS;
  }

  #recent(key: string) {
    const since = Date.now() - this.#windowMs;
    const times = (this.#wrong.get(key) ?? []).filter((time) => time > since);

    this.#wrong.set(key, times);

    return times;
  }

  /** Whole minutes until this player may guess again, or 0 if they may now. */
  minutesToWait(key: string): number {
    const times = this.#recent(key);

    if (times.length < this.#max) return 0;

    return Math.ceil((times[0] + this.#windowMs - Date.now()) / MINUTE_MS);
  }

  recordWrong(key: string) {
    this.#wrong.set(key, [...this.#recent(key), Date.now()]);
  }
}

/** The message for a player who has to wait. */
export const waitMessage = (minutes: number) =>
  `Too many wrong guesses. Try again in ${minutes === 1 ? "a minute" : `${minutes} minutes`}.`;
