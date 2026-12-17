# FlowBAT modernization: session handoff (2026-12-15)

Read this first when resuming. The full approved plan is in `docs/modernization/PLAN.md`.

## Decisions already made by the user
- **Goal:** make FlowBAT (Meteor 1.6, from 2018) run on **Ubuntu 26.04 server**.
- **Two competing implementations**, built by separate agents and compared at the end:
  - **Plan A:** upgrade in place to Meteor 3. **Keep CoffeeScript.** Branch `modernize/meteor3`.
  - **Plan B:** rewrite in **TypeScript, Fastify and Vue 3** (Vite, Pinia), keeping the MongoDB data model, including existing Meteor user password hashes. Branch `modernize/rewrite-fastify-vue`.
- **MongoDB:** MongoDB 8 in a **Docker container** (single-node replica set `rs0`, bound to 127.0.0.1).
- **Support scripts in scope:**
  - the FlowBAT installer
  - the SiLK/YAF build scripts
  - the HTTPS proxy script
  - removing legacy items (CentOS 6, SO.tar.gz, private/bundle, smart.*, empty packages/)
- **Shared work:** Track C, the common SiLK/infra tooling and SiLK command parity fixtures, on branch `modernize/common-silk`.

## Agreed execution order
1. **Track C:** one agent in a git worktree. Claude reviews the result and commits it.
2. **Plans A and B in parallel:** background agents, each in its own worktree branched from Track C. Plan B is split into three agents: `packages/core` first, then `apps/server` and `apps/web` in parallel. That makes about five agents in total.
3. **Comparison:** run the verification checklist and record the comparison criteria from PLAN.md for both branches.
4. **Final install test:** run it on a real Ubuntu 26.04 system (a separate WSL distro or VM). This dev box is 24.04.

## Environment facts (as of 2026-12-15)
- **Host:** WSL2, Ubuntu 24.04, 24 cores, 31 GB RAM, systemd enabled.
- **Passwordless sudo** is configured for the user.
- **Repo location:** moving from `/mnt/c/temp/FlowBAT` to `~/src/FlowBAT` (Linux filesystem) for speed.
- **Not installed yet:** node, npm, meteor and gh. Agents should install Node 22 (NodeSource or Ubuntu package) as needed.
- **Docker still needs fixing.** The `docker` command found on PATH is Docker Desktop's *Windows* CLI, and it reports "could not be found in this WSL 2 distro", so the daemon is not reachable from Linux. Fix it in one of two ways:
  - enable Docker Desktop → Settings → Resources → WSL integration for this distro, or
  - install `docker.io` natively in WSL (`sudo apt install docker.io && sudo usermod -aG docker $USER`) and make sure the Linux `docker` comes before the Windows one on PATH.

  Check with `docker run --rm hello-world`.

## Status (updated 2026-12-17)
- Git identity for these repos: David Pryke <david@pryke.us> (repo-local config).
- **Track C is complete and committed.** `modernize/parity-fixtures` is merged into `modernize/common-silk`. Plans A and B branch from `modernize/common-silk`.
- SiLK sources: official CERT tarballs in `~/src/silk-src` (libfixbuf 2.5.4, YAF 2.20.3, SiLK 3.24.2), all with verified SHA-256. The mirror fallback has been removed.
- Host: SiLK and YAF are rebuilt from the official tarballs. Test data is in `/data`, sensor S0, 2011/01/25 18:52–18:57 UTC, 1241 records (see `support/README.md`). The `flowbat-mongo` container is running with `MONGO_URL=mongodb://127.0.0.1:27017/flowbat?replicaSet=rs0&directConnection=true`.
- Docker from the main Claude session needs `sg docker -c`.
- See the security addendum at the end of PLAN.md: both plans must fix the command-injection issues.
- **Next:** Plan A and Plan B (core first, then server and web in parallel), in worktrees `~/src/FlowBAT-A`, `~/src/FlowBAT-B`.
