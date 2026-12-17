// Typed fetch wrapper for the REST contract in @flowbat/core/api (API.md §1).
//  - paths come from buildPath(key, params)
//  - cookies: credentials "same-origin" (the session cookie flowbat.sid is httpOnly)
//  - CSRF: every non-GET request sends the token from GET /api/auth/csrf in x-csrf-token.
//    A 403 on a mutating request re-fetches the token once and retries, because the
//    server may rotate the CSRF secret when the session is regenerated (login, logout).
//  - non-2xx responses throw ApiError carrying the ApiErrorBody.

import { CSRF_HEADER, buildPath } from "@flowbat/core/api";
import type { ApiErrorBody, ApiErrorCode, BodyOf, EndpointKey, ParamsOf, ResponseOf } from "@flowbat/core/api";

export class ApiError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode;
  readonly body: ApiErrorBody;
  constructor(body: ApiErrorBody) {
    super(body.message);
    this.name = "ApiError";
    this.status = body.statusCode;
    this.code = body.code;
    this.body = body;
  }
}

export interface RequestOptions<K extends EndpointKey> {
  params?: ParamsOf<K>;
  body?: BodyOf<K>;
  signal?: AbortSignal;
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

let fetchImpl: FetchLike = (input, init) => globalThis.fetch(input, init);
let baseUrl = "";
let csrfToken: string | null = null;
let csrfPromise: Promise<string> | null = null;

/** Tests and the mock layer can swap the transport. */
export function configureApi(options: { fetch?: FetchLike; baseUrl?: string }): void {
  if (options.fetch) fetchImpl = options.fetch;
  if (options.baseUrl !== undefined) baseUrl = options.baseUrl;
  csrfToken = null;
  csrfPromise = null;
}

/** Forget the CSRF token (after login/logout the server may issue a new secret). */
export function resetCsrf(): void {
  csrfToken = null;
  csrfPromise = null;
}

export async function ensureCsrf(): Promise<string> {
  if (csrfToken) return csrfToken;
  csrfPromise ??= (async () => {
    const res = await fetchImpl(baseUrl + "/api/auth/csrf", { credentials: "same-origin" });
    if (!res.ok) throw await toError(res);
    const json = (await res.json()) as { token: string };
    csrfToken = json.token;
    return json.token;
  })().finally(() => {
    csrfPromise = null;
  });
  return csrfPromise;
}

async function toError(res: Response): Promise<ApiError> {
  let body: ApiErrorBody;
  try {
    const json = (await res.json()) as Partial<ApiErrorBody>;
    body = {
      statusCode: json.statusCode ?? res.status,
      code: (json.code ?? statusToCode(res.status)) as ApiErrorCode,
      message: json.message ?? res.statusText,
      ...(json.details ? { details: json.details } : {}),
    };
  } catch {
    body = { statusCode: res.status, code: statusToCode(res.status), message: res.statusText || "Request failed" };
  }
  return new ApiError(body);
}

function statusToCode(status: number): ApiErrorCode {
  switch (status) {
    case 400:
      return "bad_request";
    case 401:
      return "unauthorized";
    case 403:
      return "forbidden";
    case 404:
      return "not_found";
    case 409:
      return "conflict";
    case 429:
      return "rate_limited";
    case 502:
      return "execution_failed";
    default:
      return "internal";
  }
}

/** Listeners for 401 responses (the session store logs out locally). */
const unauthorizedListeners = new Set<() => void>();
export function onUnauthorized(listener: () => void): () => void {
  unauthorizedListeners.add(listener);
  return () => unauthorizedListeners.delete(listener);
}

export async function request<K extends EndpointKey>(key: K, options: RequestOptions<K> = {}): Promise<ResponseOf<K>> {
  const space = key.indexOf(" ");
  const method = key.slice(0, space);
  const path = buildPath(key, (options.params ?? {}) as Record<string, string>);
  const send = async (): Promise<Response> => {
    const headers: Record<string, string> = { accept: "application/json" };
    if (method !== "GET") headers[CSRF_HEADER] = await ensureCsrf();
    const init: RequestInit = { method, headers, credentials: "same-origin" };
    if (options.signal) init.signal = options.signal;
    if (options.body !== undefined) {
      headers["content-type"] = "application/json";
      init.body = JSON.stringify(options.body);
    }
    return fetchImpl(baseUrl + path, init);
  };
  let res = await send();
  if (res.status === 403 && method !== "GET") {
    // Possibly a stale CSRF token: refresh it and retry once.
    resetCsrf();
    res = await send();
  }
  if (!res.ok) {
    const error = await toError(res);
    if (error.status === 401 && key !== "POST /api/auth/login") unauthorizedListeners.forEach((l) => l());
    throw error;
  }
  if (res.status === 204) return undefined as ResponseOf<K>;
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as ResponseOf<K>;
}

/** Human-readable message of any thrown value. */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.body.details?.length) {
      return error.body.details.map((d) => (d.path.length ? d.path.join(".") + ": " : "") + d.message).join("\n");
    }
    return error.message;
  }
  if (error instanceof Error) return error.message;
  return String(error);
}
