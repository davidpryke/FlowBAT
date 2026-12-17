import { describe, expect, it, vi } from "vitest";
import { availableChartTypes } from "@flowbat/core";
import type { HeaderSpec } from "@flowbat/core";
import { applySuggestion, RWFILTER_SOURCE, suggest } from "../src/lib/autocomplete.js";
import { buildChartModel, nonNumberColumn, toggleSeriesModifier } from "../src/lib/chart.js";
import { executingIntervalString, formatCell, byteCalc } from "../src/lib/format.js";
import { applyModifier } from "../src/lib/modifier.js";
import { nextSorting, reorderFields } from "../src/lib/sorting.js";
import { useCollection } from "../src/stores/collection.js";
import { gateFor } from "../src/router.js";
import type { GateState } from "../src/router.js";
import { LiveConnection } from "../src/api/live.js";
import { ApiError, configureApi, request } from "../src/api/client.js";

describe("core link", () => {
  it("imports @flowbat/core from source", () => {
    expect(availableChartTypes("rwcount")).toEqual(["LineChart"]);
  });
});

describe("sorting", () => {
  it("cycles new -> reverse -> off", () => {
    expect(nextSorting({ sortField: "", sortReverse: false }, "bytes")).toEqual({ sortField: "bytes", sortReverse: false });
    expect(nextSorting({ sortField: "bytes", sortReverse: false }, "bytes")).toEqual({ sortField: "", sortReverse: true });
    expect(nextSorting({ sortField: "bytes", sortReverse: true }, "bytes")).toEqual({ sortField: "bytes", sortReverse: false });
  });
  it("reorders a visible column inside the full field order", () => {
    const full = ["sIP", "dIP", "sPort", "dPort"];
    expect(reorderFields(full, ["dIP", "sIP", "sPort", "dPort"], 0)).toEqual(["dIP", "sIP", "sPort", "dPort"]);
    expect(reorderFields(full, ["sIP", "sPort", "dIP", "dPort"], 2)).toEqual(["sIP", "sPort", "dIP", "dPort"]);
  });
});

describe("autocomplete", () => {
  it("suggests options and replaces the last word", () => {
    expect(suggest("--sen", RWFILTER_SOURCE)).toContain("--sensors");
    expect(applySuggestion("--type=all --sen", "--sensors", RWFILTER_SOURCE)).toBe("--type=all --sensors=");
  });
});

describe("format", () => {
  it("formats cells", () => {
    expect(formatCell("protocol", " 6", { isUTC: true, presentation: "table" })).toMatch(/TCP|6/);
    expect(formatCell("bytes", "2048", { isUTC: true, presentation: "table" })).toBe(byteCalc("2048"));
    expect(formatCell("Bytes", "2048", { isUTC: true, presentation: "chart" })).toBe("");
  });
  it("describes the execution interval", () => {
    expect(executingIntervalString(0)).toBe("");
    expect(executingIntervalString(60_000)).toBe("each minute");
    expect(executingIntervalString(900_000)).toBe("each 15 minutes");
  });
});

describe("modifier", () => {
  it("applies $set, $addToSet and $pull", () => {
    const doc = { name: "a", chartHiddenFields: ["x"] };
    expect(applyModifier(doc, { $set: { name: "b" } }).name).toBe("b");
    expect(applyModifier(doc, { $addToSet: { chartHiddenFields: "y" } }).chartHiddenFields).toEqual(["x", "y"]);
    expect(applyModifier(doc, { $pull: { chartHiddenFields: "x" } }).chartHiddenFields).toEqual([]);
  });
});

describe("chart model", () => {
  const header = [
    { name: "sIP", chartType: "string" },
    { name: "Records", chartType: "number" },
    { name: "%Records", chartType: "number", isPercentage: true },
  ] as unknown as HeaderSpec[];
  it("uses the first column as labels and skips rwstats percentages", () => {
    const model = buildChartModel({ output: "rwstats", chartHiddenFields: ["Records"] }, header, [["a", 1, 50], ["b", 2, 50]], (f) => f);
    expect(model.labels).toEqual(["a", "b"]);
    expect(model.series.map((s) => s.field)).toEqual(["Records"]);
    expect(model.series[0]?.hidden).toBe(true);
    expect(nonNumberColumn(header)).toBeUndefined();
  });
  it("toggles series visibility with modifiers", () => {
    expect(toggleSeriesModifier("x", false)).toEqual({ $addToSet: { chartHiddenFields: "x" } });
    expect(toggleSeriesModifier("x", true)).toEqual({ $pull: { chartHiddenFields: "x" } });
  });
});

describe("collection", () => {
  it("holds back live messages during a PATCH, then re-reads the document", async () => {
    const fetchOne = vi.fn(async (id: string) => ({ _id: id, v: 3 }));
    const c = useCollection<{ _id: string; v: number }>(fetchOne);
    c.upsert({ _id: "a", v: 1 });
    let release!: () => void;
    const work = c.track("a", () => new Promise<void>((r) => (release = r)));
    c.applyLive("a", { _id: "a", v: 2 });
    expect(c.items.value.a?.v).toBe(1);
    release();
    await work;
    await vi.waitFor(() => expect(c.items.value.a?.v).toBe(3));
    c.applyLive("a", null);
    expect(c.items.value.a).toBeUndefined();
  });
});

describe("gateFor", () => {
  const base: GateState = {
    booted: true,
    user: { group: "admin" },
    isAdmin: true,
    setup: { isSetupComplete: true, hasUsers: true },
    dataLoaded: true,
  };
  const route = (name: string, meta: Record<string, unknown> = {}) => ({ name, meta });
  it("renders the original gate templates in place of the route", () => {
    expect(gateFor({ ...base, booted: false }, route("dashboard"))).toBe("loading");
    expect(gateFor({ ...base, user: null }, route("dashboard"))).toBe("welcome");
    expect(gateFor({ ...base, user: null, setup: { isSetupComplete: false, hasUsers: false } }, route("dashboard"))).toBe("setupAdmin");
    expect(gateFor({ ...base, setup: { isSetupComplete: false, hasUsers: true } }, route("dashboard"))).toBe("setupConfig");
    expect(gateFor({ ...base, setup: { isSetupComplete: false, hasUsers: true } }, route("setup", { admin: true }))).toBeNull();
    expect(gateFor({ ...base, isAdmin: false }, route("users", { admin: true }))).toBe("notFound");
    expect(gateFor({ ...base, user: null }, route("resetPassword", { public: true }))).toBeNull();
    expect(gateFor(base, route("dashboard"))).toBeNull();
  });
});

describe("live connection", () => {
  it("backs off exponentially with a cap", () => {
    const mid = () => 0.5;
    expect(LiveConnection.backoff(0, 1000, 30000, mid)).toBe(1000);
    expect(LiveConnection.backoff(3, 1000, 30000, mid)).toBe(8000);
    expect(LiveConnection.backoff(10, 1000, 30000, mid)).toBe(30000);
  });
  it("reconnects after a drop, reports reconnects, and stops on 4401", async () => {
    vi.useFakeTimers();
    const sockets: FakeSocket[] = [];
    class FakeSocket {
      readyState = 0;
      onopen: (() => void) | null = null;
      onclose: ((e: { code: number }) => void) | null = null;
      onmessage: ((e: { data: string }) => void) | null = null;
      onerror: (() => void) | null = null;
      constructor() {
        sockets.push(this);
      }
      send(): void {}
      close(): void {}
    }
    const reconnects = vi.fn();
    const unauthorized = vi.fn();
    const messages: unknown[] = [];
    const live = new LiveConnection(
      { onMessage: (m) => messages.push(m), onReconnect: reconnects, onUnauthorized: unauthorized },
      { WebSocketImpl: FakeSocket as unknown as typeof WebSocket, url: "ws://x", minDelayMs: 10, maxDelayMs: 10 },
    );
    live.start();
    sockets[0]!.readyState = 1;
    sockets[0]!.onopen!();
    sockets[0]!.onmessage!({ data: JSON.stringify({ type: "hello" }) });
    expect(messages).toEqual([{ type: "hello" }]);
    sockets[0]!.onclose!({ code: 1006 });
    await vi.advanceTimersByTimeAsync(50);
    expect(sockets).toHaveLength(2);
    sockets[1]!.readyState = 1;
    sockets[1]!.onopen!();
    expect(reconnects).toHaveBeenCalledOnce();
    sockets[1]!.onclose!({ code: 4401 });
    await vi.advanceTimersByTimeAsync(1000);
    expect(unauthorized).toHaveBeenCalledOnce();
    expect(sockets).toHaveLength(2);
    live.stop();
    vi.useRealTimers();
  });
});

describe("api client", () => {
  it("fetches the CSRF token once and sends it on mutating requests only", async () => {
    const calls: { url: string; method: string; headers: Record<string, string> }[] = [];
    configureApi({
      baseUrl: "",
      fetch: async (url, init) => {
        calls.push({ url, method: init?.method ?? "GET", headers: (init?.headers ?? {}) as Record<string, string> });
        if (url === "/api/auth/csrf") return new Response(JSON.stringify({ token: "tok" }), { status: 200 });
        if (init?.method === "POST") return new Response(null, { status: 204 });
        return new Response(JSON.stringify({ user: null }), { status: 200 });
      },
    });
    await request("GET /api/auth/me");
    expect(calls.map((c) => c.url)).toEqual(["/api/auth/me"]);
    await request("POST /api/auth/logout");
    await request("POST /api/auth/logout");
    expect(calls.filter((c) => c.url === "/api/auth/csrf")).toHaveLength(1);
    expect(calls.filter((c) => c.method === "POST").every((c) => c.headers["x-csrf-token"] === "tok")).toBe(true);
  });
  it("throws ApiError with the server's body", async () => {
    configureApi({
      fetch: async (url) =>
        url === "/api/auth/csrf"
          ? new Response(JSON.stringify({ token: "t" }), { status: 200 })
          : new Response(JSON.stringify({ statusCode: 409, code: "conflict", message: "exists" }), { status: 409 }),
    });
    await expect(request("POST /api/auth/logout")).rejects.toMatchObject({ status: 409, code: "conflict", message: "exists" });
    await expect(request("POST /api/auth/logout")).rejects.toBeInstanceOf(ApiError);
  });
});
