# FlowBAT

A web-based graphical front end to [CERT NetSA SiLK](https://tools.netsa.cert.org/silk/) for netflow and IPFIX analysis. You build `rwfilter` queries in a form or on a command line, then view the results as `rwcut` tables, `rwstats` top-N lists or `rwcount` time series, with charts. Queries can be pivoted, scheduled, exported to CSV or downloaded as `.rwf` files. SiLK can run on the FlowBAT host or on a remote box over SSH.

This is FlowBAT 2: a TypeScript rewrite of FlowBAT 1.5.3 (Meteor) for current Linux, targeting Ubuntu 26.04 server. It reads existing FlowBAT 1.5.3 MongoDB databases unchanged, including user accounts and passwords.

## Install (Ubuntu 26.04)

```bash
# 1. SiLK/YAF sources: download libfixbuf, yaf and silk from
#    https://tools.netsa.cert.org/releases/ into ~/silk-src (see support/README.md)
# 2. Install everything: SiLK + YAF collecting on eth0, MongoDB 8 in Docker,
#    FlowBAT as a systemd service, nginx HTTPS proxy
sudo ./support/install_flowbat_ubuntu.sh --silk-sensor eth0 --silk-src ~/silk-src --https flowbat.example.org
```

The installer builds FlowBAT and SiLK on the target machine, so give it about **4 GB of RAM while installing**. A VM with 2.2 GB stalled while installing (it was swapping hard). Once running, FlowBAT itself needs only about 120 MB, and MongoDB a few hundred more.

Run `./support/install_flowbat_ubuntu.sh --help` for all options: analysis-only SiLK, an existing MongoDB (`--mongo-url`), port, mail and Let's Encrypt. `--dry-run` shows what the installer would do without changing anything.

When it finishes, open the URL it prints. The first visit walks you through creating the admin account and the SiLK settings.

Upgrading from an older FlowBAT: see "Migrating from an old FlowBAT" in `support/README.md`. You take a `mongodump` on the old box with the old box's own tools (`mongodb-clients`; current MongoDB Database Tools cannot connect to the MongoDB 2.4-3.6 that 1.5.x used), then run `support/mongo-docker.sh --migrate-from <dump>`.

## Layout

| Path | Contents |
|---|---|
| `packages/core` | Shared TypeScript: query model, SiLK command builder, result parsing, validation schemas, API contract (`src/api.ts`) |
| `apps/server` | Fastify API, session auth, query execution (local or SSH), scheduler, live updates over WebSocket |
| `apps/web` | Vue 3 single-page app (Vite, Pinia, Bootstrap 5, Chart.js). No CDN, so it works offline |
| `support/` | SiLK/YAF build, MongoDB-in-Docker, nginx HTTPS and FlowBAT installer scripts |
| `test/parity` | Golden fixtures produced by the original 1.5.3 code, with the original sources it was generated from (`test/parity/original/`) |
| `docs/modernization` | Design notes: `PLAN.md`, `API.md` and progress logs |

## Development

Requires Node 22+, Docker and SiLK (`support/silk-build.sh`).

```bash
npm ci
./support/mongo-docker.sh          # MongoDB 8 on 127.0.0.1:27017
npm run dev -w @flowbat/server     # API on :3100 (environment variables: see docs/modernization/PROGRESS-B-server.md)
npm run dev -w @flowbat/web        # UI on :5173, proxies /api to :3100
```

Checks:

```bash
npm run typecheck && npm run lint && npm test   # unit, integration (needs Mongo + SiLK) and parity
npm run build && npm run e2e -w @flowbat/web    # Playwright end-to-end against the real server
npm run test:ssh -w @flowbat/server             # SSH mode, using a throwaway SiLK container
```

## Security changes since 1.5.3

FlowBAT 1.5.3 let any logged-in analyst run arbitrary shell commands on the server, and gave every analyst account admin rights. Both are fixed here. Every SiLK option and config value is filtered and shell-quoted, and analysts are no longer admins. The full list, with the command-line differences from 1.5.3, is in `docs/modernization/PLAN.md` (Security addendum) and `test/parity/deviations/`.

## License

GNU Affero General Public License v3. See `LICENSE.md`.
