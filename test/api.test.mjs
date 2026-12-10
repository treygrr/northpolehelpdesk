// Runs the real server (netlify/server/index.ts) against in-memory fakes of Blobs and Netlify Server.
// `npm test`. The tests share one store and run in order, like a short game.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";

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
  return { status: r.status, data: await r.json().catch(() => null) };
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

  process.env.NPD_FAKE_TODAY = "2026-12-15"; // voting
  bob = (await call("state", { headers: as(T.Bob) })).data;
  const keys = Object.keys(bob.memes);
  assert.equal(keys.length, 2);
  assert.ok(
    keys.every((k) => !bob.players[k]),
    "meme keys must not be player ids",
  );
  const annsMeme = keys.find((k) => !bob.memes[k].mine);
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
