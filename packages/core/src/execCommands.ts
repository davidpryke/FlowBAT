// The shell commands built inline by server/execution.coffee and server/cleanup.coffee,
// with every interpolated value shell-quoted (security addendum items 4-6).
// The server's ExecutionService runs these with `/bin/sh -c`; the parity
// harness compares them with golden.json's executionCases.
//
// One deliberate non-security change: the original used `config.dataTempdir`
// here but `config.dataTempdir or "/tmp"` in the query commands, so with no
// dataTempdir the .rws/.rwf paths disagreed (e.g. `cp undefined/<id>.rwf`).
// These builders use tempdir(config) everywhere.

import { getSSHOptions, tempdir, wrapCommand } from "./config.js";
import { shellQuote } from "./shellQuote.js";
import type { ConfigDoc } from "./types.js";

/** Where set contents are written on the FlowBAT host (and copied to, on the SiLK host). */
export const LOCAL_TMP_DIR = "/tmp";

const remote = (config: ConfigDoc, command: string): string => (config.isSSH ? wrapCommand(config, command) : command);

/** `/tmp/<setId>.txt`: the plain-text IP set / tuple contents. */
export const setTextFile = (setId: string): string => LOCAL_TMP_DIR + "/" + setId + ".txt";
/** `<tempdir>/<setId>.rws`: the rwsetbuild output used by --dipset/--sipset/--anyset. */
export const ipsetFile = (config: ConfigDoc, setId: string): string => tempdir(config) + "/" + setId + ".rws";
/** `<tempdir>/<tupleId>.tuple`: the file used by --tuple-file. */
export const tupleFile = (config: ConfigDoc, tupleId: string): string => tempdir(config) + "/" + tupleId + ".tuple";
/** `<tempdir>/<queryId>.rwf`: rwfilter's cached output. */
export const rwfFile = (config: ConfigDoc, queryId: string): string => tempdir(config) + "/" + queryId + ".rwf";

/** `scp ... <local> user@host:<local>`: copy a set's text file to the same path on the SiLK host (SSH mode only). */
export function scpUploadCommand(config: ConfigDoc, localPath: string): string {
  return (
    "scp " +
    getSSHOptions(config) +
    " -P " +
    shellQuote(config.port) +
    " " +
    shellQuote(localPath) +
    " " +
    shellQuote(String(config.user) + "@" + String(config.host) + ":" + localPath)
  );
}

/** `rm -f <path>` on the SiLK host. */
export function removeFileCommand(config: ConfigDoc, path: string): string {
  return remote(config, "rm -f " + shellQuote(path));
}

/** `rwsetbuild /tmp/<id>.txt <tempdir>/<id>.rws` on the SiLK host. */
export function rwsetbuildCommand(config: ConfigDoc, setId: string): string {
  return remote(config, "rwsetbuild " + shellQuote(setTextFile(setId)) + " " + shellQuote(ipsetFile(config, setId)));
}

/** `cat /tmp/<id>.txt > <tempdir>/<id>.tuple` on the SiLK host. */
export function tuplebuildCommand(config: ConfigDoc, tupleId: string): string {
  return remote(config, "cat " + shellQuote(setTextFile(tupleId)) + " > " + shellQuote(tupleFile(config, tupleId)));
}

/** The commands, in order, that rebuild one stale IP set (execution.coffee executeQuery). */
export function ipsetRebuildCommands(config: ConfigDoc, setId: string): { scp?: string; rm: string; build: string } {
  return {
    ...(config.isSSH ? { scp: scpUploadCommand(config, setTextFile(setId)) } : {}),
    rm: removeFileCommand(config, ipsetFile(config, setId)),
    build: rwsetbuildCommand(config, setId),
  };
}

/** The commands, in order, that rebuild one stale tuple file. */
export function tupleRebuildCommands(config: ConfigDoc, tupleId: string): { scp?: string; rm: string; build: string } {
  return {
    ...(config.isSSH ? { scp: scpUploadCommand(config, setTextFile(tupleId)) } : {}),
    rm: removeFileCommand(config, tupleFile(config, tupleId)),
    build: tuplebuildCommand(config, tupleId),
  };
}

/**
 * getRwfToken: copy `<tempdir>/<queryId>.rwf` to `<downloadDir>/<token>.rwf`
 * (scp from the SiLK host in SSH mode, cp locally otherwise).
 */
export function copyRwfForDownloadCommand(
  config: ConfigDoc,
  queryId: string,
  token: string,
  downloadDir = LOCAL_TMP_DIR,
): string {
  const dest = shellQuote(downloadDir + "/" + token + ".rwf");
  if (config.isSSH) {
    return (
      "scp " +
      getSSHOptions(config) +
      " -P " +
      shellQuote(config.port) +
      " " +
      shellQuote(String(config.user) + "@" + String(config.host) + ":" + rwfFile(config, queryId)) +
      " " +
      dest
    );
  }
  return "cp " + shellQuote(rwfFile(config, queryId)) + " " + dest;
}

/** cleanup.coffee / Queries.after.remove: delete a query's cached .rwf. */
export function removeRwfCommand(config: ConfigDoc, queryId: string): string {
  return removeFileCommand(config, rwfFile(config, queryId));
}

/** Download tokens are Random.id() values; /dump/:token must match this (closes a path traversal). */
export const DOWNLOAD_TOKEN_REGEX = /^[23456789ABCDEFGHJKLMNPQRSTWXYZabcdefghijkmnopqrstuvwxyz]{17}$/;
