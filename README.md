# North Pole Help Desk

EFSC IT Team holiday games site for Netlify: a static page (`public/`) plus one
serverless function (`netlify/functions/api/`) that stores everything in Netlify Blobs.

## Deploy

Netlify project: **northpolehelpdesk** (https://northpolehelpdesk.netlify.app)

You need Node.js 18 or newer. Open a terminal in this folder and run the deploy
command Claude gave you (it starts with `npx -y @netlify/mcp@latest --site-id ...`).
It uploads this folder and Netlify builds and publishes it.

If that command has expired, use the Netlify CLI instead:

    npm install
    npx netlify-cli login
    npx netlify-cli deploy --prod --site e38fa825-6d13-44a4-b856-d10647e14871

## Settings

- `HOST_PASSWORD` (Netlify > Project configuration > Environment variables) is the
  host panel password. Change it there, then redeploy.
- Players sign up with a name and a 4-digit PIN. Five wrong PINs locks that name
  for 15 minutes.
- Deploy previews use a separate test store, so testing never touches live data.

## Data

All game data lives in the `npd` Blobs store (Netlify > Data & Storage > Blobs).
The starting debates, Wordle words and Connections puzzles for Dec 14 to 18 are
written once on first visit from `netlify/functions/api/seed.mts`; edit them in the
host panel after that.
