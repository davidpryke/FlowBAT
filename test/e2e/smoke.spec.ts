// FlowBAT browser smoke test: docs/modernization/PLAN.md, Verification 3.1-3.12,
// against the real Fastify server and the SiLK sample data in /data (sensor S0,
// 2011/01/25 18:52-18:57 UTC, 1241 records).
//
// Environment (3.12 is skipped unless FLOWBAT_SSH_HOST is set; see run-ssh.sh):
//   FLOWBAT_SSH_HOST/PORT/USER/KEY/SITE_CONF/DATA/TEMP
import fs from "node:fs";
import { expect, test } from "@playwright/test";
import type { Browser, BrowserContext, Page } from "@playwright/test";

const env = process.env;
const LOCAL = {
  siteConfigFile: env.FLOWBAT_SITE_CONF || "/data/silk.conf",
  dataRootdir: env.FLOWBAT_DATA || "/data",
  dataTempdir: env.FLOWBAT_TEMP || "/tmp/flowbat-b-e2e",
};
const ADMIN = { email: "admin@example.com", name: "Admin User", password: "admin-pass-1" };
const ANALYST = { email: "analyst@example.com", name: "Ann Analyst", password: "analyst-pass-1", newPassword: "analyst-pass-2" };
const QUERY_BASE = "--sensor=S0 --start-date=2011/01/25:18 --end-date=2011/01/25:19 --type=all";
const QUERY_INPUT = QUERY_BASE + " --protocol=0-255"; // rwfilter needs a partitioning option
const TOTAL_RECORDS = 1241;

test.describe.configure({ mode: "serial" });

let page: Page; // admin page, shared across the serial tests
const state: { builderId?: string; statsId?: string; cmdId?: string; analystCtx?: BrowserContext; analystPage?: Page } = {};
const pageErrors: string[] = [];

function watchErrors(p: Page): void {
  p.on("pageerror", (e) => pageErrors.push("pageerror: " + e.message));
  p.on("console", (m) => {
    if (m.type() === "error" && !/Failed to load resource/.test(m.text())) pageErrors.push("console: " + m.text());
  });
}

interface QueryDoc {
  _id: string;
  result: string;
  error?: string;
  isOutputStale: boolean;
  updatedAt: string;
  executingAt?: string;
  executingInterval: number;
  [key: string]: unknown;
}

/** An API call made with the page's session cookie and CSRF token. */
async function api<T = unknown>(p: Page, method: string, path: string, body?: unknown): Promise<T> {
  return p.evaluate(
    async ({ method, path, body }) => {
      const csrf = (await (await fetch("/api/auth/csrf")).json()).token as string;
      const res = await fetch(path, {
        method,
        headers: { "x-csrf-token": csrf, ...(body === undefined ? {} : { "content-type": "application/json" }) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      if (!res.ok) throw new Error(method + " " + path + " -> " + res.status + " " + (await res.text()));
      const text = await res.text();
      return text ? JSON.parse(text) : undefined;
    },
    { method, path, body },
  );
}

const getQuery = (p: Page, id: string) => api<QueryDoc>(p, "GET", "/api/queries/" + id);
const patchQuery = (p: Page, id: string, $set: Record<string, unknown>) => api(p, "PATCH", "/api/queries/" + id, { $set });

async function waitForResult(p: Page, id: string, opts: { since?: Date } = {}): Promise<QueryDoc> {
  await expect
    .poll(
      async () => {
        const q = await getQuery(p, id);
        if (q.isOutputStale) return "running";
        if (opts.since && !(new Date(q.updatedAt) > opts.since)) return "old";
        return q.error ? "error: " + q.error : q.result ? "ok" : "empty";
      },
      { timeout: 60_000, intervals: [250, 500, 1000] },
    )
    .toBe("ok");
  return getQuery(p, id);
}

const rowsOf = (result: string) => result.split("\n").slice(1).map((l) => l.split("|").map((c) => c.trim()));

async function submitLogin(p: Page, email: string, password: string): Promise<void> {
  await p.goto("/");
  await p.getByTestId("login-email").fill(email);
  await p.getByTestId("login-password").fill(password);
  await p.getByTestId("login-submit").click();
}

async function login(p: Page, user: { email: string; name: string; password: string }, password?: string): Promise<void> {
  await submitLogin(p, user.email, password ?? user.password);
  await expect(p.getByTestId("navbar")).toContainText(user.name, { timeout: 30_000 });
}

async function logout(p: Page): Promise<void> {
  await p.getByTestId("nav-user-menu").click();
  await p.getByTestId("nav-logout").click();
  await expect(p.getByTestId("welcome")).toBeVisible();
}

async function newQuery(p: Page, quick = false): Promise<string> {
  await p.goto(quick ? "/query/create/quick" : "/query/create");
  await p.waitForURL(/\/query\/(?!create)[^/]+$/);
  return p.url().split("/").pop()!;
}

/** Type into a saved-on-Enter editor and wait until the server has the value. */
async function setEditor(p: Page, testid: string, value: string, check?: () => Promise<unknown>): Promise<void> {
  const input = p.getByTestId(testid);
  await input.fill(value);
  await input.press("Enter");
  if (check) await expect.poll(check).toBe(value);
}

async function useInterface(p: Page, iface: "cmd" | "builder"): Promise<void> {
  await p.getByTestId("interface-" + iface).first().click();
  await expect(p.getByTestId(iface)).toBeVisible();
}

/**
 * Clicks Execute. With an id, returns the query's server-side updatedAt from just
 * before the click, for waitForResult's `since`. The client clock is never compared
 * with server times: against a remote server a few ms of skew make a fast result
 * look "old".
 */
async function execute(p: Page, id?: string): Promise<Date> {
  const t = id ? new Date((await getQuery(p, id)).updatedAt) : new Date();
  await p.getByTestId("execute").first().click();
  return t;
}

test.beforeAll(async ({ browser }) => {
  page = await browser.newPage();
  watchErrors(page);
});

test.afterAll(async () => {
  await page?.close();
});

test("3.1 first-run setup: admin account and local config", async () => {
  await page.goto("/");
  await expect(page.getByTestId("setup-admin")).toContainText("Please create the administrator account");
  await page.fill("#user-email", ADMIN.email);
  await page.fill("#user-name", ADMIN.name);
  await page.fill("#password", ADMIN.password);
  await page.getByTestId("user-submit").click();
  await expect(page.getByTestId("setup-config")).toBeVisible();
  await expect(page.getByTestId("setup-config")).toContainText("Nice to meet you, Admin!");
  await page.getByTestId("config-siteConfigFile").fill(LOCAL.siteConfigFile);
  await page.getByTestId("config-siteConfigFile").press("Enter");
  await page.getByTestId("config-dataRootdir").fill(LOCAL.dataRootdir);
  await page.getByTestId("config-dataRootdir").press("Enter");
  await page.getByTestId("config-dataTempdir").fill(LOCAL.dataTempdir);
  await page.getByTestId("config-dataTempdir").press("Enter");
  await page.getByTestId("check-connection").click();
  // finishing the setup leaves the setup screen for the dashboard
  await expect(page.getByTestId("setup-config")).toHaveCount(0, { timeout: 60_000 });
  await expect(page.getByTestId("dashboard")).toBeVisible();
  await expect(page.getByTestId("nav-dashboard").locator("..")).toHaveClass(/active/);
});

test("3.2 login and connection check", async () => {
  await logout(page);
  // a wrong password is reported
  await submitLogin(page, ADMIN.email, "wrong-password");
  await expect(page.getByTestId("login-error")).not.toBeEmpty();
  await login(page, ADMIN);
  await page.goto("/config");
  await expect(page.getByTestId("config-dataRootdir")).toHaveValue(LOCAL.dataRootdir);
  await page.getByTestId("check-connection").click();
  await expect(page.getByTestId("connection-success")).toBeVisible({ timeout: 60_000 });
  // a broken data dir is reported with rwfilter's error
  await page.getByTestId("config-dataRootdir").fill("/nonexistent");
  await page.getByTestId("config-dataRootdir").press("Enter");
  await page.getByTestId("check-connection").click();
  await expect(page.getByTestId("connection-failure")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("connection-failure")).toContainText(/rwfilter|nonexistent/i);
  await page.getByTestId("config-dataRootdir").fill(LOCAL.dataRootdir);
  await page.getByTestId("config-dataRootdir").press("Enter");
  await page.getByTestId("check-connection").click();
  await expect(page.getByTestId("connection-success")).toBeVisible({ timeout: 60_000 });
});

test("3.3 builder query: rwcut results, pagination, sort, column reorder, pivot", async () => {
  const id = await newQuery(page);
  state.builderId = id;
  await setEditor(page, "q-name", "Builder query", async () => (await getQuery(page, id)).name);
  await useInterface(page, "builder");
  // time range through the UI: enable start/end and type the dates
  await page.getByTestId("q-startDateEnabled").check();
  await setEditor(page, "q-startDate", "2011/01/25:18", async () => (await getQuery(page, id)).startDate);
  await page.getByTestId("q-endDateEnabled").check();
  await setEditor(page, "q-endDate", "2011/01/25:19", async () => (await getQuery(page, id)).endDate);
  // sensor and types are select editors: set through the API, the UI follows over /api/live
  await patchQuery(page, id, { sensorEnabled: true, sensor: "S0" });
  await execute(page);
  let q = await waitForResult(page, id);
  const rows = page.locator('[data-testid="results-table"] tbody tr');
  await expect(rows).toHaveCount(10);
  expect(q.result.split("\n").length).toBe(11); // header + 10 rows
  const firstPage = await rows.first().innerText();

  // pagination
  await page.getByTestId("page-next").click();
  await expect.poll(async () => (await getQuery(page, id)).startRecNum).toBe(11);
  await waitForResult(page, id);
  await expect(rows.first()).not.toHaveText(firstPage);
  await page.getByTestId("page-prev").click();
  await expect.poll(async () => (await getQuery(page, id)).startRecNum).toBe(1);
  await waitForResult(page, id);

  // sort by bytes (header click), then reverse
  await page.getByTestId("th-bytes").click();
  await expect.poll(async () => (await getQuery(page, id)).sortField).toBe("bytes");
  q = await waitForResult(page, id);
  await expect(page.getByTestId("th-bytes").locator("i")).toHaveCount(1);
  const header = q.result.split("\n")[0]!.split("|").map((h) => h.trim());
  const col = header.indexOf("bytes");
  const bytes = rowsOf(q.result).map((r) => Number(r[col]));
  const sorted = [...bytes].sort((a, b) => a - b);
  expect(q.sortReverse ? sorted.reverse() : sorted).toEqual(bytes);
  const reverse = q.sortReverse;
  await page.getByTestId("th-bytes").click();
  await expect.poll(async () => (await getQuery(page, id)).sortReverse).toBe(!reverse);
  await waitForResult(page, id);

  // column reorder: drag "dIP" in front of "sIP" (SortableJS)
  const before = (await getQuery(page, id)).fieldsOrder as string[];
  expect(before.slice(0, 2)).toEqual(["sIP", "dIP"]);
  const from = (await page.getByTestId("th-dIP").boundingBox())!;
  const to = (await page.getByTestId("th-sIP").boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + 5, from.y + from.height / 2, { steps: 5 });
  await page.mouse.move(to.x + 3, to.y + to.height / 2, { steps: 15 });
  await page.mouse.up();
  await expect.poll(async () => ((await getQuery(page, id)).fieldsOrder as string[]).slice(0, 2)).toEqual(["dIP", "sIP"]);
  await waitForResult(page, id);
  await expect(page.locator('[data-testid="results-table"] th').first()).toHaveAttribute("data-field", "dIP");

  // pivot: click a protocol cell, "Add to query as ..."
  await page.locator('[data-testid="results-table"] tbody tr').first().getByTestId("cell-protocol").locator("div").first().click();
  await page.getByTestId("pivot-menu").getByTestId("pivot-protocol").click();
  await expect.poll(async () => (await getQuery(page, id)).protocol).toMatch(/^\d+$/);
  const pivotProtocol = (await getQuery(page, id)).protocol as string;
  const t = await execute(page, id);
  q = await waitForResult(page, id, { since: t });
  const hdr = q.result.split("\n")[0]!.split("|").map((h) => h.trim());
  const protocols = new Set(rowsOf(q.result).map((r) => r[hdr.indexOf("pro")] ?? r[hdr.indexOf("protocol")]));
  expect([...protocols]).toEqual([pivotProtocol]);
});

test("3.4 rwstats and rwcount output with charts", async () => {
  const id = await newQuery(page);
  state.statsId = id;
  await useInterface(page, "cmd");
  await setEditor(page, "q-cmd", QUERY_INPUT, async () => (await getQuery(page, id)).cmd);
  await page.getByTestId("output-rwstats").click();
  await setEditor(page, "q-rwstatsCmd", "--fields=sIP --values=records --count=10", async () => (await getQuery(page, id)).rwstatsCmd);
  await execute(page);
  let q = await waitForResult(page, id);
  expect(q.result).toMatch(/sIP/);
  await expect(page.locator('[data-testid="results-table"] tbody tr').first()).toBeVisible();
  const statsTotal = q.result.split("\n").reduce((n, l) => n + (Number(l.split("|")[1]) || 0), 0);
  expect(statsTotal).toBeGreaterThan(0);

  await page.getByTestId("output-rwcount").click();
  await setEditor(page, "q-rwcountCmd", "--bin-size=60", async () => (await getQuery(page, id)).rwcountCmd);
  await execute(page);
  q = await waitForResult(page, id);
  const lines = q.result.split("\n");
  expect(lines[0]).toMatch(/^2011\/01\/25T18:5\d:00\|/); // --no-titles; the header is added client-side
  const total = lines.reduce((n, l) => n + Number(l.split("|")[1]), 0);
  expect(Math.round(total)).toBe(TOTAL_RECORDS);

  // chart presentation: Chart.js draws into a canvas (no internet needed)
  await page.getByTestId("presentation-chart").click();
  await expect.poll(async () => (await getQuery(page, id)).presentation).toBe("chart");
  await waitForResult(page, id);
  await expect(page.locator('[data-testid="results-chart"] canvas').first()).toBeVisible();
  const drawn = await page.locator('[data-testid="results-chart"] canvas').first().evaluate((c: HTMLCanvasElement) => {
    const data = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
    let painted = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i]! > 0) painted++;
    return painted;
  });
  expect(drawn).toBeGreaterThan(500);
  await page.getByTestId("presentation-table").click();
});

test("3.5 cmd-mode query (dashboard quick query)", async () => {
  await page.goto("/");
  await page.getByTestId("quick-query").fill(QUERY_BASE + " --protocol=6");
  await page.getByTestId("quick-query").press("Enter");
  await page.waitForURL(/\/query\/(?!create)[^/]+$/);
  const id = page.url().split("/").pop()!;
  state.cmdId = id;
  const q = await waitForResult(page, id);
  expect(q.interface).toBe("cmd");
  expect(q.isQuick).toBe(true);
  expect(new Set(rowsOf(q.result).map((r) => r[4]))).toEqual(new Set(["6"]));
  await expect(page.locator('[data-testid="results-table"] tbody tr')).toHaveCount(10);
});

test("3.6 IP set and tuple file used in queries", async () => {
  const base = await getQuery(page, state.cmdId!);
  const someIP = rowsOf(base.result)[0]![0]!;

  await page.goto("/ipset/create");
  await page.getByTestId("set-name").fill("e2e set");
  await page.getByTestId("set-contents").fill(someIP + "\n");
  await page.getByTestId("set-create").click();
  await page.waitForURL(/\/ipset\/(?!create)[^/]+/);
  await expect(page.getByTestId("set-created")).toBeVisible();
  const setId = new URL(page.url()).pathname.split("/").pop()!;

  await page.goto("/tuple/create");
  await page.getByTestId("set-name").fill("e2e tuple");
  await page.getByTestId("set-contents").fill("sIP\n" + someIP + "\n");
  await page.getByTestId("set-create").click();
  await page.waitForURL(/\/tuple\/(?!create)[^/]+/);
  const tupleId = new URL(page.url()).pathname.split("/").pop()!;

  // both are listed
  await page.goto("/ipset/list");
  await expect(page.getByTestId("ipset-list")).toContainText("e2e set");
  await page.goto("/tuple/list");
  await expect(page.getByTestId("tuple-list")).toContainText("e2e tuple");

  const id = await newQuery(page);
  await useInterface(page, "builder");
  await patchQuery(page, id, {
    startDateEnabled: true, startDate: "2011/01/25:18", endDateEnabled: true, endDate: "2011/01/25:19",
    sensorEnabled: true, sensor: "S0",
    sipSetEnabled: true, sipSet: setId,
  });
  await execute(page);
  const q = await waitForResult(page, id);
  expect([...new Set(rowsOf(q.result).map((r) => r[0]))]).toEqual([someIP]);

  await patchQuery(page, id, { sipSetEnabled: false, tupleFileEnabled: true, tupleFile: tupleId });
  const t = await execute(page, id);
  const q2 = await waitForResult(page, id, { since: t });
  expect([...new Set(rowsOf(q2.result).map((r) => r[0]))]).toEqual([someIP]);

  // the set page lists the queries using it; editing the set is saved
  await patchQuery(page, id, { tupleFileEnabled: false, sipSetEnabled: true });
  await page.goto("/ipset/" + setId);
  await expect(page.getByTestId("ipset-page")).toContainText("Queries using this IP Set");
  await page.getByTestId("set-note").fill("a note");
  await page.getByTestId("set-save").click();
  await expect(page.getByTestId("set-saved")).toBeVisible();
  expect((await api<{ note: string }>(page, "GET", "/api/ipsets/" + setId)).note).toBe("a note");
});

test("3.7 exclusions", async () => {
  const id = state.cmdId!;
  await page.goto("/query/" + id);
  await setEditor(page, "q-cmd", QUERY_INPUT, async () => (await getQuery(page, id)).cmd);
  await setEditor(page, "q-exclusionsCmd", "--protocol=6 OR --protocol=17", async () => (await getQuery(page, id)).exclusionsCmd);
  const t = await execute(page, id);
  const q = await waitForResult(page, id, { since: t });
  const protocols = new Set(rowsOf(q.result).map((r) => r[4]));
  expect(protocols.size).toBeGreaterThan(0);
  expect(protocols.has("6")).toBe(false);
  expect(protocols.has("17")).toBe(false);
});

test("3.8 CSV export and rwf download", async () => {
  await page.goto("/query/" + state.builderId);
  await expect(page.getByTestId("results-table")).toBeVisible();
  const [csv] = await Promise.all([page.waitForEvent("download"), page.getByTestId("download-csv").click()]);
  const csvText = fs.readFileSync((await csv.path())!, "utf8").trim().split("\n");
  expect(csv.suggestedFilename()).toBe("export.csv");
  expect(csvText.length).toBeGreaterThan(10); // the full result, not one page

  const [rwf] = await Promise.all([page.waitForEvent("download"), page.getByTestId("download-rwf").click()]);
  const buf = fs.readFileSync((await rwf.path())!);
  expect(buf.length).toBeGreaterThan(1000);
  expect(buf.subarray(0, 4).toString("hex")).toBe("deadbeef"); // SiLK file magic
});

test("3.9 periodic execution (1 minute) refreshes results", async () => {
  const id = state.statsId!;
  await page.goto("/query/" + id);
  await patchQuery(page, id, { presentation: "table", output: "rwcut" });
  await waitForResult(page, id);
  await page.getByTestId("execute-menu").first().click();
  await page.getByTestId("execute-periodically").click();
  await page.getByTestId("executing-interval-minutes").fill("1");
  await page.getByTestId("executing-interval-save").click();
  await expect.poll(async () => (await getQuery(page, id)).executingInterval).toBe(60000);
  await expect(page.getByTestId("execute").first()).toContainText(/each minute/i);
  const scheduled = (await getQuery(page, id)).executingAt;
  expect(scheduled).toBeTruthy();
  const due = new Date(scheduled!);
  expect(due.getTime() - Date.now()).toBeLessThanOrEqual(61_000);
  await expect
    .poll(async () => new Date((await getQuery(page, id)).executingAt!) > due, { timeout: 100_000, intervals: [1000] })
    .toBe(true);
  const after = await waitForResult(page, id, { since: due });
  expect(after.result).toBeTruthy();
  test.info().annotations.push({ type: "info", description: `scheduled run due ${due.toISOString()}, result written ${after.updatedAt}` });
  await page.getByTestId("execute-menu").first().click();
  await page.getByTestId("stop-periodic").click();
  await expect.poll(async () => (await getQuery(page, id)).executingInterval).toBe(0);
});

test("3.10 analyst user sees no admin pages and no admin queries", async ({ browser }: { browser: Browser }) => {
  await page.goto("/users/new");
  await page.fill("#user-email", ANALYST.email);
  await page.fill("#user-name", ANALYST.name);
  await page.fill("#password", ANALYST.password);
  await page.selectOption("#user-group", "analyst");
  await page.getByTestId("user-submit").click();
  await page.waitForURL(/\/users\/(?!new)[^/]+/);
  await expect(page.getByTestId("user-created")).toBeVisible();
  await page.goto("/users");
  await expect(page.getByTestId("users-page")).toContainText(ANALYST.email);

  const ctx = await browser.newContext();
  const p2 = await ctx.newPage();
  watchErrors(p2);
  await login(p2, ANALYST);
  await p2.getByTestId("nav-user-menu").click();
  await expect(p2.getByTestId("nav-users")).toHaveCount(0);
  await expect(p2.getByTestId("nav-config")).toHaveCount(0);
  for (const path of ["/users", "/config", "/users/new"]) {
    await p2.goto(path);
    await expect(p2.getByTestId("navbar")).toContainText(ANALYST.name);
    await expect(p2.getByTestId("not-found")).toBeVisible();
  }
  await p2.goto("/query/" + state.builderId);
  await expect(p2.getByTestId("not-found")).toBeVisible();
  await p2.goto("/query/list");
  await expect(p2.getByTestId("query-list")).not.toContainText("Builder query");
  expect(await api<unknown[]>(p2, "GET", "/api/queries")).toEqual([]);
  expect(await api<unknown[]>(p2, "GET", "/api/ipsets")).toEqual([]);
  // direct admin API calls are refused by the server
  await expect(api(p2, "GET", "/api/users")).rejects.toThrow(/403/);
  await expect(api(p2, "GET", "/api/config")).rejects.toThrow(/403/);
  await expect(patchQuery(p2, state.builderId!, { name: "x" })).rejects.toThrow(/40[34]/);
  state.analystCtx = ctx;
  state.analystPage = p2;
});

test("3.11 password change", async () => {
  const p2 = state.analystPage!;
  await p2.goto("/profile");
  await p2.getByTestId("change-password").click();
  // own password: the current one is required; a wrong one is reported
  await p2.getByTestId("new-password").fill(ANALYST.newPassword);
  await p2.getByTestId("password-submit").click();
  await expect(p2.getByTestId("password-error")).toBeVisible();
  await p2.getByTestId("current-password").fill("wrong-password");
  await p2.getByTestId("password-submit").click();
  await expect(p2.getByTestId("password-error")).toContainText(/correct old password/i);
  await p2.getByTestId("current-password").fill(ANALYST.password);
  await p2.getByTestId("password-submit").click();
  await expect(p2.getByTestId("password-modal")).toHaveCount(0);
  await expect(p2.getByTestId("password-changed")).toBeVisible();
  await logout(p2);
  await submitLogin(p2, ANALYST.email, ANALYST.password); // the old password no longer works
  await expect(p2.getByTestId("login-error")).not.toBeEmpty();
  await expect(p2.getByTestId("navbar")).toHaveCount(0);
  await login(p2, ANALYST, ANALYST.newPassword);
  await state.analystCtx!.close();
});

test("3.12 SSH mode against a second SiLK host", async () => {
  test.skip(!env.FLOWBAT_SSH_HOST, "FLOWBAT_SSH_HOST not set");
  await page.goto("/config");
  await page.getByTestId("config-isSSH").check();
  const set = async (field: string, value: string) => {
    await page.getByTestId("config-" + field).fill(value);
    await page.getByTestId("config-" + field).press("Enter");
  };
  await set("host", env.FLOWBAT_SSH_HOST!);
  await set("port", env.FLOWBAT_SSH_PORT || "22");
  await set("user", env.FLOWBAT_SSH_USER || "silk");
  await set("identityFile", env.FLOWBAT_SSH_KEY!);
  await set("siteConfigFile", env.FLOWBAT_SSH_SITE_CONF || "/data/silk.conf");
  await set("dataRootdir", env.FLOWBAT_SSH_DATA || "/data");
  await set("dataTempdir", env.FLOWBAT_SSH_TEMP || "/tmp/flowbat-ssh");
  await page.getByTestId("check-connection").click();
  await expect(page.getByTestId("connection-success")).toBeVisible({ timeout: 60_000 });

  const id = await newQuery(page);
  await useInterface(page, "cmd");
  await setEditor(page, "q-cmd", QUERY_INPUT, async () => (await getQuery(page, id)).cmd);
  await execute(page);
  const q = await waitForResult(page, id);
  expect(q.result.split("\n").length).toBe(11);
  const [rwf] = await Promise.all([page.waitForEvent("download"), page.getByTestId("download-rwf").click()]);
  expect(fs.readFileSync((await rwf.path())!).subarray(0, 4).toString("hex")).toBe("deadbeef");

  // back to local mode
  await page.goto("/config");
  await page.getByTestId("config-isSSH").uncheck();
  await set("siteConfigFile", LOCAL.siteConfigFile);
  await set("dataRootdir", LOCAL.dataRootdir);
  await set("dataTempdir", LOCAL.dataTempdir);
});

test("no uncaught client errors", () => {
  expect(pageErrors).toEqual([]);
});
