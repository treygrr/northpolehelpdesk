# North Pole Help Desk

EFSC IT Team holiday games site for Netlify: a Vue page (`src/`, built by Vite into `dist/`) and a
long-running Netlify Server (`netlify/server/`) that keeps everything in Netlify Blobs and pushes live
updates to every open page over a WebSocket.

## How it fits together

- `netlify/server/` (in reading order):
  - `index.ts`: the entry point. It sends each request to its route: the route tables there list every
    action and who may call it.
  - `games/`: one file per game with its rules: limits, scoring, and what players may see of it.
    `debate.ts`, `wordle.ts`, `connections.ts`, `tune.ts`, `memes.ts`, `code.ts`, `ducks.ts`,
    `infiltration.ts`. No storage or HTTP in here.
  - `routes/`: what each action does, using those rules. `play.ts` (players), `accounts.ts`, `host.ts`
    and `infiltration.ts` (host panel).
  - `view.ts`: puts together the state each person is sent, from each game's visibility rules.
  - `live.ts`: the WebSocket at `/api/ws`. When anything changes, every connected page is sent its own
    copy of the state. Pages that can't hold a socket poll `/api/state` every 15 seconds instead.
  - `data.ts`: game data in memory, written through to Blobs. It uses the same storage keys as the old
    Functions API, so existing sign-ups carry over.
  - `types.ts` (every stored record), `schedule.ts` (dates), `auth.ts` (tokens, PINs), `input.ts`
    (reading posted values), `http.ts`, `hash.ts`, `seed.ts`.
- `src/` (the page):
  - `router.ts`: every page's URL (`/board`, `/wordle`, `/host/players`...). Each page is loaded the
    first time it's visited, and old links like `/#wordle` still work.
  - `pages/`: one file per page. `pages/games/` has one per game; `pages/host/` has one per host panel
    section.
  - `layouts/`: what game pages share (start date, results, how to play) and what host pages share
    (login, section tabs).
  - `components/` (pieces used on several pages) and `lib/` (game data, the live connection, helpers).
  - A new page needs a rewrite in `netlify.toml` too: `npm test` fails until it has one.
- The server runs as **one instance** (`scale: { max: 1 }` in `index.ts`). Each instance only reaches its
  own sockets, and Netlify Server has no way to broadcast between instances, so don't raise this.
- Netlify Server is in Early Access and needs **Node 24 or later** (pinned in `.node-version`).

## Deploy

Netlify project: **northpolehelpdesk** (https://northpolehelpdesk.netlify.app)

Netlify builds the page with `npm run build` and bundles `netlify/server/` itself. With the Netlify CLI:

    npm install
    npx netlify-cli login
    npx netlify-cli deploy --build --prod --site e38fa825-6d13-44a4-b856-d10647e14871

## Run it locally

Needs Node 24+. With fnm, `cd` into this folder picks it up from `.node-version`.

    npm install
    cp .env.example .env     # set HOST_PASSWORD; NPD_FAKE_TODAY picks the game day
    npm run dev:all          # both servers below; open http://localhost:5173

    npm run dev:be           # builds the page, then netlify dev: the server and a local Blobs store on :8888
    npm run dev:fe           # Vite on :5173: the page with instant reloads, forwarding /api to :8888

`npm run dev` is the same as `dev:all`. Run `dev:be` and `dev:fe` in separate terminals if you'd rather
see their output apart. Nothing you do touches the live site. Delete `.netlify/blobs-serve` to start over
with fresh data. Changes in `netlify/server/` restart the server.

    npm run lint             # ESLint (eslint.config.js): TypeScript and Vue rules, templates included
    npm run format           # Prettier (.prettierrc.json) rewrites every file; format:check only checks
    npm run typecheck        # server (tsc) and page (vue-tsc)
    npm test                 # server tests against in-memory Blobs and fake sockets
    npm run check            # all of the above plus a production build: run it before committing

TypeScript is pinned to 5.x: netlify-cli's dependencies break on TypeScript 7.

## Settings

- `HOST_PASSWORD` (Netlify > Project configuration > Environment variables, scoped to Functions) is the
  host panel password. Change it there, then redeploy.
- Players sign up with a name and a 4-digit PIN. Five wrong PINs locks that name for 15 minutes.
- Deploy previews use a separate store (`npd-preview`), so testing never touches live data.

## Data

All game data lives in the `npd` Blobs store (Netlify > Data & Storage > Blobs). The starting debates,
Wordle words and Connections puzzles for Dec 14 to 18 are written once on first start from
`netlify/server/seed.ts`; edit them in the host panel after that.
