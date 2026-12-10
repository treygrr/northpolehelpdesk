/*
 * Every page in the router needs a rewrite in netlify.toml, or opening its URL directly gives a 404 on
 * Netlify. A catch-all rewrite can't be used: it would also catch the server's /api/*.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const rewrites = [...read("netlify.toml").matchAll(/from = "([^"]+)"\s+to = "\/index\.html"/g)].map(
  (m) => m[1],
);
const router = read("src/router.ts");
const games = read("src/lib/games.ts");

const pagePaths = [...router.matchAll(/\{ path: "(\/[a-z-]+)", component/g)].map((m) => m[1]);
const gamePaths = [...games.matchAll(/\br: "([a-z-]+)"/g)].map((m) => `/${m[1]}`);

test("every page has a rewrite to the app", () => {
  assert.ok(pagePaths.length >= 3 && gamePaths.length === 8, "the router and games list were read");

  for (const path of [...pagePaths, ...gamePaths, "/host", "/host/*"]) {
    assert.ok(rewrites.includes(path), `netlify.toml has no rewrite for ${path}`);
  }
});

test("nothing rewrites the server's paths", () => {
  for (const path of rewrites)
    assert.ok(!path.startsWith("/api") && path !== "/*", `${path} would hide the API`);
});
