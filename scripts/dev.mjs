// `npm run dev`: builds the page once (netlify dev serves dist/), then runs netlify dev (API + WebSocket on
// :8888) and the Vite dev server (the page, with instant reloads, on :5173). Ctrl+C stops both.
import { spawn, spawnSync } from "node:child_process";

const major = Number(process.versions.node.split(".")[0]);
if (major < 24) {
  console.error(`Netlify Server needs Node 24 or later; this is ${process.version}. With fnm: fnm use 24`);
  process.exit(1);
}
const run = (args) =>
  spawn("npx", args, { stdio: "inherit", env: { ...process.env, NETLIFY_TELEMETRY_DISABLED: "1" } });
if (spawnSync("npx", ["vite", "build"], { stdio: "inherit" }).status !== 0) process.exit(1);
const procs = [run(["netlify", "dev", "--offline"]), run(["vite"])];
console.log("\n  Open http://localhost:5173\n");
const stop = () => {
  for (const p of procs) p.kill("SIGTERM");
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
for (const p of procs)
  p.on("exit", (code) => {
    if (code) stop();
  });
