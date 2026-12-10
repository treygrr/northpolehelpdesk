/*
 * North Pole Help Desk game server (Netlify Server).
 *   POST /api/<action>   everything players and hosts do (see the route tables below)
 *   GET  /api/ws         WebSocket with live updates (live.ts)
 *   GET  /api/state      the same state, for pages without a socket
 *   GET  /api/media/...  meme images and tune clips
 */

import type { Config, Context } from "@netlify/server";
import { ensureLoaded, getSpace, notifyChanged, readMedia, serial } from "./data.ts";
import { viewerFromHeaders, type Viewer } from "./auth.ts";
import { fail, readInput, reply, type PlayerRequest, type PostRequest, type Route } from "./http.ts";
import { openSocket } from "./live.ts";
import * as tune from "./games/tune.ts";
import { beforeStart, currentSettings, gameDay, gamesOver } from "./schedule.ts";
import { stateFor } from "./view.ts";
import { hostLogin, login, signup, updateMe } from "./routes/accounts.ts";
import { claimDuckling, deleteMyMeme, guessCode, guessTune, play, submitMeme } from "./routes/play.ts";
import {
  deleteMeme,
  deleteTuneClip,
  removePlayer,
  saveDayContent,
  saveTuneClip,
  updateSettings,
  wipeTestData,
} from "./routes/host.ts";
import * as infiltration from "./routes/infiltration.ts";

// Live updates only reach sockets on the same instance, so there must be exactly one.
export const config: Config = { path: "/api/*", scale: { max: 1 } };

/** Anyone can call these. */
const OPEN_ROUTES: Record<string, Route> = { signup, login, "host/login": hostLogin };

/** Hosts only. */
const HOST_ROUTES: Record<string, Route> = {
  "host/day": saveDayContent,
  "host/tune": saveTuneClip,
  "host/tune-delete": deleteTuneClip,
  "host/settings": updateSettings,
  "host/remove-player": removePlayer,
  "host/meme-delete": deleteMeme,
  "host/deal": infiltration.deal,
  "host/tag": infiltration.recordMission,
  "host/callout": infiltration.recordCallout,
  "host/reset": infiltration.reset,
  "host/test-reset": wipeTestData,
};

/** Signed-in players, any time. */
const PLAYER_ROUTES: Record<string, Route<PlayerRequest>> = { me: updateMe };

/** Signed-in players, while the games are open. */
const GAME_ROUTES: Record<string, Route<PlayerRequest>> = {
  play,
  "tune-guess": guessTune,
  "code-guess": guessCode,
  "duck-claim": claimDuckling,
  meme: submitMeme,
  "meme-delete": deleteMyMeme,
};

const routeIn = <R>(table: Record<string, R>, route: string) =>
  Object.hasOwn(table, route) ? table[route] : undefined;

export default async function handleRequest(request: Request, context: Context): Promise<Response> {
  try {
    await ensureLoaded(context?.deploy?.context);

    const { pathname } = new URL(request.url);

    if (!pathname.startsWith("/api/")) return appPage(pathname);

    const route = pathname.slice("/api/".length);

    if (route === "ws") return connect(request);

    const viewer = viewerFromHeaders(request.headers);

    if (request.method === "GET") return get(route, viewer);

    if (request.method !== "POST") return fail("Not found", 404);

    // Read the body first (uploads can be slow), then make the change on its own, in order.
    const input = await readInput(request);
    const response = await serial(async () => {
      const space = await getSpace(viewer.isTest);

      return post(route, { ...input, viewer, space, today: gameDay(viewer), settings: currentSettings() });
    });

    if (response.ok) notifyChanged();

    return response;
  } catch (error) {
    console.error(error);
    return fail("Something went wrong on the server. Try again.", 500);
  }
}

/**
 * Pages are the app's, not the server's. On Netlify, netlify.toml rewrites them to the app before they
 * get here, but `netlify dev` hands them to the server. Send those to /#<page>: the app's router opens
 * the page from there (old links looked like that).
 */
function appPage(pathname: string) {
  return new Response(null, { status: 302, headers: { location: `/#${pathname.slice(1)}` } });
}

function connect(request: Request) {
  const isUpgrade = request.headers.get("upgrade")?.toLowerCase() === "websocket";

  return isUpgrade ? openSocket(request) : fail("Connect with a WebSocket", 426);
}

async function get(route: string, viewer: Viewer): Promise<Response> {
  if (route === "state") return reply(stateFor(await getSpace(viewer.isTest), viewer));

  if (route.startsWith("media/")) return media(route.slice("media/".length), viewer);

  return fail("Not found", 404);
}

/** Serves a stored file. A tune clip stays hidden until its day. */
async function media(rawName: string, viewer: Viewer): Promise<Response> {
  const name = rawName.replace(/[^a-zA-Z0-9._-]/g, "");
  const tuneDay = name.match(/^tune-(\d{4}-\d{2}-\d{2})$/)?.[1];
  const notFound = new Response("Not found", { status: 404 });

  if (tuneDay && !tune.isReleased(tuneDay, gameDay(viewer)) && !viewer.isHost) return notFound;

  const file = await readMedia(name);

  if (!file) return notFound;

  return new Response(file.data, {
    headers: { "content-type": file.contentType, "cache-control": "public, max-age=300" },
  });
}

async function post(route: string, request: PostRequest): Promise<Response> {
  const openRoute = routeIn(OPEN_ROUTES, route);

  if (openRoute) return openRoute(request);

  if (route.startsWith("host/")) return postAsHost(route, request);

  return postAsPlayer(route, request);
}

async function postAsHost(route: string, request: PostRequest): Promise<Response> {
  if (!request.viewer.isHost) return fail("Host login required", 401);

  const hostRoute = routeIn(HOST_ROUTES, route);

  return hostRoute ? hostRoute(request) : fail("Not found", 404);
}

async function postAsPlayer(route: string, request: PostRequest): Promise<Response> {
  const { playerId } = request.viewer;
  const player = playerId ? request.space.players[playerId] : null;

  if (!playerId || !player) return fail("Please log in again", 401);

  const playerRequest: PlayerRequest = { ...request, playerId, player };

  const playerRoute = routeIn(PLAYER_ROUTES, route);

  if (playerRoute) return playerRoute(playerRequest);

  const gameRoute = routeIn(GAME_ROUTES, route);

  if (!gameRoute) return fail("Not found", 404);

  if (beforeStart(request.settings, request.today)) return fail("The games haven't started yet");

  if (gamesOver(request.settings, request.today)) return fail("The games are over");

  return gameRoute(playerRequest);
}
