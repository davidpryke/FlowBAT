import vue from "@vitejs/plugin-vue";
import { defaultClientConditions, defaultServerConditions } from "vite";
import { defineConfig } from "vitest/config";

// "@flowbat/source" makes Vite (and Vitest) compile packages/core from src, so
// the web app always sees the current core without a separate build step.
export default defineConfig({
  plugins: [vue()],
  resolve: { conditions: ["@flowbat/source", ...defaultClientConditions] },
  // Vitest (node environment) resolves through the SSR conditions.
  ssr: { resolve: { conditions: ["@flowbat/source", ...defaultServerConditions] } },
  server: {
    port: 5173,
    proxy: {
      "/api": { target: "http://127.0.0.1:1800", ws: true },
      "/dump": { target: "http://127.0.0.1:1800" },
    },
  },
  build: { outDir: "dist", emptyOutDir: true },
  test: {
    include: ["test/**/*.test.ts"],
    environment: "node",
  },
});
