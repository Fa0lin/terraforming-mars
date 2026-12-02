# Self-hosting

Everything needed to run this fork on a home server, without the server needing to hold a copy
of the project: it needs only a Docker image, a compose entry and a reverse-proxy entry (if the
home server has one; the following explanation assumes it is nginx).

## Branches

| Branch | Content |
|---|---|
| `main` | Exact copy of upstream. Never gets commits of its own. |
| `undo-after-draw`, `leaderboard`, `no-purge-warning`, `local-font` | One feature each, based on `main`. |
| `selfhost` | This folder and `Dockerfile.dockerignore`. |
| `deploy` | `main` + all the branches above. Made by a script, never edited by hand. |

## Files

| File | Purpose |
|---|---|
| `rebuild-deploy.sh` | Makes `deploy` again from `main` and the branches. |
| `build-image.sh` | Builds the image from `deploy` and saves it as one file. |
| `../Dockerfile.dockerignore` | Keeps local and generated files out of the image build. |

Run the scripts with `bash`, from Git Bash on Windows or any shell on Linux.

## Update routine, on the PC

1. Get the news from upstream into `main`:

   ```bash
   git fetch upstream
   git switch main
   git merge --ff-only upstream/main
   git push origin main
   ```

2. Make `deploy` again:

   ```bash
   bash selfhost/rebuild-deploy.sh
   ```

   If a branch no longer merges cleanly the script stops and names it.
   The usual fix is to rebase that branch onto `main`, test it, and run the script again.

3. Test. Check `.nvmrc` first: upstream changes the Node version from time to time.

   ```bash
   npm ci
   npm run test
   ```

4. Build the image.

   The default target is `linux/arm64` (e.g. Raspberry Pi).

   ```bash
   bash selfhost/build-image.sh
   ```

   The result is one file in `local/images`, for example
   `terraformingmars-20261130-1a2b3c4-arm64.tar.gz`. The image tag is the part in the middle:
   date and commit.

5. Copy that file to the server.

**Note:** to build for another platform, name it in `PLATFORM`. This example builds for
`linux/amd64` (Intel and AMD processors) and calls the image `tm-test`. With `SAVE=0` the image
stays in Docker on the PC and no `.tar.gz` file is written:

```bash
PLATFORM=linux/amd64 IMAGE=tm-test SAVE=0 bash selfhost/build-image.sh
```

## Server, first time

The app needs no internet access. It listens on port 8080 inside the container and must sit at
the root of its own hostname, for example `https://terraformingmars.example.com`.

1. Make the database folder next to the compose file. The container runs as user and group 65531
   (set in step 4), a number that should belong to no account on the server: `getent passwd 65531`
   prints nothing when it is free. If you pick another number, use it here, in `user:` and in `tmpfs:`.

   ```bash
   mkdir -p terraformingmars/db
   sudo chown 65531:65531 terraformingmars/db
   ```

2. Add the admin password to `.env`. Any long random string will do.

   ```bash
   echo "TM_SERVER_ID=$(openssl rand -hex 24)" >> .env
   ```

3. Load the image.

   ```bash
   docker load -i terraformingmars-20261130-1a2b3c4-arm64.tar.gz
   ```

4. Add the service to the compose file. No port is published: the reverse proxy reaches the
   container by name on the shared Docker network.

   ```yaml
   services:
     terraformingmars:
       image: terraformingmars:20261130-1a2b3c4   # built on the PC, brought in with docker load
       container_name: terraformingmars
       restart: unless-stopped
       user: "65531:65531"                    # a number with no account on the host
       read_only: true                        # the app writes only to /tmp and db
       cap_drop:
         - ALL
       security_opt:
         - no-new-privileges:true
       tmpfs:
         - /tmp:uid=65531,gid=65531,mode=0700,size=128m   # npm's log and Node's compile cache: in memory, emptied at every start
       environment:
         - HOME=/tmp                          # user 65531 has no home folder; npm keeps its log under $HOME/.npm
         - NODE_ENV=production                # serves the compressed files, lets browsers cache
         - SERVER_ID=${TM_SERVER_ID}          # password of the admin page
         - COMPRESS_COMPLETED_GAMES_DAYS=1    # a finished game keeps only its final state
       volumes:
         - ./terraformingmars/db:/usr/src/app/db

   networks:
     default:
       name: proxy_net   # the Docker network your reverse proxy is on
       external: true
   ```

5. Add the hostname to the reverse proxy. For nginx:

   ```nginx
   server {
       listen 443 ssl;
       server_name terraformingmars.example.com;

       # certificate lines as in the other server blocks

       location / {
           proxy_pass http://terraformingmars:8080;
           proxy_set_header Host $host;
           proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
           proxy_set_header X-Forwarded-Proto $scheme;
       }
   }
   ```

   The app polls with plain requests, so no WebSocket settings are needed.

   nginx refuses to start when the container named in `proxy_pass` cannot be found. If that can
   happen on your server, name the target through a variable. nginx then looks it up at each
   request, and needs to be told where: `127.0.0.11` is the name service inside a Docker network.

   ```nginx
   resolver 127.0.0.11 valid=30s;
   set $upstream terraformingmars:8080;
   proxy_pass http://$upstream;
   ```

6. Start it and look at the log.

   ```bash
   docker compose up -d terraformingmars
   docker logs terraformingmars
   ```

## Server, update

1. `docker load -i <new file>`
2. Change the tag on the `image:` line.
3. `docker compose up -d terraformingmars`

To go back, put the old tag on the `image:` line and run step 3 again. Old images stay on the
server until removed with `docker image rm`.

## Good to know

- **Admin page:** `https://<hostname>/admin?serverId=<TM_SERVER_ID>`
- **Backup:** all games are in `terraformingmars/db/game.db`. Stop the container, copy the file.
- **Locked down:** the container's own files are read-only; the app writes only to `db` and `/tmp`.
  If a new version stops with `EROFS` or `EACCES` in its log, it writes somewhere new: give that
  path its own `tmpfs:` line.
- **Games are never deleted** with this setup. See `MAX_GAME_DAYS` in `.env.sample` to change that.
- **Other settings:** `.env.sample` in the project root lists every environment variable.
