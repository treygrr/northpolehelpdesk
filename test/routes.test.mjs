/*
 * Every page in the router needs a rewrite to the app in netlify.toml, or opening its URL directly gives
 * a 404 on Netlify. No rewrite may match the server's /api/* paths: rewrites run before Netlify Server.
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
const hostPaths = [...router.matchAll(/\{ path: "([a-z-]+)", title:/g)].map((m) => `/host/${m[1]}`);

/** Whether a rewrite rule matches a path, as Netlify does: ":name" is one segment, "*" is the rest. */
function matches(rule, path) {
  const pattern = rule
    .split("/")
    .map((part) => {
      if (part === "*") return ".*";

      return part.startsWith(":") ? "[^/]+" : part.replace(/[.+?^${}()|[\]\\]/g, "\\$&");
    })
    .join("/");

  return new RegExp(`^${pattern}/?$`).test(path);
}

const isRewritten = (path) => rewrites.some((rule) => matches(rule, path));

test("every page has a rewrite to the app", () => {
  assert.ok(pagePaths.length >= 3 && gamePaths.length === 8 && hostPaths.length === 8, "the router was read");

  for (const path of [...pagePaths, ...gamePaths, "/host", ...hostPaths]) {
    assert.ok(isRewritten(path), `netlify.toml has no rewrite for ${path}`);
  }
});

test("no rewrite catches the server's paths", () => {
  for (const path of ["/api/state", "/api/ws", "/api/signup", "/api/media/meme-1", "/api/host/day"]) {
    assert.ok(!isRewritten(path), `a rewrite would send ${path} to the app instead of the server`);
  }
});
