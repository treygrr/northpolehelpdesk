// Runs the real API function against an in-memory Blobs store. `npm test`.
// The tests share one store and run in order, like a short game day.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const env = { NPD_FAKE_TODAY: "2026-12-14", HOST_PASSWORD: "test-host" };
globalThis.Netlify = { env: { get: (k) => env[k] } };

let handler, calls;
before(async () => {
  const out = here("./.build/api.mjs");
  await build({ entryPoints: [here("../netlify/functions/api/api.mts")], bundle: true, platform: "node", format: "esm", outfile: out, alias: { "@netlify/blobs": here("./blobs-mock.mjs") }, logLevel: "warning" });
  handler = (await import(out + "?" + Date.now())).default;
  calls = (await import(here("./blobs-mock.mjs"))).calls;
});

const ctx = { deploy: { context: "production" } };
async function call(path, { body, headers = {} } = {}) {
  const before = calls.n;
  const r = await handler(new Request("http://local/api/" + path, { method: body ? "POST" : "GET", headers: { "content-type": "application/json", ...headers }, body: body && JSON.stringify(body) }), ctx);
  return { status: r.status, data: r.status === 204 ? null : await r.json(), ops: calls.n - before };
}
const as = (token) => ({ authorization: "Bearer " + token });
const T = {};

test("sign up, log in, wrong PIN", async () => {
  for (const name of ["Ann", "Bob"]) {
    const r = await call("signup", { body: { name, pin: "1234", games: { wordle: true, conn: true, tune: true } } });
    assert.equal(r.status, 200);
    T[name] = r.data.token;
  }
  assert.equal((await call("signup", { body: { name: "ann", pin: "1111" } })).status, 400, "names are unique ignoring case");
  assert.equal((await call("login", { body: { name: "bob", pin: "1234" } })).status, 200);
  assert.equal((await call("login", { body: { name: "Bob", pin: "9999" } })).status, 401);
  T.host = (await call("host/login", { body: { password: "test-host" } })).data.hostToken;
  assert.ok(T.host);
});

test("an unchanged poll is one storage read and an empty 204", async () => {
  const first = await call("state", { headers: as(T.Ann) });
  assert.equal(first.status, 200);
  const again = await call("state", { headers: { ...as(T.Ann), "x-state-ver": first.data.ver } });
  assert.equal(again.status, 204);
  assert.equal(again.ops, 1);
  // A different viewer with Ann's tag still gets a full answer.
  assert.equal((await call("state", { headers: { ...as(T.Bob), "x-state-ver": first.data.ver } })).status, 200);
});

test("a write invalidates the tag", async () => {
  const { data } = await call("state", { headers: as(T.Bob) });
  await call("play", { body: { debate: "a" }, headers: as(T.Ann) });
  const r = await call("state", { headers: { ...as(T.Bob), "x-state-ver": data.ver } });
  assert.equal(r.status, 200);
  assert.equal(r.data.plays[Object.keys(r.data.players).find((id) => r.data.players[id].name === "Ann")].debate["2026-12-14"], "a");
});

test("Wordle: colours from the server, word only once finished", async () => {
  let r = await call("play", { body: { wordle: { guess: "CAROB" } }, headers: as(T.Ann) });
  assert.deepEqual(r.data.day.marks, [["g", "g", "g", "g", "x"]]);
  assert.equal(r.data.day.word, undefined);
  assert.equal(r.data.day.len, 5);
  r = await call("play", { body: { wordle: { guess: "CAROL" } }, headers: as(T.Ann) });
  assert.equal(r.data.day.word, "CAROL");
});

test("Connections: only found groups are shown", async () => {
  const r = await call("play", { body: { conn: { words: ["DASHER", "COMET", "CUPID", "BLITZEN"] } }, headers: as(T.Ann) });
  assert.equal(r.data.result, "hit");
  assert.deepEqual(r.data.day.conn.map((g) => g.name), ["Santa's reindeer", null, null, null]);
  assert.equal(r.data.day.connLeft.length, 12);
});

test("other players never receive today's answers", async () => {
  const { data } = await call("state", { headers: as(T.Bob) });
  const raw = JSON.stringify(data);
  assert.ok(!raw.includes("CAROL"), "Wordle word leaked");
  assert.ok(!raw.includes("Santa's reindeer"), "Connections group leaked");
  assert.ok(!("2026-12-15" in data.days), "a future day was sent");
  const ann = Object.values(data.plays).find((p) => p.wordle);
  assert.deepEqual(ann.wordle["2026-12-14"].guesses, ["", ""], "guess count kept for the scoreboard, guesses hidden");
});

test("hosts still see the answers", async () => {
  const { data } = await call("state", { headers: { "x-host": T.host } });
  assert.equal(data.days["2026-12-14"].word, "CAROL");
  assert.ok("2026-12-15" in data.days);
});
