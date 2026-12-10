/*
 * Every page has its own URL, and each one is loaded only when it's first visited.
 * Game pages share layouts/GameLayout.vue (start date, results, how to play); host pages share
 * layouts/HostLayout.vue (login, section tabs).
 */

import { createRouter, createWebHistory, type RouteRecordRaw } from "vue-router";
import { GAMES, type GameKey } from "./lib/games";

declare module "vue-router" {
  interface RouteMeta {
    /** Shown in the browser tab. */
    title?: string;
    /** Set on game pages. */
    game?: GameKey;
  }
}

const SITE_NAME = "North Pole Help Desk";

const GAME_PAGES: Record<GameKey, () => Promise<unknown>> = {
  debate: () => import("./pages/games/DebatePage.vue"),
  memes: () => import("./pages/games/MemesPage.vue"),
  tune: () => import("./pages/games/TunePage.vue"),
  wordle: () => import("./pages/games/WordlePage.vue"),
  conn: () => import("./pages/games/ConnectionsPage.vue"),
  infil: () => import("./pages/games/InfiltrationPage.vue"),
  code: () => import("./pages/games/CodePage.vue"),
  ducks: () => import("./pages/games/DucksPage.vue"),
};

/** The host panel's sections, in tab order. */
export const HOST_SECTIONS = [
  { path: "daily", title: "Daily content", page: () => import("./pages/host/DailyPage.vue") },
  { path: "dates", title: "Dates", page: () => import("./pages/host/DatesPage.vue") },
  { path: "test-mode", title: "Test mode", page: () => import("./pages/host/TestModePage.vue") },
  { path: "players", title: "Players", page: () => import("./pages/host/PlayersPage.vue") },
  { path: "memes", title: "Memes", page: () => import("./pages/host/MemesPage.vue") },
  { path: "code", title: "Code game", page: () => import("./pages/host/CodePage.vue") },
  { path: "ducks", title: "Ducklings", page: () => import("./pages/host/DucksPage.vue") },
  { path: "infiltration", title: "Infiltration", page: () => import("./pages/host/InfiltrationPage.vue") },
];

const gameRoutes: RouteRecordRaw[] = GAMES.map((game) => ({
  path: `/${game.r}`,
  component: () => import("./layouts/GameLayout.vue"),
  meta: { title: game.n, game: game.k },
  children: [{ path: "", component: GAME_PAGES[game.k] }],
}));

const hostRoute: RouteRecordRaw = {
  path: "/host",
  component: () => import("./layouts/HostLayout.vue"),
  meta: { title: "Host panel" },
  children: [
    { path: "", redirect: `/host/${HOST_SECTIONS[0].path}` },
    ...HOST_SECTIONS.map((section) => ({
      path: section.path,
      component: section.page,
      meta: { title: `Host: ${section.title}` },
    })),
  ],
};

const routes: RouteRecordRaw[] = [
  // Links from before pages had their own URLs looked like /#wordle.
  {
    path: "/",
    redirect: (to) => (to.hash.length > 1 ? { path: `/${to.hash.slice(1)}`, hash: "" } : "/board"),
  },
  { path: "/board", component: () => import("./pages/BoardPage.vue"), meta: { title: "Leaderboard" } },
  { path: "/join", component: () => import("./pages/JoinPage.vue"), meta: { title: "Sign up" } },
  { path: "/mygames", component: () => import("./pages/MyGamesPage.vue"), meta: { title: "My games" } },
  ...gameRoutes,
  hostRoute,
  { path: "/:unknown(.*)*", redirect: "/board" },
];

export const router = createRouter({
  history: createWebHistory(),
  routes,
  // A new page starts at the tabs, just under the banner; back and forward return to where you were.
  scrollBehavior(to, from, saved) {
    if (saved) return saved;

    if (to.path === from.path) return false;

    const tabs = document.querySelector<HTMLElement>(".tabs");

    return { top: tabs?.offsetTop ?? 0 };
  },
});

router.afterEach((to) => {
  document.title = to.meta.title ? `${to.meta.title} · ${SITE_NAME}` : SITE_NAME;
});
