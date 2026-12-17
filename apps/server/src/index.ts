// Production entry point: `node apps/server/dist/index.js` (systemd: support/flowbat.service).

import { buildApp } from "./app.js";
import { loadSettings, SettingsError } from "./settings.js";

async function main(): Promise<void> {
  let settings;
  try {
    settings = loadSettings();
  } catch (err) {
    if (err instanceof SettingsError) {
      console.error(`flowbat: ${err.message}`);
      process.exit(2);
    }
    throw err;
  }
  const app = await buildApp({ settings, logger: { level: settings.logLevel } });
  let closing = false;
  const shutdown = (signal: string): void => {
    if (closing) return;
    closing = true;
    app.log.info({ signal }, "shutting down");
    app.close().then(
      () => process.exit(0),
      (err: unknown) => {
        app.log.error({ err }, "error during shutdown");
        process.exit(1);
      },
    );
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
  await app.listen({ port: settings.port, host: settings.host });
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
