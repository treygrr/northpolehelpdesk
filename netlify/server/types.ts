/*
 * The records the server keeps, as stored in Blobs and sent to the page. A few stored field names are
 * short (a debate's q, a and b); they stay as they are so existing data keeps working.
 */

export const GAME_KEYS = ["debate", "memes", "tune", "wordle", "conn", "infil", "code", "ducks"] as const;

export type GameKey = (typeof GAME_KEYS)[number];

/** Which games a player has signed up for. */
export type GameChoices = Partial<Record<GameKey, boolean>>;

export interface Player {
  name: string;
  games: GameChoices;
  /** Sign-up time, in milliseconds. */
  at: number;
  /** The PIN is stored only as a salted hash. */
  salt: string;
  pin: string;
}

export interface FailedLogins {
  count: number;
  /** Logins are refused until this time, in milliseconds; 0 when not locked. */
  lockedUntil: number;
}

/* ---------- what a player has done ---------- */

export type DebateSide = "a" | "b";

export interface WordleRound {
  guesses: string[];
  won: boolean;
  done: boolean;
}

export interface ConnectionsRound {
  /** Indexes of the groups found so far. */
  found: number[];
  mistakes: number;
  /** Wrong guesses, each as its sorted words joined with "|", so the same one can't cost twice. */
  tried?: string[];
  done: boolean;
}

export interface TuneRound {
  tries: string[];
  correct: boolean;
}

export interface CodeProgress {
  tries: number;
  solvedAt?: number;
}

/** Everything one player has done. Daily games are keyed by date (YYYY-MM-DD). */
export interface Plays {
  debate?: Record<string, DebateSide>;
  wordle?: Record<string, WordleRound>;
  conn?: Record<string, ConnectionsRound>;
  tune?: Record<string, TuneRound>;
  code?: CodeProgress;
  /** The player whose meme got this player's vote. Others see an anonymous id or "hidden" instead. */
  memeVote?: string;
}

export interface Meme {
  src: string;
  caption: string;
  at: number;
}

export interface DuckClaim {
  /** The player who found the duckling. */
  id: string;
  at: number;
  gold: boolean;
}

/* ---------- Infiltration Protocol ---------- */

/** What one agent sees: their target and mission, or that they're out, or that they won. */
export type Mission =
  | { target: string; mission: string; codename?: string }
  | { out: true; codename?: string }
  | { won: true; codename?: string };

/** The part of the game everyone can see. */
export interface InfilStanding {
  /** The day missions were dealt. */
  dealt?: string;
  alive?: string[];
  /** Items taken, by agent. */
  tags?: Record<string, number>;
  winner?: string | null;
}

/** The part only hosts see. Each agent in the chain hunts the next one, and the last hunts the first. */
export interface InfilSecret {
  chain: string[];
  /** Mission text, by agent. */
  missions: Record<string, string>;
  /** Codename printed on each agent's token, by agent. */
  codes: Record<string, string>;
}

/* ---------- content the hosts set ---------- */

export interface Debate {
  q: string;
  /** The two sides' labels. */
  a: string;
  b: string;
}

export interface ConnectionsGroup {
  name: string;
  words: string[];
}

/** One day's puzzles. */
export interface Day {
  debate?: Debate;
  word?: string;
  conn?: ConnectionsGroup[];
}

export interface Tune {
  /** The clip players hear. */
  src: string;
  /** Where playback starts in src, in seconds: 0 for clips the server cut. */
  start: number;
  /** The whole song (hosts only), for tunes uploaded since the server started cutting clips. */
  song?: string;
  /** Where in the song the clip was cut, in seconds. */
  cutFrom?: number;
  hint: string;
  /** Accepted answers as the host typed them (hosts only). */
  answerText: string[];
  /** The same answers, normalized and hashed, so they can be checked without being sent. */
  answers: string[];
}

export interface Clue {
  text: string;
  /** Held back until this day. */
  on?: string;
}

export const REGULAR_DUCK = "d";

export const GOLDEN_DUCK = "g";

export type DuckKind = typeof REGULAR_DUCK | typeof GOLDEN_DUCK;

export interface Settings {
  start: string;
  end: string;
  voteOpen: string;
  voteClose: string;
  /** Set when a host ends the games early. */
  closed?: boolean;
  clues: Clue[];
  /** Hash of the Missing Christmas Code password. */
  codeHash?: string;
  /** Duckling codes, hashed, mapped to their kind. */
  ducks?: Record<string, DuckKind>;
  /** The same codes in plain text, for the host panel. */
  duckCodes?: { regular: string[]; golden: string[] };
  /** Marks the one-time date fix from the old API as done. */
  datesV2?: boolean;
}
