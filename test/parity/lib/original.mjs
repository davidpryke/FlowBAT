// Loads the ORIGINAL FlowBAT CoffeeScript sources (read-only) into a Node `vm`
// context with minimal Meteor stubs, so that golden fixtures can be produced by
// the exact code that shipped in FlowBAT v1.5.3.
//
// Nothing under lib/, common/ or server/ is modified; files are read from disk
// and compiled in memory with the npm `coffeescript` package (bare mode, which
// is what Meteor's coffeescript plugin effectively does for app files: `share`
// is a file-external variable).

import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import crypto from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const CoffeeScript = require("coffeescript");

const here = path.dirname(fileURLToPath(import.meta.url));
export const PARITY_DIR = path.resolve(here, "..");
// Snapshot of the original FlowBAT 1.5.3 sources the fixtures were generated from.
export const REPO_ROOT = path.resolve(PARITY_DIR, "original");

// Fixed clock used for every fixture. Chosen so that hour/day/month boundaries
// are crossed by the "Day"/"Week"/"Month" start-date offsets.
export const FROZEN_TIME_ISO = "2024-03-01T00:30:15.250Z";
export const FROZEN_TIME_MS = Date.parse(FROZEN_TIME_ISO);
export const FAKE_PWD = "/opt/flowbat";

// Load order mirrors Meteor's: lib/compatibility first, then lib/, then common/.
export const SOURCE_FILES = [
  "lib/compatibility/moment.js",
  "lib/compatibility/underscore.string.js",
  "lib/app.coffee",
  "lib/regexps.coffee",
  "lib/transformations.coffee",
  "common/configs.defaults.coffee",
  "common/ipsets.defaults.coffee",
  "common/ipsets.hooks.coffee",
  "common/queries.defaults.coffee",
  "common/queries.hooks.coffee",
  "common/tuples.defaults.coffee",
  "common/tuples.hooks.coffee",
  "common/users.defaults.coffee",
];
export const EXECUTION_FILE = "server/execution.coffee";

export function sourceHashes() {
  const out = {};
  for (const f of [...SOURCE_FILES, EXECUTION_FILE]) {
    const buf = fs.readFileSync(path.join(REPO_ROOT, f));
    out[f] = crypto.createHash("sha256").update(buf).digest("hex");
  }
  return out;
}

function compile(file) {
  const src = fs.readFileSync(path.join(REPO_ROOT, file), "utf8");
  if (file.endsWith(".coffee")) {
    return CoffeeScript.compile(src, { bare: true, filename: file });
  }
  return src;
}

// --- tiny in-memory collection with collection-hooks-like API -------------
function makeCollection(ctx, name, log) {
  const docs = new Map();
  const hooks = { before: { insert: [], update: [] }, after: { insert: [], update: [] } };
  const reg = (phase, kind) => (fn) => { hooks[phase][kind].push(fn); };
  const col = {
    _name: name,
    _docs: docs,
    _hooks: hooks,
    before: { insert: reg("before", "insert"), update: reg("before", "update") },
    after: { insert: reg("after", "insert"), update: reg("after", "update") },
    allow() {},
    deny() {},
    find() {
      return { count: () => 0, fetch: () => [], forEach() {} };
    },
    findOne(id, options = {}) {
      const key = typeof id === "object" && id !== null ? undefined : id;
      let doc = key === undefined ? docs.values().next().value : docs.get(key);
      if (!doc) return undefined;
      doc = ctx._clone(doc);
      return options.transform ? options.transform(doc) : doc;
    },
    insert(doc) {
      for (const h of hooks.before.insert) h.call({}, null, doc);
      docs.set(doc._id, doc);
      log.push({ op: "insert", collection: name, _id: doc._id });
      return doc._id;
    },
    update(id, modifier) {
      log.push({ op: "update", collection: name, _id: id, modifier: ctx._clone(modifier) });
      const doc = docs.get(id);
      if (doc && modifier && modifier.$set) Object.assign(doc, modifier.$set);
      return 1;
    },
    upsert() {},
    remove() {},
  };
  return col;
}

// Synchronous stand-in for `fibers/future` (execution.coffee only).
function makeFutureClass() {
  class Future {
    constructor() { this.done = false; this.value = undefined; this.error = undefined; this.cbs = []; }
    return(v) { this.done = true; this.value = v; this.cbs.splice(0).forEach((cb) => cb(undefined, v)); }
    throw(e) { this.done = true; this.error = e; this.cbs.splice(0).forEach((cb) => cb(e)); }
    resolve(cb) { if (this.done) cb(this.error, this.value); else this.cbs.push(cb); }
    wait() {
      if (!this.done) throw new Error("parity harness: Future not resolved synchronously");
      if (this.error) throw this.error;
      return this.value;
    }
    static wrap(fn) {
      return (...args) => {
        const f = new Future();
        fn(...args, (err, res) => (err ? f.throw(err) : f.return(res)));
        return f;
      };
    }
    static wait(list) { for (const f of list) if (!f.done) throw new Error("parity harness: Future.wait on unresolved future"); }
  }
  return Future;
}

/**
 * Create a fresh sandbox with the original code loaded.
 * @param {object} opts
 * @param {boolean} [opts.withExecution] also load server/execution.coffee
 * @param {(cmd:string)=>{err?:any,stdout?:string,stderr?:string}} [opts.exec] responder for child_process.exec
 */
export function loadOriginal(opts = {}) {
  const trace = { exec: [], writes: [], db: [] };
  let randomCounter = 0;
  const ctx = vm.createContext({});
  // Frozen clock inside the sandbox realm (so `instanceof Date` keeps working).
  vm.runInContext(
    `(function (FIXED) {
       const RealDate = Date;
       class FrozenDate extends RealDate {
         constructor(...a) { if (a.length === 0) super(FIXED); else super(...a); }
         static now() { return FIXED; }
       }
       Object.defineProperty(FrozenDate, "name", { value: "Date" });
       globalThis.Date = FrozenDate;
       globalThis.global = globalThis;
       globalThis._clone = (v) => v === undefined ? v : JSON.parse(JSON.stringify(v));
     })(${FROZEN_TIME_MS});`,
    ctx,
  );

  const silentConsole = { log() {}, warn() {}, error() {}, info() {} };
  const methods = {};
  const execResponder = opts.exec || (() => ({}));
  const Future = makeFutureClass();

  Object.assign(ctx, {
    console: silentConsole,
    share: {},
    process: { env: { PWD: FAKE_PWD } },
    Random: { id: () => "RandomId" + String(++randomCounter).padStart(9, "0") },
    Match: {
      Error: class MatchError extends Error {},
      Where: (fn) => fn,
      Optional: (x) => x,
      OneOf: (...x) => x,
      Integer: "Integer",
      App: {},
    },
    check: () => true,
    Meteor: {
      settings: { public: { isDebug: false } },
      isServer: true,
      isClient: false,
      userId: () => null,
      methods: (obj) => Object.assign(methods, obj),
      bindEnvironment: (fn) => fn,
      Error: class MeteorError extends Error {
        constructor(error, reason) { super(reason || String(error)); this.error = error; this.reason = reason; }
      },
    },
    Npm: {
      require: (name) => {
        if (name === "fs") {
          return { writeFile: (file, data, cb) => { trace.writes.push({ file, data }); cb(null); } };
        }
        if (name === "child_process") {
          return {
            exec: (cmd, cb) => {
              trace.exec.push(cmd);
              const r = execResponder(cmd) || {};
              cb(r.err || null, r.stdout || "", r.stderr || "");
            },
          };
        }
        if (name === "fibers/future") return Future;
        throw new Error("parity harness: unexpected Npm.require(" + name + ")");
      },
    },
  });

  // underscore 1.x from npm (Meteor shipped its own 1.x fork; the functions
  // used here — extend, defaults, clone, intersection, difference, compact,
  // bind, isFunction, each — behave identically).
  const underscoreSrc = fs.readFileSync(require.resolve("underscore/underscore-umd.js"), "utf8");
  vm.runInContext(underscoreSrc, ctx, { filename: "underscore-umd.js" });

  ctx.share.Configs = makeCollection(ctx, "configs", trace.db);
  ctx.share.Queries = makeCollection(ctx, "queries", trace.db);
  ctx.share.IPSets = makeCollection(ctx, "ipsets", trace.db);
  ctx.share.Tuples = makeCollection(ctx, "tuples", trace.db);
  ctx.Meteor.users = makeCollection(ctx, "users", trace.db);

  const files = opts.withExecution ? [...SOURCE_FILES, EXECUTION_FILE] : SOURCE_FILES;
  for (const f of files) {
    vm.runInContext(compile(f), ctx, { filename: f });
  }

  return {
    ctx,
    share: ctx.share,
    Meteor: ctx.Meteor,
    methods,
    trace,
    /** JSON value -> sandbox-realm value */
    toSandbox: (v) => (v === undefined ? v : ctx._clone(v)),
  };
}
