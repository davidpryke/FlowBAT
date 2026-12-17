// Shared helpers for the integration tests: a real MongoDB (the flowbat-mongo
// container), one database per test file, and a cookie/CSRF-aware inject client.

import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import type { UserDoc } from "@flowbat/core";
import { applyUserDefaults, randomId } from "@flowbat/core";
import { CSRF_HEADER } from "@flowbat/core/api";
import bcrypt from "bcryptjs";
import type { FastifyInstance } from "fastify";
import type { Db } from "mongodb";
import { MongoClient } from "mongodb";

import type { AppOptions } from "../src/app.js";
import { buildApp } from "../src/app.js";
import { sha256hex } from "../src/services/users.js";
import { loadSettings } from "../src/settings.js";

export const MONGO_HOST = process.env.FLOWBAT_TEST_MONGO ?? "mongodb://127.0.0.1:27017";
export const MONGO_QS = "?replicaSet=rs0&directConnection=true";
export const DATA_TEMPDIR = "/tmp/flowbat-b";
export const SILK_CONFIG = { isSSH: false, siteConfigFile: "/data/silk.conf", dataRootdir: "/data", dataTempdir: DATA_TEMPDIR };
export const PASSWORD = "123123";

export interface TestEnv {
  app: FastifyInstance;
  client: MongoClient;
  downloadDir: string;
  close: () => Promise<void>;
}

export async function makeEnv(
  name: string,
  opts: Partial<AppOptions> = {},
  env: Record<string, string> = {},
  /** Runs on the empty database before the app starts (e.g. to recreate a migrated 1.5.3 database). */
  prepare?: (db: Db) => Promise<void>,
): Promise<TestEnv> {
  mkdirSync(DATA_TEMPDIR, { recursive: true });
  const downloadDir = mkdtempSync(path.join(tmpdir(), "flowbat-b-dl-"));
  const mongoUrl = `${MONGO_HOST}/flowbat_b_test_${name}${MONGO_QS}`;
  const client = new MongoClient(mongoUrl);
  await client.connect();
  await client.db().dropDatabase();
  if (prepare) await prepare(client.db());
  const settings = loadSettings(
    {
      SESSION_SECRET: "test-secret-0123456789-abcdefghijklmnop",
      MONGO_URL: mongoUrl,
      FLOWBAT_WEB_DIST: "none",
      FLOWBAT_DOWNLOAD_DIR: downloadDir,
      FLOWBAT_LOGIN_RATE_LIMIT: "1000",
      FLOWBAT_SSH_IDENTITY: "/nonexistent/identity",
      BASE_URL: "http://flowbat.test",
      ...env,
    },
    "",
  );
  const app = await buildApp({ settings, mongoClient: client, mailTransport: null, background: false, ...opts });
  await app.ready();
  return {
    app,
    client,
    downloadDir,
    close: async () => {
      await app.close();
      await client.close();
    },
  };
}

/** Insert a user exactly as Meteor's accounts-password stored it ($2a$ bcrypt of the SHA-256 hex digest). */
export async function insertMeteorUser(
  env: TestEnv,
  fields: { email: string; name?: string; group?: string; password?: string; _id?: string },
): Promise<UserDoc> {
  const hash = bcrypt.hashSync(sha256hex(fields.password ?? PASSWORD), 10).replace(/^\$2b\$/, "$2a$");
  const user = applyUserDefaults({
    _id: fields._id ?? randomId(),
    createdAt: new Date(),
    services: { password: { bcrypt: hash }, resume: { loginTokens: [] } },
    emails: [{ address: fields.email, verified: true }],
    profile: { name: fields.name ?? fields.email.split("@")[0]! },
    ...(fields.group ? { group: fields.group } : {}),
  });
  await env.client.db().collection<UserDoc>("users").insertOne(user);
  return user;
}

export interface Res {
  statusCode: number;
  json: <T = any>() => T; // eslint-disable-line @typescript-eslint/no-explicit-any
  body: string;
  rawPayload: Buffer;
  headers: Record<string, unknown>;
}

/** A browser-like client: keeps cookies, sends the CSRF token on unsafe methods. */
export class Agent {
  readonly cookies = new Map<string, string>();
  csrf: string | null = null;

  constructor(private readonly app: FastifyInstance) {}

  get cookieHeader(): string {
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
  }

  async request(method: string, url: string, body?: unknown, opts: { csrf?: boolean; headers?: Record<string, string> } = {}): Promise<Res> {
    const headers: Record<string, string> = { ...(opts.headers ?? {}) };
    if (this.cookies.size) headers.cookie = this.cookieHeader;
    if (method !== "GET" && method !== "HEAD" && opts.csrf !== false && this.csrf) headers[CSRF_HEADER] = this.csrf;
    const res = await this.app.inject({
      method: method as "GET",
      url,
      headers,
      ...(body !== undefined ? { payload: body as object } : {}),
    });
    for (const c of res.cookies as { name: string; value: string; maxAge?: number; expires?: Date }[]) {
      if (c.value === "" || (c.expires && c.expires.getTime() < Date.now()) || c.maxAge === 0) this.cookies.delete(c.name);
      else this.cookies.set(c.name, c.value);
    }
    return res as unknown as Res;
  }

  get = (url: string): Promise<Res> => this.request("GET", url);
  post = (url: string, body?: unknown): Promise<Res> => this.request("POST", url, body);
  patch = (url: string, body?: unknown): Promise<Res> => this.request("PATCH", url, body);
  put = (url: string, body?: unknown): Promise<Res> => this.request("PUT", url, body);
  del = (url: string): Promise<Res> => this.request("DELETE", url);

  async init(): Promise<this> {
    const r = await this.get("/api/auth/csrf");
    this.csrf = r.json<{ token: string }>().token;
    return this;
  }

  async login(email: string, password = PASSWORD): Promise<Res> {
    if (!this.csrf) await this.init();
    const r = await this.post("/api/auth/login", { email, password });
    if (r.statusCode !== 200) throw new Error(`login failed: ${r.statusCode} ${r.body}`);
    return r;
  }
}

export async function agent(env: TestEnv, email?: string): Promise<Agent> {
  const a = await new Agent(env.app).init();
  if (email) await a.login(email);
  return a;
}

/** Wait until every query run has finished. */
export const idle = (env: TestEnv): Promise<void> => env.app.flowbat.exec.whenIdle();
