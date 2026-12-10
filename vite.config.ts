import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";

export default defineConfig({
  plugins: [vue()],
  build: { outDir: "dist", emptyOutDir: true },
  server: {
    port: 5173,
    // `npm run dev`: the page comes from Vite (instant reloads); the API and WebSocket from `netlify dev`.
    proxy: { "/api": { target: "http://localhost:8888", ws: true } },
  },
});
