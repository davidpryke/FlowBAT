import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { conditions: ["@flowbat/source"] },
  test: {
    include: ["test/**/*.test.ts"],
    environment: "node",
  },
});
