/*
 * Live updates. Each page keeps a WebSocket open at /api/ws and gets its own copy of the game state
 * (see view.ts) whenever something it can see changes.
 */

import { getWebSockets, onShutdown, upgradeWebSocket, type WebSocket } from "@netlify/server";
import { getSpace, onDataChange } from "./data.ts";
import { viewerFrom, type Viewer } from "./auth.ts";
import { realToday } from "./schedule.ts";
import { stateFor } from "./view.ts";

/** Changes are sent at most this often, so a burst of plays becomes one update. */
const BATCH_MS = 50;
/** WebSocket close code meaning "restarting": the page reconnects straight away. */
const SERVICE_RESTART = 1012;

interface Subscriber {
  viewer: Viewer;
  /** The last message sent, so an unchanged state isn't sent again. */
  lastSent: string;
}

const subscribers = new Map<WebSocket, Subscriber>();

async function sendState(socket: WebSocket, subscriber: Subscriber) {
  if (socket.readyState !== socket.OPEN) return;

  const space = await getSpace(subscriber.viewer.isTest);
  const message = JSON.stringify({ t: "state", data: stateFor(space, subscriber.viewer) });

  if (message === subscriber.lastSent) return;

  subscriber.lastSent = message;
  socket.send(message);
}

let scheduled: ReturnType<typeof setTimeout> | null = null;

function broadcastSoon() {
  if (scheduled) return;

  scheduled = setTimeout(async () => {
    scheduled = null;
    for (const [socket, subscriber] of subscribers) {
      await sendState(socket, subscriber).catch((error) => console.error("sending state failed", error));
    }
  }, BATCH_MS);
}

onDataChange(broadcastSoon);

// "Today" changes at midnight in New York: send everyone the new day's puzzles without a reload.
let lastDay = "";

setInterval(() => {
  const day = realToday();

  if (lastDay && day !== lastDay) broadcastSoon();

  lastDay = day;
}, 30_000).unref();

onShutdown(() => {
  for (const socket of getWebSockets()) socket.close(SERVICE_RESTART, "Server restarting");
});

/** Opens a socket. The page then says hello with its tokens, and again after logging in or out. */
export function openSocket(request: Request): Response {
  const { socket, response } = upgradeWebSocket(request, { idleTimeout: 30 });

  socket.onmessage = async (event) => {
    try {
      const message = JSON.parse(String(event.data));

      if (message?.t !== "hello") return;

      const viewer = viewerFrom({ player: message.token, host: message.host, previewDay: message.preview });
      const subscriber = { viewer, lastSent: "" };

      subscribers.set(socket, subscriber);
      await sendState(socket, subscriber);
    } catch (error) {
      console.error("bad socket message", error);
    }
  };

  socket.onclose = () => {
    subscribers.delete(socket);
  };

  return response;
}
