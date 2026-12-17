// Runtime configuration, from the environment and optionally /etc/flowbat/flowbat.env
// (KEY=VALUE lines, `#` comments, optional single/double quotes). Real environment
// variables win over the file. See docs/modernization/PROGRESS-B.md (server notes).

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export interface Settings {
  port: number;
  host: string;
  mongoUrl: string;
  sessionSecret: string;
  /** nodemailer transport URL (smtp://user:pass@host:port). Unset = log e-mails instead of sending. */
  mailUrl: string | undefined;
  /** Public URL of the app, used in e-mail links. https => Secure cookies. */
  baseUrl: string;
  /** Default ssh key when config.identityFile is empty. */
  sshIdentity: string;
  /** Where getRwfToken copies the .rwf files served by /dump/:token. */
  downloadDir: string;
  /** Built SPA directory (apps/web/dist); null disables static hosting. */
  webDist: string | null;
  /** Max login / forgot / reset attempts per minute, per IP and per e-mail address. */
  loginRateLimit: number;
  logLevel: string;
}

export const DEFAULT_ENV_FILE = "/etc/flowbat/flowbat.env";

/** Parse a systemd-style EnvironmentFile. */
export function parseEnvFile(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const m = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!m) continue;
    let value = m[2] ?? "";
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    out[m[1]!] = value;
  }
  return out;
}

const here = path.dirname(fileURLToPath(import.meta.url));
/** apps/web/dist relative to apps/server/{src,dist}. */
export const DEFAULT_WEB_DIST = path.resolve(here, "../../web/dist");

export class SettingsError extends Error {}

export function loadSettings(
  env: Record<string, string | undefined> = process.env,
  envFile: string = env.FLOWBAT_ENV_FILE ?? DEFAULT_ENV_FILE,
): Settings {
  const fromFile = envFile && existsSync(envFile) ? parseEnvFile(readFileSync(envFile, "utf8")) : {};
  const get = (key: string): string | undefined => {
    const v = env[key] ?? fromFile[key];
    return v === undefined || v === "" ? undefined : v;
  };

  const port = Number(get("PORT") ?? 1800);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new SettingsError("PORT must be 1-65535");
  const sessionSecret = get("SESSION_SECRET");
  if (!sessionSecret || sessionSecret.length < 32) {
    throw new SettingsError("SESSION_SECRET is required and must be at least 32 characters");
  }
  const host = get("HOST") ?? "127.0.0.1";
  const webDistSetting = get("FLOWBAT_WEB_DIST") ?? DEFAULT_WEB_DIST;
  return {
    port,
    host,
    mongoUrl: get("MONGO_URL") ?? "mongodb://127.0.0.1:27017/flowbat",
    sessionSecret,
    mailUrl: get("MAIL_URL"),
    baseUrl: (get("BASE_URL") ?? `http://${host === "0.0.0.0" ? "localhost" : host}:${port}`).replace(/\/+$/, ""),
    sshIdentity: get("FLOWBAT_SSH_IDENTITY") ?? "/etc/flowbat/identity",
    downloadDir: get("FLOWBAT_DOWNLOAD_DIR") ?? "/tmp",
    webDist: webDistSetting === "none" ? null : webDistSetting,
    loginRateLimit: Number(get("FLOWBAT_LOGIN_RATE_LIMIT") ?? 10),
    logLevel: get("LOG_LEVEL") ?? "info",
  };
}
