# Deploying to a server

The production instance runs the `app` and `db` services of `docker-compose.yml` with the overlay `docker-compose.prod.yml`, behind a Caddy that already runs in Docker on the same host. Nothing is published on the host: Caddy reaches the app over a shared Docker network, and the database is reachable only by the app.

Requirements on the server: Docker with Compose 2.24 or later (`docker compose version`), Git, and the name of the Docker network Caddy is attached to (`docker inspect <caddy-container> --format '{{json .NetworkSettings.Networks}}'`).

## First installation

1. **DNS**: an `A` record for the public name (for example `cash.smith.lequette.eu`) pointing to the server.
2. **Clone**:
   ```sh
   git clone https://github.com/RemiLequette/cash-scout.git && cd cash-scout
   ```
3. **Configuration**: `cp .env.example .env`, then edit it. It is never committed.
   - `POSTGRES_PASSWORD`: a new long password (the stack builds the app's `DATABASE_URL` from it).
   - `BETTER_AUTH_SECRET`: `openssl rand -base64 36`.
   - `BETTER_AUTH_URL=https://cash.smith.lequette.eu`.
   - `PROXY_NETWORK`: the Caddy network found above.
   - `SUPERUSER_EMAIL`, `SUPERUSER_PASSWORD`: the administrator, created at first start. Sign-up is closed: the super user creates every account.
4. **Caddy**: add the block of [`deploy/Caddyfile.snippet`](../deploy/Caddyfile.snippet) to the Caddyfile of the server, once: a name defined twice makes the whole file invalid. Validate, and reload only if validation succeeds:
   ```sh
   docker exec <caddy-container> caddy validate --config /etc/caddy/Caddyfile
   docker exec <caddy-container> caddy reload --config /etc/caddy/Caddyfile
   ```
   Do not restart Caddy with an invalid file: it would loop at start, taking down every site it serves.
5. **Start**: `scripts/deploy.sh`. It installs the latest [release](#releasing): builds the image, starts the services and applies the migrations.
6. **Check**: open `https://cash.smith.lequette.eu` and sign in as the super user.
7. **Backups**: add the nightly dump to the crontab (`crontab -e`):
   ```
   15 3 * * * /home/<user>/cash-scout/scripts/backup.sh >> /home/<user>/cash-scout/backups/cron.log 2>&1
   ```
   Dumps go to `backups/` and are kept 14 days. They stay on the server: set up the [off-site copy](#off-site-backup) too, which replaces this line of the crontab.

## Off-site backup

The nightly dumps and `.env` are sent, encrypted on the server, to a [restic](https://restic.net) repository elsewhere. It protects against the loss of the server or of its disk; restic runs from its Docker image, so nothing else is installed. The `.env` is included because the application cannot be rebuilt without `BETTER_AUTH_SECRET`.

1. **Storage**: an OVH Object Storage container (S3 API) in a region other than the server's, and an S3 user with read and write access to it. Any other restic backend works with another `RESTIC_REPOSITORY`.
2. **Settings**: uncomment the off-site block of `.env` and fill it. `RESTIC_PASSWORD` is long and random, and **also kept in your password manager**: it is the only way to read the copy once the server is lost.
3. **Monitor** (recommended): create a check on [healthchecks.io](https://healthchecks.io) with a daily period and put its ping address in `HEALTHCHECK_URL`. The script pings at start, at success and at failure, so a night that did not run or failed sends an alert.
4. **First run**, by hand: `scripts/backup.sh && scripts/offsite.sh`. It creates the repository.
5. **Crontab**: replace the dump line by the following. The parentheses send the output of both scripts to the log; without them only the last one is logged. Test it once by setting the time two minutes ahead, then check `backups/cron.log` and the snapshots:
   ```
   15 3 * * * cd /home/<user>/cash-scout && ( scripts/backup.sh && scripts/offsite.sh ) >> backups/cron.log 2>&1
   ```

The copy keeps 7 daily, 4 weekly and 12 monthly snapshots, and each run verifies a sample of the stored data.

**Test the restore every month**: `scripts/restore-check.sh` takes the latest snapshot, restores its newest dump into a temporary PostgreSQL container and checks that it holds books and entries. It touches nothing in production.

**After losing the server**: install Docker and Git on a new one, clone, restore `.env` from the password manager notes or from the repository (`docker run --rm -e RESTIC_PASSWORD -e AWS_ACCESS_KEY_ID -e AWS_SECRET_ACCESS_KEY -e AWS_DEFAULT_REGION -e RESTIC_REPOSITORY -v "$PWD:/restore" restic/restic:0.18.0 restore latest --target /restore`), run `scripts/deploy.sh`, then `scripts/restore.sh backups/<dump>`. The application must have started once before the restore: its migrations create the `cashscout_app` role, which the dump grants rights to but does not create. The database owner (`POSTGRES_USER`) exists from the first start of the `db` service. `scripts/restore-check.sh` creates both roles itself in its throwaway container. The S3 keys and the restic password must be in your password manager: they are what you need to reach the repository.

## Releasing

A release is a Git tag `vX.Y.Z` on `main`; merging into `main` changes nothing in production. From the workstation, on an up to date `main`:

```powershell
scripts/release.ps1 0.2.0
```

It checks that CI passed on the commit, creates the tag and pushes it. Raise the last number for fixes, the middle one for new features. **About**, in the app, shows the version installed.

## Updating

```sh
cd cash-scout && scripts/deploy.sh
```

It fetches the tags, dumps the database as `backups/<date>-pre-deploy.dump`, checks out the latest release, rebuilds and restarts. Migrations run when the app starts. The clone is left on the tag, not on `main`. To pull the latest scripts without releasing, run `git checkout main && git pull` first: on a tag, `git pull` fails with "You are not currently on a branch". The next `scripts/deploy.sh` puts the clone back on the latest tag.

`scripts/deploy.sh v0.2.0` installs a given release. Going back to an earlier one does not undo the migrations made since: [restore](#restoring) the dump taken before them too.

When [`deploy/Caddyfile.snippet`](../deploy/Caddyfile.snippet) changed in the release (for example its security headers), copy its new block over the old one in the Caddyfile of the server, then validate and reload Caddy as in step 4 of the first installation. `scripts/deploy.sh` does not touch Caddy.

**Once, on an instance installed before releases existed**: run `git pull` before `scripts/deploy.sh`, so that the script that runs is the new one.

## Moving the data from dev to prod

Done once, to start production from the real data of the dev database. The target must be a fresh instance (only the super user exists).

```sh
# on the workstation
docker exec cash-scout-db-1 pg_dump -U cashscout -d cashscout -Fc > local/backups/for-prod.dump
scp local/backups/for-prod.dump <user>@<server>:cash-scout/backups/

# on the server
scripts/restore.sh backups/for-prod.dump
```

The restore replaces the content of the production database, including its users: sign in afterwards with the accounts of the dev database. Prod is then the source of truth.

## Refreshing dev from prod

The other direction, to test on real data. It overwrites the dev database, so take a dump of it first.

```sh
# on the server
scripts/backup.sh for-dev
# on the workstation
scp <user>@<server>:cash-scout/backups/<latest>-for-dev.dump local/backups/
docker exec cash-scout-db-1 pg_dump -U cashscout -d cashscout -Fc > local/backups/dev-before-refresh.dump
docker exec -i cash-scout-db-1 pg_restore -U cashscout -d cashscout --clean --if-exists --no-owner < local/backups/<latest>-for-dev.dump
```

Never copy dev over prod after the first move.

## Restoring

`scripts/restore.sh backups/<file>.dump` asks for the database name, dumps the current state as `before-restore`, stops the app, restores, and restarts the app. It rolls back every book, since all share one database.
