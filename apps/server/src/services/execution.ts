// Async port of server/execution.coffee (API.md §3.2-3.5).
//
// Everything that touches the outside world is injected (repository, shell
// runner, file writer, id generator), so the parity adapter
// (test/parity/adapters/server.mjs) can drive this exact class with an
// in-memory repository and scripted command output.
//
// Deliberate differences from 1.5.3 (all recorded in test/parity/deviations/server.json):
//  - A stale IP set or tuple file always triggers its rebuild AND a new rwfilter
//    run. The original returned early after the IP-set step when the query input
//    was fresh, so a stale tuple file was never rebuilt, and a rebuilt IP set did
//    not re-run rwfilter (golden exec-local-ipsets, exec-ssh-default-identity).
//  - The set's text file is written (awaited) before scp/rwsetbuild read it.
//  - A missing IP set / tuple file is an error message instead of a crash.
//  - The "Error opening file" retry happens at most once. It also covers an IP
//    set / tuple file whose .rws/.tuple is gone although the database calls it
//    fresh (migrated database, PrivateTmp, reboot): the sets are rebuilt.
//  - checkConnection really runs rwfilter (the original's quick query was never
//    input-stale, so it ran nothing: golden exec-check-connection).
//  - tempdir(config) is used everywhere (no `undefined/<id>.rwf`).
//  - getRwfToken re-runs the input stage once when the cached .rwf has been
//    cleaned up (`cp`/`scp` reports "No such file").
//  - At most one run per query is in flight; obsolete results are discarded.

import type { CommandProfile, ConfigDoc, IPSetDoc, QueryDoc } from "@flowbat/core";
import {
  copyRwfForDownloadCommand,
  executionResultSet,
  inputCommand,
  inputOptions,
  ipsetRebuildCommands,
  outputCommand,
  randomId,
  setTextFile,
  tempdir,
  tupleRebuildCommands,
} from "@flowbat/core";

import type { Runner } from "../run.js";

export type SetCollection = "ipsets" | "tuples";

/** What ExecutionService reads and writes. MongoExecutionRepository is the real one. */
export interface ExecutionRepository {
  getConfig(): Promise<ConfigDoc | null>;
  getQuery(id: string): Promise<QueryDoc | null>;
  /** The owner's `profile`, or null when the user no longer exists. */
  getProfile(userId: string): Promise<CommandProfile | null>;
  getSet(collection: SetCollection, id: string): Promise<IPSetDoc | null>;
  updateQuery(id: string, $set: Record<string, unknown>): Promise<void>;
  updateSet(collection: SetCollection, id: string, $set: Record<string, unknown>): Promise<void>;
}

export interface ExecutionDeps {
  repo: ExecutionRepository;
  run: Runner;
  writeFile: (file: string, data: string) => Promise<void>;
  /**
   * Local mode: create the SiLK temp dir (config.dataTempdir) if missing. The
   * service runs with PrivateTmp, so a /tmp/<subdir> from a migrated 1.5.3 config
   * never exists on the new box.
   */
  ensureTempdir?: (dir: string) => Promise<void>;
  /** QueryService.create (checkConnection inserts a quick query through it). */
  createQuery: (userId: string, fields: Partial<QueryDoc>) => Promise<QueryDoc>;
  /** Where getRwfToken copies the .rwf (FLOWBAT_DOWNLOAD_DIR). */
  downloadDir: string;
  /** Download token generator (default randomId()). */
  generateToken?: () => string;
  log?: { error: (obj: unknown, msg?: string) => void; debug?: (obj: unknown, msg?: string) => void };
}

export interface ExecResult {
  result: string;
  error: string;
  code: number;
}

const EMPTY: ExecResult = { result: "", error: "", code: 0 };
/** rwfilter could not open an IP set (.rws) or tuple file (.tuple). */
const MISSING_SET_FILE = /Error opening file '[^']*\.(rws|tuple)'/;
const NOT_FOUND_LABEL: Record<SetCollection, string> = { ipsets: "IP set", tuples: "Tuple file" };

interface InFlight {
  promise: Promise<void>;
  pending: boolean;
}

export class ExecutionFailure extends Error {
  constructor(
    public readonly stderr: string,
    public readonly code: number,
  ) {
    super(stderr);
  }
}

export class ExecutionService {
  private readonly inflight = new Map<string, InFlight>();
  private readonly versions = new Map<string, number>();

  constructor(private readonly deps: ExecutionDeps) {}

  // ------------------------------------------------------------ versions (API.md §3.2)

  version(queryId: string): number {
    return this.versions.get(queryId) ?? 0;
  }

  /** QueryService.update calls this (before writing) when the update is execution-relevant. */
  bumpVersion(queryId: string): void {
    this.versions.set(queryId, this.version(queryId) + 1);
  }

  forget(queryId: string): void {
    this.versions.delete(queryId);
  }

  isRunning(queryId: string): boolean {
    return this.inflight.has(queryId);
  }

  /** Resolves once no run is in flight (tests, shutdown). */
  async whenIdle(): Promise<void> {
    while (this.inflight.size) await Promise.allSettled([...this.inflight.values()].map((f) => f.promise));
  }

  // ------------------------------------------------------------ load (API.md §3.3)

  /**
   * The after-update hook: run the query and store its result. At most one run
   * per query is in flight; a call during a run marks it pending. The returned
   * promise settles when this query's runs (including reruns) are done; callers
   * in request handlers do not await it.
   */
  load(query: QueryDoc): Promise<void> {
    const current = this.inflight.get(query._id);
    if (current) {
      current.pending = true;
      return current.promise;
    }
    const entry: InFlight = { pending: false, promise: Promise.resolve() };
    this.inflight.set(query._id, entry);
    entry.promise = this.drive(structuredClone(query), entry);
    return entry.promise;
  }

  private async drive(first: QueryDoc, entry: InFlight): Promise<void> {
    const id = first._id;
    let query: QueryDoc | null = first;
    try {
      while (query) {
        entry.pending = false;
        let outcome: "written" | "discarded";
        try {
          outcome = await this.runOnce(query);
        } catch (err) {
          this.deps.log?.error({ err, queryId: id }, "query execution crashed");
          await this.deps.repo
            .updateQuery(id, executionResultSet("", errorMessage(err), 255))
            .catch((e: unknown) => this.deps.log?.error({ err: e }, "could not store execution error"));
          outcome = "written";
        }
        if (outcome === "written" && !entry.pending) break;
        // Discarded, or another update arrived meanwhile: re-read and run again if still stale.
        // Loop until a read completes with no new load() request during it, so an
        // update whose write finished during the read is never missed.
        do {
          entry.pending = false;
          const fresh: QueryDoc | null = await this.deps.repo.getQuery(id);
          query = fresh?.isOutputStale === true ? fresh : null;
        } while (entry.pending);
      }
    } finally {
      this.inflight.delete(id);
    }
  }

  private async runOnce(query: QueryDoc): Promise<"written" | "discarded"> {
    const { repo } = this.deps;
    const id = query._id;
    const startVersion = this.version(id);
    const config = (await repo.getConfig()) ?? { _id: "Default" };
    if (!inputOptions(query, config)) {
      if (this.version(id) !== startVersion) return "discarded";
      await repo.updateQuery(id, { isInputStale: false, isOutputStale: false });
      return "written";
    }
    const profile = await repo.getProfile(query.ownerId);
    if (!profile) {
      // The owner is gone: unschedule and stop.
      await repo.updateQuery(id, { executingInterval: 0, executingAt: null, isInputStale: false, isOutputStale: false });
      return "written";
    }
    const r = await this.loadQueryResult(query, config, profile);
    if (this.version(id) !== startVersion) return "discarded";
    await repo.updateQuery(id, executionResultSet(r.result, r.error, r.code));
    if (this.version(id) !== startVersion) {
      // An execution-relevant update landed while the result was being written; its
      // stale flags may have been overwritten. Restore them and run again.
      await repo.updateQuery(id, { isInputStale: true, isOutputStale: true });
      return "discarded";
    }
    return "written";
  }

  /**
   * loadQueryResult: input stage, then the output command, with one "Error opening
   * file" retry: for the cached .rwf (output stage) or for an IP set / tuple file
   * that the database calls fresh but whose .rws/.tuple is gone (input stage:
   * migrated database, PrivateTmp, reboot, temp cleanup).
   */
  async loadQueryResult(query: QueryDoc, config: ConfigDoc, profile: CommandProfile): Promise<ExecResult> {
    const q = { ...query };
    let rebuildSets = false;
    for (let retries = 0; ; retries++) {
      const input = await this.executeQuery(q, config, profile, { rebuildSets });
      if (input.error) {
        if (retries < 1 && MISSING_SET_FILE.test(input.error)) {
          rebuildSets = true;
          q.isInputStale = true;
          continue;
        }
        return input;
      }
      const command = outputCommand(q, config, profile);
      if (command === undefined) return { result: "", error: `Unknown output type "${String(q.output)}"`, code: 255 };
      const out = await this.deps.run(command);
      if (out.stderr.includes("Error opening file") && retries < 1) {
        // The cached .rwf was cleaned up: rebuild it once.
        q.isInputStale = true;
        continue;
      }
      return { result: out.stdout, error: out.stderr, code: out.code };
    }
  }

  // ------------------------------------------------------------ executeQuery (API.md §3.4)

  async executeQuery(
    query: QueryDoc,
    config: ConfigDoc,
    profile: CommandProfile,
    opts: { rebuildSets?: boolean } = {},
  ): Promise<ExecResult> {
    if (!config.isSSH && this.deps.ensureTempdir) {
      try {
        await this.deps.ensureTempdir(tempdir(config));
      } catch (err) {
        return { result: "", error: `Cannot create the SiLK temp directory ${tempdir(config)}: ${(err as Error).message}`, code: 255 };
      }
    }
    const errors: string[] = [];
    let isIpsetStale = false;
    for (const field of ["dipSet", "sipSet", "anySet"] as const) {
      const setId = query[field];
      if (!query[`${field}Enabled`] || !setId) continue;
      if (await this.refreshSet("ipsets", setId, config, errors, opts.rebuildSets)) isIpsetStale = true;
    }
    if (errors.length) return { result: "", error: errors.join("\n"), code: 255 };

    let isTupleStale = false;
    if (query.tupleFileEnabled && query.tupleFile) {
      isTupleStale = await this.refreshSet("tuples", query.tupleFile, config, errors, opts.rebuildSets);
    }
    if (errors.length) return { result: "", error: errors.join("\n"), code: 255 };

    if (!query.isInputStale && !isIpsetStale && !isTupleStale) return { ...EMPTY };

    const r = await this.deps.run(inputCommand(query, config, profile));
    // rwfilter reports filtered records on stderr ("Rejected ..."); that is not an error.
    const error = r.stderr.includes("Rejected") ? "" : r.stderr;
    return { result: r.stdout, error, code: r.code };
  }

  /** Rebuild one set if it is stale. Returns true when it was stale. Errors go into `errors`. */
  private async refreshSet(
    collection: SetCollection,
    setId: string,
    config: ConfigDoc,
    errors: string[],
    force = false,
  ): Promise<boolean> {
    const { repo, run, writeFile } = this.deps;
    const set = await repo.getSet(collection, setId);
    if (!set) {
      errors.push(`${NOT_FOUND_LABEL[collection]} ${setId} not found`);
      return false;
    }
    if (!set.isOutputStale && !force) return false;
    const commands =
      collection === "ipsets" ? ipsetRebuildCommands(config, set._id) : tupleRebuildCommands(config, set._id);
    try {
      await writeFile(setTextFile(set._id), set.contents);
    } catch (err) {
      errors.push(errorMessage(err));
      return true;
    }
    const step = async (command: string): Promise<number> => {
      const r = await run(command);
      if (r.stderr) errors.push(r.stderr);
      else if (r.code !== 0) errors.push(`${command.split(" ", 1)[0]}: exit code ${r.code}`);
      return r.code;
    };
    if (commands.scp) await step(commands.scp);
    await step(commands.rm);
    if ((await step(commands.build)) === 0) await repo.updateSet(collection, set._id, { isOutputStale: false });
    return true;
  }

  // ------------------------------------------------------------ methods (API.md §3.5)

  /** loadDataForCSV: whole result (startRecNum 1, no row limit), no DB writes. Throws ExecutionFailure. */
  async csv(query: QueryDoc): Promise<{ output: string; result: string }> {
    const config = (await this.deps.repo.getConfig()) ?? { _id: "Default" };
    const r = await this.loadQueryResult({ ...query, startRecNum: 1 }, config, { numRecs: 0 });
    if (r.error) throw new ExecutionFailure(r.error, r.code);
    return { output: String(query.output), result: r.result };
  }

  /** getRwfToken: make sure the .rwf exists, copy it to the download dir, return the token. */
  async rwfToken(query: QueryDoc): Promise<string> {
    const { repo, run } = this.deps;
    const config = (await repo.getConfig()) ?? { _id: "Default" };
    const profile = (await repo.getProfile(query.ownerId)) ?? { numRecs: 10 };
    const token = (this.deps.generateToken ?? randomId)();
    const q = { ...query };
    for (let attempt = 0; ; attempt++) {
      const input = await this.executeQuery(q, config, profile);
      if (input.error) throw new ExecutionFailure(input.error, input.code);
      const copy = await run(copyRwfForDownloadCommand(config, q._id, token, this.deps.downloadDir));
      if (!copy.stderr && copy.code === 0) return token;
      if (attempt === 0 && !q.isInputStale && /No such file/i.test(copy.stderr)) {
        q.isInputStale = true; // the cached .rwf was cleaned up
        continue;
      }
      throw new ExecutionFailure(copy.stderr || `copy failed with exit code ${copy.code}`, copy.code || 1);
    }
  }

  /**
   * checkConnection: insert a quick `--protocol=0-255` query and run its input
   * stage for real (forced input-stale). Returns rwfilter's stdout; throws
   * ExecutionFailure with stderr on error.
   */
  async checkConnection(userId: string): Promise<string> {
    const { repo } = this.deps;
    const query = await this.deps.createQuery(userId, { interface: "cmd", cmd: "--protocol=0-255", isQuick: true });
    const config = (await repo.getConfig()) ?? { _id: "Default" };
    const profile = (await repo.getProfile(userId)) ?? { numRecs: 10 };
    const r = await this.executeQuery({ ...query, isInputStale: true }, config, profile);
    if (r.error) throw new ExecutionFailure(r.error, r.code);
    return r.result;
  }
}

export function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}
