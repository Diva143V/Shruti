import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      injectRegister: "auto",
      manifest: {
        name: "Shruti — Socratic BookTale",
        short_name: "Shruti",
        description:
          "Evidence-grounded AI reading, Indic voice narration, Socratic debate, and spaced-repetition retention.",
        theme_color: "#2b1d14",
        background_color: "#fbf7ef",
        display: "standalone",
        start_url: "/app/",
        scope: "/",
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,ico,png,svg,woff2}"],
        // Keep large binary/lazy assets cached at runtime rather than precached on first install.
        globIgnores: ["**/pdf.worker*.mjs", "**/KnowledgeGraphView*.js", "**/book-covers.png"],
        navigateFallback: null,
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.origin === self.location.origin && url.pathname.startsWith("/covers/"),
            handler: "CacheFirst",
            options: {
              cacheName: "shruti-library-covers-v1",
              cacheableResponse: { statuses: [200] },
              expiration: { maxEntries: 80, maxAgeSeconds: 30 * 24 * 60 * 60 },
            },
          },
          {
            urlPattern: ({ url }) => url.pathname.startsWith("/api/catalog"),
            handler: "StaleWhileRevalidate",
            options: {
              cacheName: "shruti-catalog",
              expiration: { maxEntries: 10, maxAgeSeconds: 24 * 60 * 60 },
            },
          },
          {
            urlPattern: ({ url }) => url.pathname.includes("pdf.worker"),
            handler: "CacheFirst",
            options: {
              cacheName: "shruti-pdf-worker",
              expiration: { maxEntries: 4, maxAgeSeconds: 30 * 24 * 60 * 60 },
            },
          },
        ],
      },
    }),
  ],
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
