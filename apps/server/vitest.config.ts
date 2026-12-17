import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { conditions: ["@flowbat/source"] },
  test: {
    include: ["test/**/*.test.ts"],
    environment: "node",
    // Integration tests use the real flowbat-mongo container and real SiLK.
    testTimeout: 30000,
    hookTimeout: 30000,
  },
});
