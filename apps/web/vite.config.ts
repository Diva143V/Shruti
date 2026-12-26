import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  build: {
    rolldownOptions: {
      input: {
        landing: fileURLToPath(new URL("./index.html", import.meta.url)),
        workspace: fileURLToPath(new URL("./app/index.html", import.meta.url)),
      },
    },
  },
  server: { proxy: { "/api": { target: "http://127.0.0.1:3001", ws: true } } },
});
