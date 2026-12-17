# FlowBAT support scripts

Helper scripts for installing FlowBAT's dependencies on Ubuntu 26.04 server
(also tested on 24.04). Every script is non-interactive, idempotent and
prints `--help`. Run them as root (`sudo`), apart from `mongo-docker.sh`,
which works as any user who can run Docker (it falls back to `sudo docker`).

| Script | Purpose |
| --- | --- |
| `silk-build.sh` | Build and install SiLK (and, for sensors, libfixbuf and YAF) from source, the `/data` repository, the GeoIP country map and the systemd collection services. Replaces `silkonabox.sh`, `silkanalysisonly.sh` and `silkonaboxcentos6.sh`. |
| `mongo-docker.sh` | Run MongoDB 8 in Docker for FlowBAT, and optionally restore an old FlowBAT `mongodump`. |
| `flowbat_https.sh` | Put FlowBAT behind an nginx HTTPS reverse proxy. |
| `install_flowbat_ubuntu.sh` | The FlowBAT 2 (Plan B) installer: optionally runs `silk-build.sh`, `mongo-docker.sh` and `flowbat_https.sh`, builds with `npm ci && npm run build`, installs the runtime to `/opt/flowbat`, writes `/etc/flowbat/flowbat.env` (generated `SESSION_SECRET`, kept on re-runs) and `/etc/flowbat/identity`, and installs `flowbat.service` from the `flowbat.service` template (`After=docker.service`). `--dry-run` prints every step; `--help` lists the options. |
| `flowbat.service` | systemd unit template used by the installer (hardened: `NoNewPrivileges`, `PrivateTmp`, `ProtectSystem=full`, `StateDirectory=flowbat`). |
| `flowbatmigrate.txt` | Legacy migration notes. They are superseded by the "Migrating from an old FlowBAT" section below. |

A typical single-box install looks like this:

```sh
sudo support/silk-build.sh --sensor --interface eth0   # or --analysis-only
support/mongo-docker.sh                                # prints MONGO_URL / MONGO_OPLOG_URL
sudo support/install_flowbat_ubuntu.sh [--https flowbat.example.org]   # Plan B installer (can also run the others)
sudo support/flowbat_https.sh --server-name flowbat.example.org
```

## silk-build.sh

```sh
sudo support/silk-build.sh --analysis-only
sudo support/silk-build.sh --sensor --interface eth0 [--internal-blocks "10.0.0.0/8 192.168.0.0/16"]
```

- **`--analysis-only`** (the default) builds libfixbuf and SiLK. Use it when
  FlowBAT queries a SiLK repository on another host over SSH, or when flow
  files are copied in. `/data/silk.conf` and `/data/sensors.conf` are still
  created, so FlowBAT's local mode works.
- **`--sensor --interface IF`** also builds YAF (with `--enable-applabel`) and
  writes two systemd units. They use the same arguments as the old
  `/etc/rc.local` lines:
  - `rwflowpack.service` runs `rwflowpack --compression-method=best --sensor-configuration=/data/sensors.conf --site-config-file=/data/silk.conf --output-mode=local-storage --root-directory=/data/ ...`
  - `yaf@IF.service` runs `yaf --silk --ipfix=tcp --live=pcap --out=127.0.0.1 --ipfix-port=18001 --in=IF --applabel --max-payload=384`

  Both units are enabled and started. Use `--no-start` or `--no-enable` to
  change that. Logs go to the journal (`journalctl -u rwflowpack`), not to
  `/var/log/rwflowpack-*.log`. To capture on more interfaces, run
  `systemctl enable --now yaf@eth1`.
- **Repository:** `/data` uses SiLK's *twoway* site configuration. The
  generated `sensors.conf` defines probe/sensor `S0`, an IPFIX TCP listener
  on 127.0.0.1:18001, and RFC 1918 internal blocks. Edit
  `--internal-blocks` or the file to match your network. The script never
  overwrites existing config files unless you pass `--force-config`.
- **Versions:** the script picks the newest libfixbuf 2.x, YAF 2.x and
  SiLK 3.x from <https://tools.netsa.cert.org/releases/>. YAF 2.x requires
  libfixbuf < 3. If that listing cannot be read, it falls back to the pinned
  versions: **libfixbuf 2.5.4, YAF 2.20.3, SiLK 3.24.2**. Override the choice
  with `LIBFIXBUF_VERSION`, `YAF_VERSION` or `SILK_VERSION`. A component that
  is already installed at the requested version is skipped. Pass
  `--force-build` to rebuild it.
- **Downloads:** tarballs come only from the CERT release directory or from
  `--src-dir DIR`. Pinned versions are checked against pinned SHA-256
  values. All three (libfixbuf 2.5.4, YAF 2.20.3, SiLK 3.24.2) were verified
  against official CERT downloads on 2026-12-17. CERT's web firewall
  sometimes rejects scripted clients with an HTML "Request Rejected" page.
  When that happens the script stops and tells you to download the tarballs
  from <https://tools.netsa.cert.org/releases/> with a browser and re-run
  with `--src-dir DIR`.
- **PCRE:** YAF 2.20's application labeler uses PCRE2, so the script
  installs Ubuntu's `libpcre2-dev`. Older YAF 2.x releases needed PCRE1,
  which Ubuntu 26.04 does not package, so the script refuses to build them
  there.
- **Python:** PySiLK is built against Python 3 (`--with-python=python3`) and
  installs into `/usr/local/lib/python3.*/dist-packages`.
- **Libraries:** the script writes `/etc/ld.so.conf.d/silk.conf`
  (`/usr/local/lib` and `/usr/local/lib/silk`) and runs `ldconfig`.
- **GeoIP** (`/usr/local/share/silk/country_codes.pmap`, used by the
  `scc`/`dcc` fields and the `--scc`/`--dcc` filters): the map is built with
  `rwgeoip2ccmap --input-path=DIR`, which reads MaxMind GeoIP2/GeoLite2
  *Country CSV* directories, MaxMind `.mmdb` files (only if SiLK was built
  with libmaxminddb, which it is not here) or legacy GeoIP files. The source
  depends on the environment:
  - If `MAXMIND_LICENSE_KEY` is set, the script downloads GeoLite2-Country-CSV
    from MaxMind.
  - Otherwise it downloads the free **DB-IP Lite** country CSV (CC BY 4.0,
    attribution: "IP Geolocation by DB-IP", <https://db-ip.com>). That CSV is
    `start,end,CC` ranges, which `rwgeoip2ccmap` cannot read, so the script
    converts it to the GeoLite2 CSV layout first.

  An existing map is kept. To refresh it monthly, run with `--force-build`, or
  delete the `.pmap` file and re-run the script. Use `--skip-geoip` to skip
  this step entirely.
- **Log file:** `/var/log/flowbat-silk-build.log`. The build directory is
  `/var/tmp/flowbat-silk-build`, and you may delete it after installing.

## mongo-docker.sh

```sh
support/mongo-docker.sh                       # create or start the container
support/mongo-docker.sh --migrate-from ~/flowbat-dump [--drop]
```

The script installs `docker.io` if Docker is missing. It then creates or
starts the `flowbat-mongo` container, `mongo:8` with `--replSet rs0`. The
container is published on **127.0.0.1:27017 only**, keeps its data in the
named volume `flowbat-mongo`, and restarts with `unless-stopped`. The script
initiates the single-node replica set, so the oplog and change streams are
available, waits for PRIMARY, and prints:

```
MONGO_URL=mongodb://127.0.0.1:27017/flowbat?replicaSet=rs0&directConnection=true
MONGO_OPLOG_URL=mongodb://127.0.0.1:27017/local?replicaSet=rs0&directConnection=true
```

To get a shell, run `docker exec -it flowbat-mongo mongosh`. To back up,
run `docker exec flowbat-mongo mongodump --db flowbat --archive > flowbat.archive`.

### Migrating from an old FlowBAT

Old FlowBAT installs (Meteor 1.x) stored everything in MongoDB: users,
queries, IP sets, tuples and config. The document shapes are unchanged, so
a dump restores directly, and existing users can log in with their old
passwords.

1. **On the old box**, dump the database while its MongoDB is running:
   - For a production install (installed by `install_flowbat_ubuntu.sh`;
     MongoDB on port 27017, database `flowbat`):
     `mongodump --host 127.0.0.1 --port 27017 --db flowbat --out ~/flowbat-dump`
   - For a `meteor run` development instance (MongoDB on the app port + 1,
     database `meteor`): start it first with
     `meteor --port 1800 run --settings settings/dev.json` if it isn't
     running, then run
     `mongodump --host 127.0.0.1 --port 1801 --db meteor --out ~/flowbat-dump`

   Use the `mongodump` that matches the old server: on old Ubuntu boxes,
   `sudo apt-get install mongodb-clients`. Current MongoDB Database Tools
   (100.x) need MongoDB 4.2 or later and cannot connect to the MongoDB
   2.4-3.6 that FlowBAT 1.5.x installed or that Meteor 1.6 bundles.
2. Stop the old FlowBAT (`sudo systemctl stop flowbat`, or kill the
   `node main.js` and meteor processes) so it doesn't change data after the
   dump.
3. Copy the dump to the new box, for example with `scp -r ~/flowbat-dump newbox:`.
4. **On the new box**, stop FlowBAT, run
   `support/mongo-docker.sh --migrate-from ~/flowbat-dump --drop`, and start
   FlowBAT again. The script detects a `flowbat/` or `meteor/` subdirectory.
   Use `--from-db NAME` for other names and `--db NAME` to restore into a
   database other than `flowbat`. `--drop` replaces collections that the new
   install already created; this replaces the old notes'
   `db.dropDatabase()` step.

## flowbat_https.sh

```sh
sudo support/flowbat_https.sh [--server-name flowbat.example.org]
sudo support/flowbat_https.sh --certbot flowbat.example.org --email admin@example.org
```

This installs nginx and writes `/etc/nginx/sites-available/flowbat`, which
does the following:

- Redirects HTTP (port 80) to HTTPS (port 443).
- Allows **TLS 1.2 and 1.3 only** (Mozilla intermediate ciphers), with HSTS
  and HTTP/2.
- Proxies to `127.0.0.1:1800` (change this with `--upstream`), passing the
  **WebSocket `Upgrade`/`Connection` headers** that Meteor DDP and the
  Fastify `/api/live` socket need, plus `X-Forwarded-*`, with 1 h timeouts.

It also disables nginx's `default` site; use `--keep-default-site` to keep
it.

The certificate is self-signed by default: `/etc/nginx/ssl/flowbat.crt`,
with SANs for the host name, localhost and the host's IPs. `--certbot DOMAIN`
gets a Let's Encrypt certificate through certbot's nginx plugin.
`certbot.timer` renews it, and a deploy hook reloads nginx. With the proxy
in place, bind FlowBAT itself to 127.0.0.1. The script warns if port 1800 is
listening on all interfaces.

## Test data

The development host has a SiLK repository with sample data, created with
`silk-build.sh --sensor --interface lo`:

- **Location:** `/data` (twoway site config, `/data/silk.conf`,
  `/data/sensors.conf`).
- **Sensor:** `S0`. The class is `all`, and the types present are `in`,
  `out`, `inweb`, `outweb`, `int2int` and `ext2ext`.
- **Sample pcap:** tcpreplay's `smallFlows.pcap`
  (<https://s3.amazonaws.com/tcpreplay-pcap-files/smallFlows.pcap>), kept at
  `/opt/flowbat-testdata/smallFlows.pcap`. It was fed in with
  `yaf --silk --ipfix=tcp --out=127.0.0.1 --ipfix-port=18001 --in=smallFlows.pcap --applabel --max-payload=384`
  into the running `rwflowpack.service`.
- **Date range:** **2011/01/25**, hour 18 UTC. Flow start times run from
  2011-01-25 18:52:22 to 18:57:20 UTC. That gives **1241 records**
  (in 162, out 204, inweb 420, outweb 401, int2int 54), with app labels such
  as 80, 443 and 53, and country codes from the GeoIP map.
- A few loopback ICMP flows from live capture by `yaf@lo.service` are dated
  2026/12/15 (type `ext2ext`).

Check the data with:

```sh
rwfilter --type=all --start-date=2011/01/25 --end-date=2011/01/25 --proto=0-255 --pass=stdout | rwcut | head
```

The collection services have been stopped and disabled on the development
host, so nothing keeps capturing. Re-enable them with
`sudo systemctl enable --now rwflowpack yaf@lo`.
