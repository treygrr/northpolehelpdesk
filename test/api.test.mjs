/*
 * Runs the real server (netlify/server/index.ts) against in-memory fakes of Blobs and Netlify Server.
 * `npm test`. The tests share one store and run in order, like a short game.
 */

import { test, before } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";

const here = (p) => fileURLToPath(new URL(p, import.meta.url));

process.env.NPD_FAKE_TODAY = "2026-12-14";
process.env.HOST_PASSWORD = "test-host";

let handler, calls;

before(async () => {
  const out = here("./.build/server.mjs");

  await build({
    entryPoints: [here("../netlify/server/index.ts")],
    bundle: true,
    platform: "node",
    format: "esm",
    outfile: out,
    logLevel: "warning",
    // The MP3 decoder's worker helper is CommonJS and requires Node built-ins (Netlify's bundler handles it).
    banner: {
      js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);',
    },
    alias: { "@netlify/blobs": here("./blobs-mock.mjs"), "@netlify/server": here("./server-mock.mjs") },
  });
  handler = (await import(`${out}?${Date.now()}`)).default;
  calls = (await import(here("./blobs-mock.mjs"))).calls;
});

const ctx = { deploy: { context: "production" } };

async function call(path, { body, headers = {}, form } = {}) {
  const init = { method: body || form ? "POST" : "GET", headers: { ...headers } };

  if (form) init.body = form;
  else if (body) {
    init.headers["content-type"] = "application/json";
    init.body = JSON.stringify(body);
  }

  const r = await handler(new Request(`http://local/api/${path}`, init), ctx);

  return { status: r.status, headers: r.headers, data: await r.json().catch(() => null) };
}

const as = (token) => ({ authorization: `Bearer ${token}` });
const settle = () => new Promise((r) => setTimeout(r, 120)); // pushes are batched for 50 ms

async function socket(hello) {
  await handler(new Request("http://local/api/ws", { headers: { upgrade: "websocket" } }), ctx);

  const s = globalThis.__sockets.at(-1);

  await s.say({ t: "hello", ...hello });
  return s;
}

const idOf = (state, nm) => Object.keys(state.players).find((id) => state.players[id].name === nm);
const T = {};

test("sign up, log in, wrong PIN, host login", async () => {
  for (const name of ["Ann", "Bob", "Cy"]) {
    const r = await call("signup", {
      body: { name, pin: "1234", games: { wordle: true, conn: true, memes: true, debate: true } },
    });

    assert.equal(r.status, 200);
    T[name] = r.data.token;
  }

  assert.equal(
    (await call("signup", { body: { name: "ann", pin: "1111" } })).status,
    400,
    "names are unique ignoring case",
  );
  assert.equal((await call("login", { body: { name: "bob", pin: "1234" } })).status, 200);
  assert.equal((await call("login", { body: { name: "Bob", pin: "9999" } })).status, 401);
  T.host = (await call("host/login", { body: { password: "test-host" } })).data.hostToken;
  assert.ok(T.host);
});

test("a socket gets its own state, and a push when someone plays", async () => {
  T.annWs = await socket({ token: T.Ann });
  T.bobWs = await socket({ token: T.Bob });
  assert.equal(T.bobWs.last().players[T.bobWs.last().me].name, "Bob");

  const before = T.bobWs.sent.length;

  await call("play", { body: { debate: "a" }, headers: as(T.Ann) });
  await settle();
  assert.equal(T.bobWs.sent.length, before + 1, "Bob was told");
  assert.equal(T.bobWs.last().plays[idOf(T.bobWs.last(), "Ann")].debate["2026-12-14"], "a");
});

test("a change nobody can see sends nothing", async () => {
  const n = T.bobWs.sent.length;

  await call("login", { body: { name: "Cy", pin: "0000" } }); // failed login: not part of anyone's state
  await settle();
  assert.equal(T.bobWs.sent.length, n);
});

test("Wordle: colours from the server, word only once finished, never to others", async () => {
  let r = await call("play", { body: { wordle: { guess: "CAROB" } }, headers: as(T.Ann) });

  assert.deepEqual(r.data.day.marks, [["g", "g", "g", "g", "x"]]);
  assert.equal(r.data.day.word, undefined);
  r = await call("play", { body: { wordle: { guess: "CAROL" } }, headers: as(T.Ann) });
  assert.equal(r.data.day.word, "CAROL");
  await settle();
  assert.equal(T.annWs.last().days["2026-12-14"].word, "CAROL", "Ann's push includes the word");

  const bob = T.bobWs.last();

  assert.ok(!JSON.stringify(bob).includes("CAROL"), "the word leaked to Bob");
  assert.deepEqual(bob.plays[idOf(bob, "Ann")].wordle["2026-12-14"].guesses, ["", ""]);
});

test("Connections: only found groups are shown", async () => {
  const r = await call("play", {
    body: { conn: { words: ["DASHER", "COMET", "CUPID", "BLITZEN"] } },
    headers: as(T.Ann),
  });

  assert.equal(r.data.result, "hit");
  assert.deepEqual(
    r.data.day.conn.map((g) => g.name),
    ["Santa's reindeer", null, null, null],
  );
  assert.equal(r.data.day.connLeft.length, 12);
  await settle();
  assert.ok(!JSON.stringify(T.bobWs.last()).includes("Santa's reindeer"));
});

test("memes: hidden while submitting, anonymous while voting, named after", async () => {
  for (const who of ["Ann", "Bob"]) {
    const form = new FormData();

    form.append("file", new File([new Uint8Array([137, 80, 78, 71])], "m.png", { type: "image/png" }));
    form.append("caption", `${who}'s meme`);
    assert.equal((await call("meme", { form, headers: as(T[who]) })).status, 200);
  }

  let bob = (await call("state", { headers: as(T.Bob) })).data;

  assert.deepEqual(
    Object.values(bob.memes).map((m) => m.caption),
    ["Bob's meme"],
    "Bob sees only his own entry",
  );
  assert.equal(bob.cfg.memeCount, 2);

  // An <img> sends no login headers: the signed address alone must load your own meme.
  assert.equal((await call(Object.values(bob.memes)[0].src.slice("/api/".length))).status, 200);

  process.env.NPD_FAKE_TODAY = "2026-12-15"; // voting
  bob = (await call("state", { headers: as(T.Bob) })).data;

  const keys = Object.keys(bob.memes);

  assert.equal(keys.length, 2);
  assert.ok(
    keys.every((k) => !bob.players[k]),
    "meme keys must not be player ids",
  );

  const annsMeme = keys.find((k) => !bob.memes[k].mine);
  const ids = Object.keys(bob.players);

  for (const meme of Object.values(bob.memes)) {
    assert.ok(
      !ids.some((id) => meme.src.includes(id)) && !("at" in meme),
      "an image address names its owner",
    );
  }

  const byOwner = await call(`media/meme-${idOf(bob, "Ann")}`);

  assert.equal(byOwner.status, 404, "Bob can't open Ann's meme by her id while voting");
  assert.equal(byOwner.headers.get("x-content-type-options"), "nosniff");

  const byVote = await call(bob.memes[annsMeme].src.slice("/api/".length));

  assert.equal(byVote.status, 200);
  assert.match(byVote.headers.get("cache-control"), /private/);

  assert.equal(
    (await call("play", { body: { memeVote: keys.find((k) => bob.memes[k].mine) }, headers: as(T.Bob) }))
      .status,
    400,
    "no voting for yourself",
  );
  assert.equal((await call("play", { body: { memeVote: annsMeme }, headers: as(T.Bob) })).status, 200);

  const cy = (await call("state", { headers: as(T.Cy) })).data;

  assert.equal(cy.plays[idOf(cy, "Bob")].memeVote, "hidden", "who Bob voted for is secret");

  process.env.NPD_FAKE_TODAY = "2026-12-17"; // results

  const after = (await call("state", { headers: as(T.Cy) })).data;

  assert.equal(after.plays[idOf(after, "Bob")].memeVote, idOf(after, "Ann"));

  const annsAfter = after.memes[idOf(after, "Ann")].src;

  assert.equal((await call(annsAfter.slice("/api/".length))).status, 200, "names are out");
  process.env.NPD_FAKE_TODAY = "2026-12-14";
});

test("meme votes count from a host's tab and in test mode, but players can't vote by owner id", async () => {
  process.env.NPD_FAKE_TODAY = "2026-12-15";

  const annVotesForBob = async (headers) => {
    const before = (await call("state", { headers })).data;
    const bobsMeme = Object.keys(before.memes).find((key) => before.memes[key].caption === "Bob's meme");
    const voted = await call("play", { body: { memeVote: bobsMeme }, headers });
    const after = (await call("state", { headers })).data;

    assert.equal(voted.status, 200, voted.data.error);
    assert.equal(after.plays[after.me].memeVote, bobsMeme, "the page marks the vote");
  };

  await annVotesForBob(as(T.Ann));
  await annVotesForBob({ ...as(T.Ann), ...asHost() });

  const bobsId = idOf((await call("state", { headers: as(T.Ann) })).data, "Bob");
  const byOwner = await call("play", { body: { memeVote: bobsId }, headers: as(T.Ann) });

  assert.equal(byOwner.status, 400, "a player can't probe who entered");

  const testDay = (day) => ({ ...asHost(), "x-preview-date": day });
  const tokens = {};

  for (const who of ["Ann", "Bob"]) {
    const body = { name: `${who} Test`, pin: "1234", games: { memes: true } };
    const form = new FormData();

    tokens[who] = (await call("signup", { body, headers: testDay("2026-12-14") })).data.token;
    form.append("file", new File([new Uint8Array([137, 80, 78, 71])], "m.png", { type: "image/png" }));
    form.append("caption", `${who}'s meme`);
    await call("meme", { form, headers: { ...as(tokens[who]), ...testDay("2026-12-14") } });
  }

  await annVotesForBob({ ...as(tokens.Ann), ...testDay("2026-12-15") });
  await call("host/test-reset", { body: {}, headers: testDay("2026-12-14") });
  process.env.NPD_FAKE_TODAY = "2026-12-14";
});

test("hosts still see everything", async () => {
  const { data } = await call("state", { headers: { "x-host": T.host } });

  assert.equal(data.days["2026-12-14"].word, "CAROL");
  assert.ok("2026-12-15" in data.days);
  assert.equal(Object.keys(data.memes).length, 2);
});

test("writes reach Blobs, so a restart keeps them", async () => {
  const db = globalThis.__blobDb;
  const ann = [...db.keys()].find((k) => k.startsWith("p/") && JSON.parse(db.get(k).d).name === "Ann");

  assert.ok(ann, "Ann's player record is stored");
  assert.ok(db.has(`y/${ann.slice(2)}`), "Ann's plays are stored");
  assert.ok(calls.n > 0);
});

const asHost = () => ({ "x-host": T.host });
const tokenFor = (state, id) => T[state.players[id].name];

test("Infiltration: deal, a completed mission, a call-out, a winner", async () => {
  for (const name of ["Ann", "Bob", "Cy"]) {
    const update = await call("me", { body: { games: { infil: true, wordle: true } }, headers: as(T[name]) });

    assert.equal(update.status, 200);
  }

  assert.equal((await call("host/deal", { body: {}, headers: asHost() })).data.agents, 3);

  const dealt = (await call("state", { headers: asHost() })).data;
  const [first, second, third] = dealt.secret.chain;
  const missionOf = async (id) => (await call("state", { headers: as(tokenFor(dealt, id)) })).data.mission;

  assert.equal((await missionOf(first)).target, second, "each agent hunts the next in the chain");
  assert.ok(dealt.secret.codes[first], "every agent gets a codename");

  // first completes their mission on second: second is out, first takes over second's target and mission.
  const tagged = await call("host/tag", { body: { agent: first }, headers: asHost() });

  assert.deepEqual([tagged.data.credit, tagged.data.out], [first, second]);
  assert.equal((await missionOf(second)).out, true);

  const takeover = await missionOf(first);

  assert.equal(takeover.target, third);
  assert.equal(takeover.mission, dealt.secret.missions[second]);

  // third is caught by their target (first): third is out and first wins.
  await call("host/callout", { body: { agent: third }, headers: asHost() });

  const after = (await call("state", { headers: asHost() })).data;

  assert.equal(after.infil.winner, first);
  assert.equal(after.infil.tags[first], 2);
  assert.equal((await missionOf(first)).won, true);
  assert.equal((await call("host/tag", { body: { agent: first }, headers: asHost() })).status, 400);

  // Nobody joins once missions are dealt.
  const late = await call("signup", { body: { name: "Dee", pin: "1234", games: { infil: true } } });
  const withDee = (await call("state", { headers: asHost() })).data;

  assert.equal(withDee.players[late.data.id].games.infil, false);
  assert.equal(
    (await call("host/remove-player", { body: { id: late.data.id }, headers: asHost() })).status,
    200,
  );
  assert.ok(!(await call("state", { headers: asHost() })).data.players[late.data.id]);
});

test("ducklings, the code game and clues", async () => {
  const saved = await call("host/settings", {
    body: {
      ducks: { regular: ["quack-01"], golden: ["GOLD 1"] },
      password: "Snow Globe",
      clues: [{ text: "Out now" }, { text: "Not yet", on: "2026-12-16" }],
    },
    headers: asHost(),
  });

  assert.equal(saved.status, 200);
  assert.equal(
    (await call("duck-claim", { body: { code: "QUACK01" }, headers: as(T.Ann) })).data.gold,
    false,
  );

  const taken = await call("duck-claim", { body: { code: "quack-01" }, headers: as(T.Bob) });

  assert.equal(taken.data.error, "Another hunter got that duckling first");
  assert.equal((await call("duck-claim", { body: { code: "gold-1" }, headers: as(T.Bob) })).data.gold, true);

  assert.equal(
    (await call("code-guess", { body: { guess: "wrong" }, headers: as(T.Bob) })).data.correct,
    false,
  );

  const solved = await call("code-guess", { body: { guess: "snowglobe" }, headers: as(T.Bob) });

  assert.equal(solved.data.correct, true);
  assert.equal(solved.data.plays.code.tries, 2);

  const cy = (await call("state", { headers: as(T.Cy) })).data;

  assert.deepEqual(
    cy.cfg.clues.map((clue) => clue.text),
    ["Out now"],
    "clues wait for their day",
  );
  assert.deepEqual([cy.cfg.duckTotal, cy.cfg.goldTotal, cy.cfg.duckCodes], [2, 1, undefined]);
  assert.ok(!JSON.stringify(cy).includes("QUACK"), "duckling codes stay with the hosts");
});

/** A mono 16-bit WAV's length, and the pitch of its first second (the fixture rises 100 Hz each second). */
function wavInfo(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset);
  const rate = view.getUint32(24, true);
  const samples = Array.from({ length: (bytes.length - 44) / 2 }, (_, i) => view.getInt16(44 + i * 2, true));
  const firstSecond = samples.slice(rate * 0.1, rate * 0.9);
  const crossings = firstSecond.filter((sample, i) => i > 0 && sample < 0 !== firstSecond[i - 1] < 0).length;

  return { seconds: samples.length / rate, hertz: Math.round(crossings / 2 / 0.8 / 100) * 100 };
}

async function clipOf(date) {
  const { tunes } = (await call("state", { headers: asHost() })).data;
  const response = await handler(new Request(`http://local${tunes[date].src}`, { headers: asHost() }), ctx);

  return { tune: tunes[date], ...wavInfo(new Uint8Array(await response.arrayBuffer())) };
}

test("Name That Tune: the server cuts the clip, and answers stay on the server", async () => {
  const form = new FormData();

  form.append(
    "file",
    new File([readFileSync(here("./fixtures/steps.mp3"))], "steps.mp3", { type: "audio/mpeg" }),
  );
  form.append("date", "2026-12-14");
  form.append("start", "4");
  form.append("answers", "Jingle Bell Rock\n");
  assert.equal((await call("host/tune", { form, headers: asHost() })).status, 200);

  let clip = await clipOf("2026-12-14");

  assert.deepEqual([clip.seconds, clip.hertz, clip.tune.start, clip.tune.cutFrom], [3, 600, 0, 4]);

  const moved = new FormData();

  moved.append("date", "2026-12-14");
  moved.append("start", "7");
  assert.equal((await call("host/tune", { form: moved, headers: asHost() })).status, 200);
  clip = await clipOf("2026-12-14");
  assert.deepEqual([clip.seconds, clip.hertz], [3, 900], "moving the start cuts again from the saved song");

  const right = await call("tune-guess", { body: { guess: "jingle-bell ROCK!" }, headers: as(T.Ann) });

  assert.equal(right.data.plays.tune["2026-12-14"].correct, true);

  for (const guess of ["Silent Night", "Let It Snow", "Frosty"]) {
    await call("tune-guess", { body: { guess }, headers: as(T.Bob) });
  }

  assert.equal(
    (await call("tune-guess", { body: { guess: "Jingle Bell Rock" }, headers: as(T.Bob) })).status,
    400,
  );

  const cy = (await call("state", { headers: as(T.Cy) })).data;

  assert.deepEqual(
    Object.keys(cy.tunes["2026-12-14"]).sort(),
    ["hint", "src", "start"],
    "no answers or song",
  );
  assert.deepEqual((await call("state", { headers: asHost() })).data.tunes["2026-12-14"].answers, [
    "Jingle Bell Rock",
  ]);
  assert.equal((await call(clip.tune.src.slice("/api/".length))).status, 200, "today's clip is out");
  assert.equal((await call(clip.tune.song.slice("/api/".length))).status, 404, "the song is for hosts");
});

test("wrong duckling codes and passwords are limited", async () => {
  for (let i = 0; i < 5; i++) await call("duck-claim", { body: { code: `GUESS-${i}` }, headers: as(T.Cy) });

  const ducks = await call("duck-claim", { body: { code: "GUESS-6" }, headers: as(T.Cy) });

  assert.equal(ducks.status, 429);
  assert.match(ducks.data.error, /Try again in 10 minutes/);

  for (let i = 0; i < 10; i++) await call("code-guess", { body: { guess: `wrong ${i}` }, headers: as(T.Cy) });

  assert.equal((await call("code-guess", { body: { guess: "snowglobe" }, headers: as(T.Cy) })).status, 429);
  assert.equal(
    (await call("code-guess", { body: { guess: "wrong" }, headers: as(T.Ann) })).status,
    200,
    "others can still guess",
  );
});

test("test mode keeps its players apart from the live games", async () => {
  const testing = { ...asHost(), "x-preview-date": "2026-12-15" };
  const tess = await call("signup", { body: { name: "Tess", pin: "1111" }, headers: testing });
  const inTest = (await call("state", { headers: { ...testing, ...as(tess.data.token) } })).data;

  assert.equal(inTest.today, "2026-12-15");
  assert.equal(inTest.me, tess.data.id);

  const live = (await call("state", { headers: as(tess.data.token) })).data;

  assert.equal(live.me, null, "a test login doesn't work in the live games");
  assert.ok(!live.players[tess.data.id]);
  assert.ok((await call("host/test-reset", { body: {}, headers: testing })).data.removed > 0);
});

test("five wrong PINs lock the name for a while", async () => {
  for (let i = 0; i < 4; i++) await call("login", { body: { name: "Cy", pin: "0000" } }); // one wrong earlier
  assert.equal((await call("login", { body: { name: "Cy", pin: "1234" } })).status, 429);
});
