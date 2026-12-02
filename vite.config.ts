import { readFileSync } from "node:fs";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";

export default defineConfig({
  root: "apps/web",
  plugins: [react(), tailwind(), {
    name: "popquiz-roll20-download",
    configureServer(server) {
      server.middlewares.use("/PopQuiz.js", (_request, response) => {
        response.setHeader("Content-Type", "application/javascript");
        response.end(readFileSync("roll20/PopQuiz.js"));
      });
    },
    generateBundle() {
      this.emitFile({ type: "asset", fileName: "PopQuiz.js", source: readFileSync("roll20/PopQuiz.js") });
    },
  }],
  server: { proxy: { "/api": "http://127.0.0.1:3000", "/socket.io": { target: "http://127.0.0.1:3000", ws: true } } },
});
