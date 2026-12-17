// ApiErrorBody everywhere (API.md §1 "Errors").

import type { ApiErrorBody, ApiErrorCode, ApiValidationIssue } from "@flowbat/core/api";
import type { FastifyError, FastifyInstance } from "fastify";
import { ZodError } from "zod";

export class ApiError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: ApiErrorCode,
    message: string,
    public readonly details?: ApiValidationIssue[],
  ) {
    super(message);
  }

  toBody(): ApiErrorBody {
    const body: ApiErrorBody = { statusCode: this.statusCode, code: this.code, message: this.message };
    if (this.details) body.details = this.details;
    return body;
  }
}

export const unauthorized = (message = "Not logged in"): ApiError => new ApiError(401, "unauthorized", message);
export const forbidden = (message = "Forbidden"): ApiError => new ApiError(403, "forbidden", message);
export const notFound = (message = "Not found"): ApiError => new ApiError(404, "not_found", message);
export const conflict = (message: string): ApiError => new ApiError(409, "conflict", message);
export const badRequest = (message: string): ApiError => new ApiError(400, "bad_request", message);
export const validation = (path: (string | number)[], message: string): ApiError =>
  new ApiError(400, "validation", message, [{ path, message }]);
export const executionFailed = (stderr: string, statusCode = 502): ApiError =>
  new ApiError(statusCode, "execution_failed", stderr);

export function zodToApiError(err: ZodError): ApiError {
  const details: ApiValidationIssue[] = err.issues.map((i) => ({
    path: i.path.map((p) => (typeof p === "number" ? p : String(p))),
    message: i.message,
  }));
  return new ApiError(400, "validation", details[0]?.message ?? "Invalid request", details);
}

const STATUS_CODES: Record<number, ApiErrorCode> = {
  400: "bad_request",
  401: "unauthorized",
  403: "forbidden",
  404: "not_found",
  409: "conflict",
  429: "rate_limited",
};

/** Convert anything thrown in a handler or hook into an ApiError. */
export function toApiError(err: unknown): ApiError {
  if (err instanceof ApiError) return err;
  if (err instanceof ZodError) return zodToApiError(err);
  const fe = err as Partial<FastifyError> & { statusCode?: number };
  const status = typeof fe?.statusCode === "number" ? fe.statusCode : 500;
  if (status === 429) return new ApiError(429, "rate_limited", "Too many requests, try again later");
  if (typeof fe?.code === "string" && fe.code.startsWith("FST_CSRF")) {
    return new ApiError(403, "forbidden", "Invalid or missing CSRF token");
  }
  if (status >= 400 && status < 500) {
    return new ApiError(status, STATUS_CODES[status] ?? "bad_request", fe.message || "Bad request");
  }
  return new ApiError(500, "internal", "Internal server error");
}

export function installErrorHandler(app: FastifyInstance): void {
  app.setErrorHandler((err, req, reply) => {
    const apiErr = toApiError(err);
    if (apiErr.statusCode >= 500 && apiErr.code === "internal") req.log.error({ err }, "unhandled error");
    void reply.status(apiErr.statusCode).type("application/json").send(apiErr.toBody());
  });
}
