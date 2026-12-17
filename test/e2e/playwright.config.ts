// Browser smoke test (docs/modernization/PLAN.md Verification 3.1-3.12) against the REAL
// Fastify server serving the built SPA (apps/web/dist). Run: npm run e2e -w @flowbat/web
// (build first: npm run build). The database flowbat_b_e2e is dropped before every run.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "@playwright/test";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const PORT = Number(process.env.FLOWBAT_E2E_PORT ?? 3100);
const MONGO = process.env.FLOWBAT_E2E_MONGO ?? "mongodb://127.0.0.1:27017/flowbat_b_e2e?replicaSet=rs0&directConnection=true";
// Remote mode: test an already installed FlowBAT (e.g. https://flowbat-vm behind
// flowbat_https.sh) instead of starting a local server. Its database must be empty
// (fresh install). FLOWBAT_E2E_RESOLVE=host:ip maps the name without /etc/hosts.
const REMOTE = process.env.FLOWBAT_E2E_BASE_URL;
const RESOLVE = process.env.FLOWBAT_E2E_RESOLVE;

export default defineConfig({
  testDir: here,
  testMatch: /.*\.spec\.ts/,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  workers: 1,
  fullyParallel: false,
  reporter: [["list"]],
  use: {
    baseURL: REMOTE ?? `http://127.0.0.1:${PORT}`,
    trace: "retain-on-failure",
    acceptDownloads: true,
    ignoreHTTPSErrors: Boolean(REMOTE), // self-signed certificate from flowbat_https.sh
    ...(RESOLVE ? { launchOptions: { args: [`--host-resolver-rules=MAP ${RESOLVE.replace(":", " ")}`] } } : {}),
  },
  outputDir: path.join(here, "test-results"),
  webServer: REMOTE ? undefined : {
    command: `node ${path.join(here, "drop-db.mjs")} && node apps/server/dist/index.js`,
    cwd: root,
    url: `http://127.0.0.1:${PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 60_000,
    env: {
      PORT: String(PORT),
      MONGO_URL: MONGO,
      SESSION_SECRET: "e2e-session-secret-0123456789abcdef0123456789",
      FLOWBAT_ENV_FILE: "/dev/null",
      FLOWBAT_WEB_DIST: path.join(root, "apps/web/dist"),
      FLOWBAT_DOWNLOAD_DIR: "/tmp/flowbat-b-e2e-dl",
      LOG_LEVEL: "warn",
      // the login limit is per minute; the suite logs in about ten times
      FLOWBAT_LOGIN_RATE_LIMIT: "1000",
    },
  },
});
