import vue from "@vitejs/plugin-vue";
import { defaultClientConditions, defaultServerConditions } from "vite";
import { defineConfig } from "vitest/config";

const apiTarget = process.env.FLOWBAT_API_URL ?? "http://127.0.0.1:3100";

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
      "/api": { target: apiTarget, ws: true },
      "/dump": { target: apiTarget },
    },
  },
  build: { outDir: "dist", emptyOutDir: true },
  test: {
    include: ["test/**/*.test.ts"],
    exclude: ["node_modules/**", "test/e2e/**"],
    environment: "happy-dom",
  },
});
