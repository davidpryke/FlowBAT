// The shell runner used by ExecutionService (API.md §3.3): `/bin/sh -c <cmd>`,
// stdout/stderr trimmed like the original `Process.exec` callbacks.

import { execFile } from "node:child_process";

export interface RunResult {
  stdout: string;
  stderr: string;
  /** 0 on success, else the exit code (or 1 when the process was killed / could not start). */
  code: number;
}

export type Runner = (command: string) => Promise<RunResult>;

export const MAX_BUFFER = 256 * 1024 * 1024;

export function createShellRunner(opts: { timeoutMs?: number; env?: NodeJS.ProcessEnv } = {}): Runner {
  return (command) =>
    new Promise((resolve) => {
      execFile(
        "/bin/sh",
        ["-c", command],
        { maxBuffer: MAX_BUFFER, timeout: opts.timeoutMs ?? 0, env: opts.env ?? process.env, encoding: "utf8" },
        (err, stdout, stderr) => {
          let code = 0;
          let errText = String(stderr ?? "").trim();
          if (err) {
            const c = (err as NodeJS.ErrnoException & { code?: unknown }).code;
            code = typeof c === "number" ? c : 1;
            if (!errText && typeof c === "string") errText = err.message;
          }
          resolve({ stdout: String(stdout ?? "").trim(), stderr: errText, code });
        },
      );
    });
}
