// Regression tests for the 2026-12-17 security addendum (docs/modernization/PLAN.md).
// Each generated command is run through a REAL /bin/sh with PATH pointing at stub
// binaries: the SiLK tools, ssh, scp, etc. are no-ops, while `pwn`, `id` and
// `touch` record that they ran. After the fix, no payload may reach a shell
// unquoted, so the marker file must never exist. The ssh stub runs its last
// argument with /bin/sh -c, like the remote shell would.

import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  ConfigUpdateSchema,
  applyQueryDefaults,
  copyRwfForDownloadCommand,
  filterOptions,
  inputCommand,
  ipsetRebuildCommands,
  isBannedOptionName,
  outputCommand,
  removeRwfCommand,
  shellQuote,
  tupleRebuildCommands,
  wrapCommand,
} from "../src/index.js";
import type { ConfigDoc, QueryDoc } from "../src/index.js";

const dir = mkdtempSync(join(tmpdir(), "flowbat-sec-"));
const marker = join(dir, "PWNED");
const sshLog = join(dir, "ssh-last-arg");

const NOOP = [
  "rwfilter",
  "rwcut",
  "rwsort",
  "rwstats",
  "rwcount",
  "rwp2yaf2silk",
  "rwsetbuild",
  "sort",
  "head",
  "tail",
  "cat",
  "rm",
  "cp",
  "scp",
];
const PWN = ["pwn", "id", "touch"];

beforeAll(() => {
  const bin = join(dir, "bin");
  execFileSync("/bin/mkdir", ["-p", bin, join(dir, "tmp")]);
  const write = (name: string, body: string): void => {
    writeFileSync(join(bin, name), "#!/bin/sh\n" + body + "\n");
    chmodSync(join(bin, name), 0o755);
  };
  for (const n of NOOP) write(n, "exit 0");
  for (const n of PWN) write(n, `echo "$0 $*" >> "${marker}"`);
  write("ssh", `for last; do :; done\nprintf '%s' "$last" > "${sshLog}"\nexec /bin/sh -c "$last"`);
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));
beforeEach(() => {
  rmSync(marker, { force: true });
  rmSync(sshLog, { force: true });
});

/** Run `command` with /bin/sh -c and the stub PATH; return whether any payload executed. */
function runInShell(command: string): boolean {
  try {
    execFileSync("/bin/sh", ["-c", command], {
      env: { PATH: join(dir, "bin") },
      cwd: dir,
      stdio: ["ignore", "ignore", "ignore"],
      timeout: 10_000,
    });
  } catch {
    // exit status is irrelevant (e.g. redirects into directories that do not exist)
  }
  return existsSync(marker);
}

const userId = "ParityUser1";
const baseQuery = (over: Partial<QueryDoc>): QueryDoc =>
  applyQueryDefaults({ _id: "QueryAAAAAAAAAAAA", ...over }, { userId, generateId: () => "x" });

const localConfig = (): ConfigDoc => ({
  _id: "Default",
  isSSH: false,
  siteConfigFile: "/usr/local/etc/silk.conf",
  dataRootdir: "/data",
  dataTempdir: join(dir, "tmp"),
});
const sshConfig = (): ConfigDoc => ({
  ...localConfig(),
  isSSH: true,
  host: "10.1.2.3",
  port: "22",
  user: "silk",
  identityFile: "/home/flowbat/.ssh/id_ed25519",
});
const profile = { numRecs: 10 };

function allCommands(query: QueryDoc, config: ConfigDoc, p: Record<string, unknown> = profile): string[] {
  const out = [inputCommand(query, config, p), inputCommand(query, config, p, true)];
  for (const output of ["rwcut", "rwstats", "rwcount"] as const) {
    for (const presentation of ["table", "chart"] as const) {
      const q = { ...query, output, presentation };
      out.push(outputCommand(q, config, p)!, outputCommand(q, config, p, true)!);
    }
  }
  return out;
}

function expectNoInjection(commands: string[]): void {
  for (const cmd of commands) expect(runInShell(cmd), `payload executed by:\n${cmd}`).toBe(false);
}

/** Every `--name` token in a command must not be a banned option under SiLK prefix matching. */
function expectNoBannedOptions(command: string): void {
  for (const m of command.matchAll(/--([A-Za-z0-9][^\s=]*)/g)) {
    expect(isBannedOptionName(m[1]!), `banned option --${m[1]} in: ${command}`).toBe(false);
  }
}

describe("harness sanity", () => {
  it("detects an unquoted payload", () => {
    expect(runInShell("rwfilter --x; pwn")).toBe(true);
  });
  it("the ssh stub executes the remote command", () => {
    expect(runInShell("ssh -p 22 h 'pwn'")).toBe(true);
  });
});

const PAYLOADS = ["$(pwn)", "`pwn`", "; pwn", "&& pwn", "| pwn", "\npwn\n", '"; pwn; "', "'; pwn; '", '\\"$(pwn)\\"'];

describe("addendum #1: rwstats builder options are filtered", () => {
  const fields = [
    "rwstatsDirection",
    "rwstatsCountModeValue",
    "rwstatsThresholdModeValue",
    "rwstatsPercentageModeValue",
    "rwstatsBinTime",
    "rwstatsPrimaryValue",
  ] as const;
  for (const config of [localConfig, sshConfig]) {
    const mode = config === sshConfig ? "ssh" : "local";
    for (const field of fields) {
      it(`${field} (${mode})`, () => {
        for (const payload of PAYLOADS) {
          const mode = field.includes("Threshold")
            ? "threshold"
            : field.includes("Percentage")
              ? "percentage"
              : "count";
          const q = baseQuery({
            interface: "builder",
            output: "rwstats",
            rwstatsMode: mode,
            rwstatsBinTimeEnabled: true,
            [field]: "x" + payload,
          });
          expectNoInjection([outputCommand(q, config(), profile)!, outputCommand(q, config(), profile, true)!]);
        }
      });
    }
    it(`rwstatsFields / rwstatsValues (${mode})`, () => {
      for (const payload of PAYLOADS) {
        const q = baseQuery({
          interface: "builder",
          output: "rwstats",
          rwstatsFields: ["sIP" + payload],
          rwstatsFieldsOrder: ["sIP" + payload],
          rwstatsValues: ["dIP" + payload],
          rwstatsValuesOrder: ["dIP" + payload],
        });
        expectNoInjection([outputCommand(q, config(), profile)!]);
      }
    });
  }
});

describe("addendum #2: newlines cannot separate commands", () => {
  it("filterOptions replaces line breaks", () => {
    expect(filterOptions("--sport=1\n--dport=2\r\n--sensor=3\u2028--type=4")).toBe(
      "--sport=1 --dport=2  --sensor=3 --type=4",
    );
    expect(filterOptions("--sport=1\t--dport=2")).toBe("--sport=1\t--dport=2");
  });
  for (const config of [localConfig, sshConfig]) {
    const mode = config === sshConfig ? "ssh" : "local";
    it(`cmd, exclusions and builder fields (${mode})`, () => {
      const qs = [
        baseQuery({ interface: "cmd", cmd: "--sport=80\npwn\n" }),
        baseQuery({ interface: "cmd", cmd: "--sport=80", exclusionsCmd: "--dport=22\npwn\n" }),
        baseQuery({ interface: "builder", sensorEnabled: true, sensor: "S0\npwn" }),
        baseQuery({
          interface: "builder",
          additionalExclusionsCmdEnabled: true,
          additionalExclusionsCmd: "--dport=1\npwn",
        }),
        baseQuery({ interface: "cmd", cmd: "--sport=80", output: "rwcount", rwcountCmd: "--bin-size=60\npwn" }),
        baseQuery({ interface: "cmd", cmd: "--sport=80", output: "rwstats", rwstatsCmd: "--fields=sip\npwn" }),
      ];
      for (const q of qs) expectNoInjection(allCommands(q, config()));
    });
  }
});

describe("addendum #3: banned options cannot be smuggled in", () => {
  const attempts = [
    "--pass=/tmp/out.rw",
    "--pass-dest=/tmp/out.rw",
    "--fail=/tmp/f",
    "--all=/tmp/a",
    "--python-ex=1",
    "--python-f /tmp/x.py",
    "--xarg=/tmp/list",
    "--print-stat",
    "--pm=x",
    "--dyn=/lib/x.so",
    "--plugin=/lib/x.so",
    "--pager=sh",
    "--output-path=/etc/passwd",
    "--copy-input=/tmp/c",
    "--PASS-DESTINATION=/tmp/x",
    "--pa%ss-destination=/tmp/x",
    "--pa\\ss=/tmp/x",
    "---pass=/tmp/x",
    "x--pmap=1",
    "--keep=--python-expr=1",
  ];
  it.each(attempts)("%s", (attempt) => {
    const filtered = filterOptions("--sport=80 " + attempt + " --dport=53");
    expectNoBannedOptions(filtered);
    expect(filtered).toContain("--sport=80");
    expect(filtered).toContain("--dport=53");
  });
  it("a banned option written without '=' loses its value token", () => {
    expect(filterOptions("--python-file /tmp/evil.py --keep")).toBe(" --keep");
  });
  it("in every place user options reach a command", () => {
    for (const a of attempts) {
      const q = baseQuery({
        interface: "cmd",
        cmd: "--sport=80 " + a,
        exclusionsCmd: a,
        rwstatsCmd: a,
        rwcountCmd: a,
        sortField: "bytes " + a,
      });
      for (const cmd of allCommands(q, localConfig())) expectNoBannedOptions(cmd.replace(/ --(pass|fail)=stdout/g, ""));
    }
  });
  it("legitimate options are untouched", () => {
    const legit = "--sport=80 --dport=443 --protocol=6 --aport=53 --any-address=10.0.0.1 --flags-all=S/SA --pmap-file";
    expect(filterOptions(legit)).toBe(
      "--sport=80 --dport=443 --protocol=6 --aport=53 --any-address=10.0.0.1 --flags-all=S/SA ",
    );
    expect(filterOptions("--fields=sip --count=5 --print-filenames --type=all")).toBe(
      "--fields=sip --count=5 --print-filenames --type=all",
    );
  });
});

describe("addendum #4: config values are validated and quoted", () => {
  const unsafe: Partial<ConfigDoc>[] = [
    { siteConfigFile: "/etc/silk.conf; pwn" },
    { siteConfigFile: "/etc/silk.conf`pwn`" },
    { dataRootdir: "/data $(pwn)" },
    { dataRootdir: "/data&&pwn" },
    { dataTempdir: "/tmp/x;pwn" },
    { dataTempdir: "/tmp/'$(pwn)'" },
    { identityFile: "/keys/id rsa;pwn" },
    { port: "22;pwn" },
    { port: "22 -o ProxyCommand=pwn" },
    { user: "silk$(pwn)" },
    { host: "h.example.org;pwn" },
    { host: "h`pwn`" },
  ];
  it.each(unsafe.map((u) => [JSON.stringify(u), u] as const))("%s never reaches a shell", (_label, over) => {
    for (const base of [localConfig, sshConfig]) {
      const config = { ...base(), ...over };
      const qs = [
        baseQuery({ interface: "cmd", cmd: "--sport=80", exclusionsCmd: "--dport=1", sortField: "bytes" }),
        baseQuery({
          interface: "builder",
          dipSetEnabled: true,
          dipSet: "SetAAAAAAAAAAAAAA",
          tupleFileEnabled: true,
          tupleFile: "TupAAAAAAAAAAAAA",
        }),
        baseQuery({ interface: "builder", output: "rwstats", rwstatsFields: ["sIP"] }),
        baseQuery({ interface: "cmd", cmd: "/data/x.pcap --sport=80" }),
      ];
      for (const q of qs) expectNoInjection(allCommands(q, config));
      expectNoInjection([
        ...Object.values(ipsetRebuildCommands(config, "SetAAAAAAAAAAAAAA")),
        ...Object.values(tupleRebuildCommands(config, "TupAAAAAAAAAAAAA")),
        copyRwfForDownloadCommand(config, "QueryAAAAAAAAAAAA", "TokenAAAAAAAAAAAA", join(dir, "tmp")),
        removeRwfCommand(config, "QueryAAAAAAAAAAAA"),
      ]);
    }
  });
  it.each(unsafe.map((u) => [JSON.stringify(u), u] as const))("%s is rejected on save", (_label, over) => {
    expect(ConfigUpdateSchema.safeParse(over).success).toBe(false);
  });
  it("valid configs are accepted and never need quoting", () => {
    const ok = {
      isSSH: true,
      host: "sensor-1.example.org",
      port: "2222",
      user: "silk",
      identityFile: "/etc/flowbat/id_ed25519",
      siteConfigFile: "/usr/local/etc/silk.conf",
      dataRootdir: "/data",
      dataTempdir: "/var/tmp/flowbat",
    };
    expect(ConfigUpdateSchema.parse(ok)).toEqual(ok);
    for (const v of Object.values(ok)) if (typeof v === "string") expect(shellQuote(v)).toBe(v);
    expect(ConfigUpdateSchema.safeParse({ host: "::1" }).success).toBe(true);
    expect(ConfigUpdateSchema.safeParse({ host: "-oProxyCommand=x" }).success).toBe(false);
    expect(ConfigUpdateSchema.safeParse({ port: "70000" }).success).toBe(false);
    expect(ConfigUpdateSchema.safeParse({ dataTempdir: "" }).success).toBe(false);
    expect(ConfigUpdateSchema.safeParse({ isSSH: true, host: "" }).success).toBe(false);
  });
});

describe("addendum #5: ssh remote commands are single-quoted", () => {
  it("the local shell passes the remote command through verbatim", () => {
    const remote = `echo "$(pwn)" \`pwn\` '; pwn; ' "\\"" $HOME`;
    const cmd = wrapCommand(sshConfig(), remote);
    runInShell(cmd); // the ssh stub then runs it "remotely", which may run pwn: that is the remote command's own content
    expect(readFileSync(sshLog, "utf8")).toBe(remote);
  });
  it("double quotes in options cannot break out", () => {
    const q = baseQuery({ interface: "cmd", cmd: '--sport=80" ; pwn ; "' });
    const cmd = inputCommand(q, sshConfig(), profile);
    expect(runInShell(cmd)).toBe(false);
  });
});

describe("addendum #6: ids and profile values", () => {
  it("unsafe ids are quoted everywhere", () => {
    for (const id of ["x;pwn", "a$(pwn)", "`pwn`", "a b"]) {
      for (const config of [localConfig, sshConfig]) {
        const q = baseQuery({
          _id: id,
          interface: "builder",
          dipSetEnabled: true,
          dipSet: id,
          sipSetEnabled: true,
          sipSet: id,
          anySetEnabled: true,
          anySet: id,
          tupleFileEnabled: true,
          tupleFile: id,
        });
        expectNoInjection(allCommands(q, config()));
        expectNoInjection([
          ...Object.values(ipsetRebuildCommands(config(), id)),
          ...Object.values(tupleRebuildCommands(config(), id)),
          copyRwfForDownloadCommand(config(), id, id, join(dir, "tmp")),
          removeRwfCommand(config(), id),
        ]);
      }
    }
  });
  it("rwcount head --lines is an integer sum", () => {
    const q = baseQuery({
      interface: "cmd",
      output: "rwcount",
      presentation: "table",
      startRecNum: "5" as unknown as number,
    });
    expect(outputCommand(q, localConfig(), { numRecs: 10 })).toContain("head --lines=14 | tail --lines=10");
    expectNoInjection(allCommands(q, localConfig(), { numRecs: "10;pwn" }));
    expectNoInjection(allCommands(q, localConfig(), { numRecs: "$(pwn)" }));
  });
});

describe("shellQuote round-trips through /bin/sh", () => {
  const samples = [
    "",
    "plain",
    "a b",
    "it's",
    "$(id)",
    "`id`",
    '"q"',
    "\\",
    "\n",
    "x'y'z",
    "--a=b",
    "ünïcödé",
    "*?[]{}~!#&|;<>",
  ];
  it.each(samples)("%j", (s) => {
    const out = execFileSync("/bin/sh", ["-c", "printf %s " + shellQuote(s)], { encoding: "utf8" });
    expect(out).toBe(s);
  });
});
