# Plan B on a real Ubuntu 26.04 machine (2026-12-17)

Target: a Hyper-V VM running Ubuntu 26.04.1 LTS with 12 vCPUs, 2.2 GB RAM at first and 8 GB later, at 172.24.142.174, named `flowbat-vm` (a self-signed certificate; the browser resolves the name to that IP). The installer ran from a `git archive` of this branch:

```bash
sudo bash support/install_flowbat_ubuntu.sh --silk-analysis --silk-src ~/silk-src --https flowbat-vm
```

This uses the official tarballs for libfixbuf 2.5.4, YAF 2.20.3 and SiLK 3.24.2, whose SHA-256 sums are pinned in `silk-build.sh`. The sample data is the dev host's `/data`: sensor S0, 2011/01/25 18:52–18:57, 1241 records.

## Results

| PLAN.md check | Result |
|---|---|
| 2. Fresh install | Pass, after the fixes below. `flowbat`, `docker` and `nginx` are active. MongoDB 8.3 (rs0) listens on 127.0.0.1:27017 and FlowBAT on 127.0.0.1:1800. nginx serves 80 (redirect) and 443. Re-running the installer upgrades in place: SiLK is skipped, SESSION_SECRET and the certificate are kept, and it takes about 13 s with a warm npm cache. |
| 3. Browser smoke test, run from the dev host through nginx over HTTPS (`FLOWBAT_E2E_BASE_URL=https://flowbat-vm`) | **12/12 pass.** 3.12 (SSH mode) was skipped because it needs a second SiLK host. The suite also still passes 12/12 in local mode. |
| 3.12 SSH mode | **Pass, both ways, 13/13 each.** (a) The installed copy on the VM in SSH mode, using the key the installer generated (`/etc/flowbat/identity`), connects to a `silk` account on the VM; ssh/scp run as the `flowbat` user under the unit's hardening. (b) A FlowBAT server on the dev host uses the VM as a remote SiLK host over the network. Both cover the connection check, a cmd query and the `.rwf` download over scp. |
| 4. Migration from a real 1.5.3 database | **Pass, after the fixes below.** The original 1.5.3 code (`master`) ran on Meteor 1.6 / MongoDB 3.4. Data was created through its own client code and dumped with mongodump 3.4, then `mongo-docker.sh --migrate-from <dump> --drop` was run. Old users log in with their old passwords, and a wrong password is rejected. All queries, the IP set, the tuple file, the dashboard and the config came across. Stored results display and the queries re-run. The analyst still sees only their own query and gets 403 on `/api/users`. The fixture is kept outside the repo in `~/src/flowbat-migration-153`. |
| 5. HTTPS | **Pass.** HTTP redirects to HTTPS, and cookies are `Secure; HttpOnly; SameSite=Lax`. nginx logged 29 WebSocket upgrades (101) on `/api/live` during the suite and nothing in error.log. Periodic execution (3.9) refreshes through the proxy. With a valid session, a same-origin WebSocket stays open and a foreign `Origin` is closed with 4401. |

## Bugs found and fixed (all on this branch)

| Commit | Problem |
|---|---|
| 4e665da | `silk-build.sh` ran `make -j$(nproc)`. On 12 vCPUs with 2.2 GB, the kernel's OOM killer stopped cc1. The default job count is now also capped by MemAvailable (about 512 MB per job). |
| 015da0f | `flowbat.service` had `StartLimitIntervalSec=0` under `[Service]`, which systemd ignores, so the "keep retrying while MongoDB starts" setting never applied. It's now under `[Unit]`. |
| 015da0f, e7d92ec | The e2e suite gained a remote mode, and it now compares server timestamps only: a 70 ms clock offset made a fast re-run look old. |
| 0845987 | **The server would not start on a migrated database.** Meteor 1.x had created `services.password.reset.token_1` as unique and sparse, and our non-unique index with the same name failed with IndexKeySpecsConflict. Both users indexes are now defined the way Meteor defines them, and an existing index on the same key is kept. A test covers Meteor's real index set. |
| 385f8d4 | **A migrated temp dir broke every query.** `PrivateTmp` means a `/tmp/<subdir>` from an old config never exists. In local mode the server now creates the temp dir (mode 0700). |
| 9b0ca86 | **Sets marked fresh but missing their files broke queries.** After a migration, a reboot or a temp cleanup, an IP set or tuple file could still be marked fresh while its `.rws`/`.tuple` was gone. The existing one-shot "Error opening file" retry now rebuilds the sets too. |
| (docs) | Current MongoDB Database Tools can't connect to MongoDB older than 4.2, which covers every 1.5.x box. The docs now say to use the old box's `mongodb-clients`. README: allow about 4 GB of RAM while installing. |

After these fixes: core tests pass, the server has 51 integration tests, and parity is unchanged at 759 pass / 84 allowed.

## Still open
- SSH mode keeps 1.5.3's `StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null`, so the SiLK host's key is never checked. That's a possible follow-up hardening.
- `silk-build.sh` warns "release discovery failed" on the VM even though the pinned versions are used. Harmless, but noisy.
- No time was recorded for the first full install on a fresh VM, because the 2.2 GB stall interrupted it.
