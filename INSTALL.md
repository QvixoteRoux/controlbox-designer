# Installing Cabinet Planner

This guide sets up Cabinet Planner on a server so people can use it from their browsers. To work on the code instead, see [Getting started](README.md#getting-started).

Pick one way to install:

- [With Docker](#with-docker): the simplest. One command starts the app, the database and the picture storage. Also works on [Dokploy](#on-dokploy).
- [Without Docker on Linux](#without-docker-on-linux) (Ubuntu 24.04 or Debian 12)
- [Without Docker on Windows](#without-docker-on-windows) (Windows Server 2022/2025, or Windows 10/11)

## How it fits together

| Part            | What it does                                                | Port               |
| --------------- | ----------------------------------------------------------- | ------------------ |
| Cabinet Planner | One Node.js program: the web app and its API                | 3000, local only   |
| PostgreSQL 18   | The database                                                | 5432, local only   |
| SeaweedFS       | S3 storage for the catalog pictures                         | 8333, local only   |
| Reverse proxy   | Caddy (or nginx, IIS…): gives the app its address and HTTPS | 80 and 443, public |

**HTTPS is required.** In production the sign-in cookie only travels over HTTPS, so signing in fails over plain `http://` (except on `http://localhost`). The reverse proxy provides HTTPS:

- With a public domain name pointing at the server, Caddy gets a free certificate on its own.
- On an office network without a public name, use Caddy's own certificate (`tls internal`, shown below) and install Caddy's root certificate on the PCs that use the app. Caddy prints where it is when it starts.

The reverse proxy must pass the browser's `Host` header through unchanged (Caddy and nginx's `proxy_set_header Host $host` do). The app refuses changes whose `Origin` doesn't match `Host`.

## With Docker

You need Docker Engine with Compose 2.23 or newer (`docker compose version`), and git.

1. Get the code:

   ```
   git clone https://github.com/QvixoteRoux/controlbox-designer.git cabinet-planner
   cd cabinet-planner
   ```

2. Create a file named `.env` in that folder with three secrets. Use long random values, made of letters and digits only. `openssl rand -hex 24` makes one.

   ```
   POSTGRES_PASSWORD=<random>
   S3_ACCESS_KEY_ID=<random>
   S3_SECRET_ACCESS_KEY=<random>
   ```

   Add `APP_PORT=<port>` to use a host port other than 8080. The app is only reachable from the server itself on that port, and the reverse proxy forwards to it.

3. Build and start everything:

   ```
   docker compose up -d --build
   ```

   The first build takes a few minutes. On every start, the app applies any new database changes before it opens. Check that it's up with `docker compose ps`: `app` should say `healthy` after about 30 seconds.

4. Create the first admin account and the standard cabinet types. Choose your own user name and password (8 characters or more):

   ```
   docker compose run --rm -e SEED_ADMIN_USER=admin -e SEED_ADMIN_PASSWORD='<password>' app node dist/seed.js
   ```

   Running it again changes nothing: an existing admin keeps their password.

5. Put a reverse proxy in front, for example Caddy installed on the server. In `/etc/caddy/Caddyfile`:

   ```
   planner.example.com {
       reverse_proxy 127.0.0.1:8080
   }
   ```

   On an office network without a public name, use the server's name and Caddy's own certificate:

   ```
   planner.office.lan {
       tls internal
       reverse_proxy 127.0.0.1:8080
   }
   ```

   Reload Caddy (`sudo systemctl reload caddy`), open the address, and sign in with the admin account.

### On Dokploy

1. Create a **Compose** service from this repository, with the compose file `compose.yml`.
2. In its **Environment** settings, add `POSTGRES_PASSWORD`, `S3_ACCESS_KEY_ID` and `S3_SECRET_ACCESS_KEY` as in step 2 above.
3. Deploy, then add a **Domain** for the service `app` on port **3000**. Dokploy's proxy provides HTTPS.
4. Create the admin from the `app` container's terminal in Dokploy:
   ```
   SEED_ADMIN_USER=admin SEED_ADMIN_PASSWORD='<password>' node dist/seed.js
   ```

### Updating (Docker)

```
git pull
docker compose up -d --build
```

Read [CHANGELOG.md](CHANGELOG.md) first: an "Upgrading" section lists anything to do by hand.

### Backups (Docker)

Keep copies of both the database and the pictures:

```
docker compose exec db pg_dump -U planner -Fc cabinet_planner > cabinet_planner.dump
docker run --rm -v cabinet-planner_s3-data:/data -v "$PWD":/backup alpine tar czf /backup/s3-data.tgz -C /data .
```

To restore the database into an empty one: `docker compose exec -T db pg_restore -U planner -d cabinet_planner < cabinet_planner.dump`.

## Without Docker on Linux

These steps use Ubuntu 24.04 or Debian 12 and run as a user with `sudo`. The app lives in `/opt/cabinet-planner` and runs as its own user, `cabinet` (home folder `/var/lib/cabinet-planner`).

### 1. Install the software

- **Node.js 24 or newer** from [nodejs.org](https://nodejs.org/en/download) (for example through NodeSource's packages), then pnpm:
  ```
  sudo npm install --global pnpm@12.18.0
  ```
- **PostgreSQL 18** from the PostgreSQL apt repository ([instructions](https://www.postgresql.org/download/linux/ubuntu/)), then `sudo apt install postgresql-18`.
- **Caddy** ([instructions](https://caddyserver.com/docs/install#debian-ubuntu-raspbian)).
- **git:** `sudo apt install git`.
- **SeaweedFS:** download `linux_amd64.tar.gz` (or `linux_arm64.tar.gz`) from the [SeaweedFS releases](https://github.com/seaweedfs/seaweedfs/releases), then:
  ```
  tar xzf linux_amd64.tar.gz
  sudo install weed /usr/local/bin/weed
  ```

### 2. Create the database

Use a long random password made of letters and digits only (it goes in a URL):

```
sudo -u postgres psql -c "CREATE ROLE planner WITH LOGIN PASSWORD '<db password>';"
sudo -u postgres psql -c "CREATE DATABASE cabinet_planner OWNER planner;"
```

### 3. Set up SeaweedFS

Create `/etc/seaweedfs/s3.json` with the key pair the app will use (two long random strings):

```json
{
  "identities": [
    {
      "name": "cabinet-planner",
      "credentials": [{ "accessKey": "<key id>", "secretKey": "<secret key>" }],
      "actions": ["Admin", "Read", "List", "Tagging", "Write"]
    }
  ]
}
```

Create a user and a data folder for it, and keep the key file private:

```
sudo useradd --system --home /var/lib/seaweedfs --create-home seaweedfs
sudo chown root:seaweedfs /etc/seaweedfs/s3.json
sudo chmod 640 /etc/seaweedfs/s3.json
```

Create `/etc/systemd/system/seaweedfs.service`:

```ini
[Unit]
Description=SeaweedFS (S3 storage for Cabinet Planner)
After=network.target

[Service]
User=seaweedfs
ExecStart=/usr/local/bin/weed server -dir=/var/lib/seaweedfs -ip=127.0.0.1 -ip.bind=127.0.0.1 -s3 -s3.config=/etc/seaweedfs/s3.json
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

```
sudo systemctl daemon-reload
sudo systemctl enable --now seaweedfs
```

### 4. Get the code and configure it

```
sudo useradd --system --create-home --home-dir /var/lib/cabinet-planner --shell /bin/bash cabinet
sudo git clone https://github.com/QvixoteRoux/controlbox-designer.git /opt/cabinet-planner
sudo chown -R cabinet:cabinet /opt/cabinet-planner
```

Create `/opt/cabinet-planner/.env`:

```
NODE_ENV="production"
DATABASE_URL="postgresql://planner:<db password>@127.0.0.1:5432/cabinet_planner"
API_HOST="127.0.0.1"
API_PORT=3000
WEB_DIR="apps/web/dist"
IMAGE_STORE="s3"
S3_ENDPOINT="http://127.0.0.1:8333"
S3_BUCKET="cabinet-planner"
S3_ACCESS_KEY_ID="<key id>"
S3_SECRET_ACCESS_KEY="<secret key>"
```

```
sudo chown cabinet:cabinet /opt/cabinet-planner/.env
sudo chmod 600 /opt/cabinet-planner/.env
```

### 5. Build, set up the database, create the admin

Run these as the `cabinet` user, in `/opt/cabinet-planner`:

```
sudo -iu cabinet
cd /opt/cabinet-planner
pnpm install --frozen-lockfile
pnpm build
pnpm --filter api db:deploy
SEED_ADMIN_USER=admin SEED_ADMIN_PASSWORD='<password>' pnpm --filter api db:seed
exit
```

`db:deploy` applies the database changes. `db:seed` creates the admin account (pick your own user name and a password of 8 or more characters) and the standard cabinet types. Running it again changes nothing.

### 6. Run it as a service

Create `/etc/systemd/system/cabinet-planner.service`:

```ini
[Unit]
Description=Cabinet Planner
After=network.target postgresql.service seaweedfs.service

[Service]
User=cabinet
WorkingDirectory=/opt/cabinet-planner
ExecStart=/usr/bin/node apps/api/dist/server.js
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

```
sudo systemctl daemon-reload
sudo systemctl enable --now cabinet-planner
curl http://127.0.0.1:3000/api/health
```

The health check should answer `{"status":"ok","db":"up"}`. Logs: `journalctl -u cabinet-planner`.

### 7. Reverse proxy

Set up Caddy as in [Docker step 5](#with-docker), with `reverse_proxy 127.0.0.1:3000`. Open the address and sign in.

### Updating (Linux)

Read [CHANGELOG.md](CHANGELOG.md) first, then:

```
sudo -iu cabinet
cd /opt/cabinet-planner
git pull
pnpm install --frozen-lockfile
pnpm build
pnpm --filter api db:deploy
exit
sudo systemctl restart cabinet-planner
```

### Backups (Linux)

```
sudo -u postgres pg_dump -Fc cabinet_planner > cabinet_planner.dump
sudo systemctl stop seaweedfs && sudo tar czf seaweedfs.tgz -C /var/lib/seaweedfs . && sudo systemctl start seaweedfs
```

## Without Docker on Windows

These steps use PowerShell **as administrator**. The app lives in `C:\CabinetPlanner`, and its programs run as Windows services through [NSSM](https://nssm.cc/).

### 1. Install the software

```
winget install OpenJS.NodeJS.LTS
winget install Git.Git
winget install PostgreSQL.PostgreSQL.18 --interactive
npm install --global pnpm@12.18.0
```

- **PostgreSQL:** set the `postgres` password during setup and install the Server and Command Line Tools. Add `C:\Program Files\PostgreSQL\18\bin` to PATH so `psql` works.
- **NSSM:** download it from [nssm.cc](https://nssm.cc/download) and put `nssm.exe` (from the `win64` folder) in `C:\Tools`.
- **Caddy:** download the Windows build from [caddyserver.com/download](https://caddyserver.com/download) and save it as `C:\Tools\caddy.exe`.
- **SeaweedFS:** download `windows_amd64.zip` from the [SeaweedFS releases](https://github.com/seaweedfs/seaweedfs/releases) and put `weed.exe` in `C:\SeaweedFS`.

Open a new PowerShell window afterwards so the new PATH applies.

### 2. Create the database

Use a long random password made of letters and digits only (it goes in a URL):

```
psql -U postgres -c "CREATE ROLE planner WITH LOGIN PASSWORD '<db password>';"
psql -U postgres -c "CREATE DATABASE cabinet_planner OWNER planner;"
```

### 3. Set up SeaweedFS

Create `C:\SeaweedFS\s3.json` with the same content as in [Linux step 3](#3-set-up-seaweedfs), and a data folder `C:\SeaweedFS\data`. Then install it as a service:

```
C:\Tools\nssm.exe install SeaweedFS C:\SeaweedFS\weed.exe server -dir=C:\SeaweedFS\data -ip=127.0.0.1 -ip.bind=127.0.0.1 -s3 -s3.config=C:\SeaweedFS\s3.json
C:\Tools\nssm.exe start SeaweedFS
```

### 4. Get the code and configure it

```
git clone https://github.com/QvixoteRoux/controlbox-designer.git C:\CabinetPlanner
cd C:\CabinetPlanner
```

Create `C:\CabinetPlanner\.env` with the same content as in [Linux step 4](#4-get-the-code-and-configure-it).

### 5. Build, set up the database, create the admin

```
cd C:\CabinetPlanner
pnpm install --frozen-lockfile
pnpm build
pnpm --filter api db:deploy
$env:SEED_ADMIN_USER = "admin"; $env:SEED_ADMIN_PASSWORD = "<password>"
pnpm --filter api db:seed
Remove-Item Env:SEED_ADMIN_USER, Env:SEED_ADMIN_PASSWORD
```

### 6. Run it as a service

```
C:\Tools\nssm.exe install CabinetPlanner (Get-Command node).Source apps\api\dist\server.js
C:\Tools\nssm.exe set CabinetPlanner AppDirectory C:\CabinetPlanner
C:\Tools\nssm.exe set CabinetPlanner DependOnService postgresql-x64-18 SeaweedFS
C:\Tools\nssm.exe set CabinetPlanner AppStdout C:\CabinetPlanner\logs\app.log
C:\Tools\nssm.exe set CabinetPlanner AppStderr C:\CabinetPlanner\logs\app.log
New-Item -ItemType Directory -Force C:\CabinetPlanner\logs
C:\Tools\nssm.exe start CabinetPlanner
Invoke-RestMethod http://127.0.0.1:3000/api/health
```

The health check should answer `status: ok, db: up`. If the database service has another name, `Get-Service postgres*` shows it.

### 7. Reverse proxy

Create `C:\Tools\Caddyfile` as in [Docker step 5](#with-docker), with `reverse_proxy 127.0.0.1:3000`. Install Caddy as a service and open the firewall:

```
C:\Tools\nssm.exe install Caddy C:\Tools\caddy.exe run --config C:\Tools\Caddyfile
C:\Tools\nssm.exe start Caddy
New-NetFirewallRule -DisplayName "Cabinet Planner (HTTPS)" -Direction Inbound -Protocol TCP -LocalPort 80,443 -Action Allow
```

### Updating (Windows)

Read [CHANGELOG.md](CHANGELOG.md) first, then:

```
cd C:\CabinetPlanner
git pull
pnpm install --frozen-lockfile
pnpm build
pnpm --filter api db:deploy
C:\Tools\nssm.exe restart CabinetPlanner
```

### Backups (Windows)

```
pg_dump -U postgres -Fc cabinet_planner -f cabinet_planner.dump
C:\Tools\nssm.exe stop SeaweedFS; Compress-Archive C:\SeaweedFS\data seaweedfs.zip -Force; C:\Tools\nssm.exe start SeaweedFS
```

## Settings

Every setting can come from `.env` or from the environment (the environment wins). The full list with comments is in [.env.example](.env.example).

| Setting                                                 | Default              | What                                                       |
| ------------------------------------------------------- | -------------------- | ---------------------------------------------------------- |
| `DATABASE_URL`                                          | (required)           | PostgreSQL connection                                      |
| `NODE_ENV`                                              | `development`        | `production`: secure cookies (HTTPS only), less logging    |
| `API_HOST`, `API_PORT`                                  | `127.0.0.1`, `3000`  | Where the app listens                                      |
| `WEB_DIR`                                               | (not set)            | Built web app to serve, normally `apps/web/dist`           |
| `IMAGE_STORE`                                           | `local`              | `s3` in production; `local` keeps pictures in `UPLOAD_DIR` |
| `S3_ENDPOINT`                                           | (AWS)                | S3 address, e.g. `http://127.0.0.1:8333` for SeaweedFS     |
| `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | (required with `s3`) | Bucket (created if missing) and key pair                   |
| `S3_REGION`, `S3_FORCE_PATH_STYLE`                      | `us-east-1`, `true`  | Set `S3_FORCE_PATH_STYLE=false` for AWS S3                 |
| `SESSION_COOKIE_NAME`                                   | `cp_session`         | Name of the sign-in cookie                                 |

Any S3 service works in place of SeaweedFS (AWS S3, Backblaze B2, Cloudflare R2…): set `S3_ENDPOINT`, the bucket and keys, and `S3_FORCE_PATH_STYLE` as that service asks.
