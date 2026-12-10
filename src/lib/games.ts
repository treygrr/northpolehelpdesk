export type GameKey = "debate" | "memes" | "tune" | "wordle" | "conn" | "infil" | "code" | "ducks";

export interface Game {
  k: GameKey;
  r: string;
  n: string;
  d: string;
}

export const GAMES: Game[] = [
  {
    k: "debate",
    r: "debate",
    n: "Christmas Debate",
    d: "A new hot take every day. Put your name on a side.",
  },
  { k: "memes", r: "memes", n: "Christmas Meme Wars", d: "Submit one meme. Anonymous voting Dec 15 and 16." },
  { k: "tune", r: "tune", n: "Name That Christmas Tune", d: "A 3 second clip each day. Three guesses." },
  { k: "wordle", r: "wordle", n: "Christmas Wordle", d: "A daily festive word in six tries." },
  { k: "conn", r: "connections", n: "Christmas Connections", d: "Sort 16 words into 4 holiday groups." },
  {
    k: "infil",
    r: "infiltration",
    n: "Festive Infiltration Protocol",
    d: "A secret target and mission. Last agent standing wins.",
  },
  {
    k: "code",
    r: "code",
    n: "Missing Christmas Code",
    d: "Solve riddles and office clues to find the password.",
  },
  {
    k: "ducks",
    r: "ducks",
    n: "Santa's Lost Ducklings",
    d: "Santa lost his tiny ducklings around the office. Find them, enter their codes and turn them in to Lexi.",
  },
];

/** One-line scoring summary per game, for the leaderboard's "How points work". */
export const POINTS: Record<GameKey, string> = {
  debate: "1 per daily vote",
  memes: "2 for entering, 1 for voting; winners get 10, 6 and 3",
  tune: "3, 2 or 1 depending on the try",
  wordle: "6 for a first-try solve down to 1 on the sixth",
  conn: "1 per group, plus 1 for a perfect game",
  infil:
    "3 per item you take; 10 for the last agent standing, or 3 each if several are still standing at the end",
  code: "15, 10 and 8 for the first three, then 5",
  ducks: "1 per duckling, 5 for each golden duckling",
};

export const ROUTES = ["board", "join", "mygames", "host", ...GAMES.map((g) => g.r)];

export const HOW: Record<GameKey, { when: string; pts: string; steps: string[] }> = {
  debate: {
    when: "A new question every weekday morning, December 14 to 17.",
    pts: "1 point for each day you vote.",
    steps: [
      'Open the Debate tab and read the day\'s question, like "Is Die Hard a Christmas movie?"',
      'Press "Sign my name here" on the side you agree with. Your name appears on that side for everyone to see.',
      "Changed your mind? Switch sides any time before midnight.",
      "Come back tomorrow for a new question. Past debates and their final tallies are listed at the bottom.",
    ],
  },
  memes: {
    when: "Submit on December 14. Vote December 15 and 16. Winners revealed December 17.",
    pts: "2 points for entering, 1 for voting, and 10, 6 or 3 more for finishing 1st, 2nd or 3rd.",
    steps: [
      "Make or find a Christmas or IT meme. Keep it office friendly.",
      "Upload one image with an optional caption. You can replace or remove it until voting opens.",
      "When voting opens, every meme is shown with no names attached. Vote for your favorite. You can't vote for your own, and you can change your vote until voting closes.",
      "After voting closes, the vote counts appear and the names behind the top three are revealed.",
    ],
  },
  tune: {
    when: "A new clip every weekday, December 14 to 17.",
    pts: "3 points on your first guess, 2 on your second, 1 on your third.",
    steps: [
      "Press Play to hear 3 seconds of a Christmas song. Replay it as many times as you like.",
      "Type the song title and press Guess.",
      'You get three guesses a day. Capitals, punctuation and a leading "The" don\'t matter.',
      "Headphones recommended if you sit near the people you're competing with.",
    ],
  },
  wordle: {
    when: "A new word every weekday, December 14 to 17.",
    pts: "6 points for a first-try solve, down to 1 point on the sixth try.",
    steps: [
      "Guess the hidden Christmas word. Type with your keyboard or tap the on-screen keys, then press Enter.",
      "Green means the right letter in the right spot. Gold means the letter is in the word but somewhere else. Grey means it isn't in the word.",
      "Use the clues to narrow it down. You have six tries.",
      "Everyone gets the same word each day, so no spoilers in the break room.",
    ],
  },
  conn: {
    when: "A new puzzle every weekday, December 14 to 17.",
    pts: "1 point for each group you find, plus 1 bonus point for a perfect game with no mistakes.",
    steps: [
      "You get 16 words that hide four groups of four. Each group shares a connection, usually Christmas, sometimes IT.",
      "Tap four words you think belong together and press Submit.",
      'A correct group locks in with its category name. A wrong guess costs one of your four mistakes. "One away" means three of your four are right.',
      "Watch for red herrings: some words seem to fit more than one group. Four mistakes ends the game and reveals the answers.",
    ],
  },
  infil: {
    when: "Missions are dealt on December 14 and the game runs through December 17, or until one agent is left. Opt in before missions are dealt; sign-ups close once they are.",
    pts: "3 points for every item you take, by completing your mission or by catching the agent hunting you. The last agent standing gets 10 more. If several agents still have their item when the games end, each of them gets 3 more instead.",
    steps: [
      "When missions are dealt you're given a random agent ID, like Reboot Rudolph or Mouse-tletoe, and the matching token from the host. Guard it: it's your life in the game.",
      'Open the Infiltration tab to read your secret dossier: a target coworker and a Christmas mission, like getting them to say "reindeer" or hum a carol.',
      "Complete the mission without your target catching on. When you do, your target hands you their item as proof. Tell the host so they can record it.",
      "You take over your target's mission and their target, and keep hunting.",
      "Watch your back. If you work out who is hunting you, call them out: they hand you their item and they're out. Tell the host so they can record it.",
      "If someone completes their mission on you first, you're out: hand them your item, and your target becomes theirs. The last agent still holding their item wins.",
    ],
  },
  code: {
    when: "Riddles and clues appear from December 14, and some may be released on later days. The hunt ends December 17.",
    pts: "15 points for the first person to crack it, 10 for second, 8 for third and 5 for everyone after.",
    steps: [
      "Read the riddles on the Code tab and hunt for the clues hidden around the office.",
      "Each clue gives you part of a secret Christmas password. Piece them together.",
      "Enter your answer on the Code tab. Capitals and spaces don't matter, and you can guess as often as you like.",
      "Leave clues where you find them so everyone gets a fair shot.",
    ],
  },
  ducks: {
    when: "The ducklings are hidden from December 14 to 17.",
    pts: "1 point per duckling and 5 for each of Santa's golden ducklings.",
    steps: [
      "Santa's tiny plastic ducklings are hiding around the office. Each one has a code written on it.",
      "When you find one, enter its code on the Ducklings tab to claim it.",
      "Then turn the duckling in to Lexi. Only the first person to enter each code gets the points.",
      "A few golden ducklings are hidden too. Each one is worth 5 points.",
    ],
  },
};
