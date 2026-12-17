// Port of share.Config (lib/transformations.coffee).
//
// Security addendum items 4 and 5: every config value is shell-quoted where it is
// used, and the remote command for ssh is single-quoted (the original nested it in
// unescaped double quotes, so `$(...)` and backticks expanded on the FlowBAT host).

import { shellQuote } from "./shellQuote.js";
import type { ConfigDoc } from "./types.js";

let defaultIdentityFile: string | undefined;

/**
 * The key used when config.identityFile is empty. The original used
 * `process.env.PWD + "/settings/identity"`; the server should call this at
 * startup with its real path (e.g. from FLOWBAT_SSH_IDENTITY).
 */
export function setDefaultIdentityFile(path: string | undefined): void {
  defaultIdentityFile = path;
}

export function getDefaultIdentityFile(): string {
  if (defaultIdentityFile !== undefined) return defaultIdentityFile;
  const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
  return String(env?.PWD) + "/settings/identity";
}

/** config.getIdentityFile() */
export function getIdentityFile(config: ConfigDoc): string {
  return config.identityFile ? config.identityFile : getDefaultIdentityFile();
}

/** config.getSSHOptions(): options shared by ssh and scp. */
export function getSSHOptions(config: ConfigDoc): string {
  return (
    "-o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o LogLevel=error -i " +
    shellQuote(getIdentityFile(config))
  );
}

/** `user@host` as one quoted shell word. */
export function sshDestination(config: ConfigDoc): string {
  return shellQuote(String(config.user) + "@" + String(config.host));
}

/** config.wrapCommand(command): run `command` on the SiLK host over ssh. */
export function wrapCommand(config: ConfigDoc, command: string): string {
  return (
    "ssh " +
    getSSHOptions(config) +
    " -p " +
    shellQuote(config.port) +
    " " +
    sshDestination(config) +
    " " +
    shellQuote(command)
  );
}

/**
 * The directory for .rwf/.rws/.tuple files: `config.dataTempdir or "/tmp"`, as
 * used by the original command builders.
 */
export function tempdir(config: ConfigDoc): string {
  return config.dataTempdir || "/tmp";
}
