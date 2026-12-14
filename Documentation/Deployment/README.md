# Project containers

The root `docker-compose.yml` runs PostgreSQL, Apache Tika, the NestJS backend,
and the built Angular frontend. The repository's `CI/` folder contains their build/proxy configuration.
Docker Engine / Docker Desktop with Docker Compose v2 is required.

## Documentation map

- [Images, services, architecture and resource planning](CONTAINERS.md)
- [Complete environment variable reference](ENVIRONMENT.md)
- [Full annotated Compose reference](COMPOSE_REFERENCE.md)
- [Separate Heroku Container Registry deployment](HEROKU.md)
- [Containerization requirement coverage and gaps](REQUIREMENTS.md)
- [Build, size, startup and runtime measurement procedure](MEASUREMENTS.md)

Local Compose and Heroku are different deployment profiles. The Heroku backend
and Tika files are under `CI/heroku/`; Compose does not use them. The shared
frontend image uses defaults suitable for Compose and runtime overrides for Heroku.

## Start

For per-user OpenAI keys, follow the [Docker startup guide](OPENAI_DOCKER.md)
and [AI configuration](../Backend/AI/LLM_CONFIGURATION.md).

From the repository root:

```powershell
Copy-Item CI/.env.example CI/.env
# Edit CI/.env: set random POSTGRES_PASSWORD and JWT_SECRET.
# Optional: configure R2 credentials only when using s3.
# Only the development override publishes PostgreSQL on POSTGRES_PORT.
docker compose --env-file CI/.env up --build -d
docker compose --env-file CI/.env ps
```

On Linux/macOS, use `cp CI/.env.example CI/.env` for the first command.

For private Cloudflare R2 storage, follow
[`Documentation/Backend/Storage/R2_SETUP.md`](../Backend/Storage/R2_SETUP.md). The Compose file
forwards the storage driver, endpoint, bucket and credentials to the backend.
The template uses persistent local storage by default.

- Frontend: http://localhost:8080
- Backend: http://localhost:3000
- Backend through frontend proxy: http://localhost:8080/api/
- PostgreSQL is private at `db:5432` by default.
- Tika: `http://tika:9998` inside the Compose network only

The `migrate` container exits successfully after applying migrations. The backend
waits for that exit and the frontend waits for the backend listening socket.
The database container uses a separate volume and database from your host
PostgreSQL; existing host data is not imported or changed.

## Application data

Compose applies schema migrations without loading mock or demo data. Register
an account through the application to get started. Existing database volumes
retain their data; removing the seed service does not delete existing rows.

## Operations

### Optional single user

Set MOCK_USER_EMAIL and MOCK_USER_PASSWORD (12–128 characters) in CI/.env:

```sh
docker compose --env-file CI/.env --profile tools run --build --rm seed-user
```

Only the configured user is created, with the backend password hasher. Existing
accounts/passwords are unchanged; no workspaces or other mock data are inserted.
For host development, set these keys in Backend/.env and run `npm run seed:user`
from Backend after migrations. Normal startup does not invoke this seeder.

```sh
docker compose --env-file CI/.env logs -f backend
docker compose --env-file CI/.env down
```

Stopping the stack retains database and object-storage volumes. Do not use
`down -v` unless you intend to permanently delete this stack's data.
Changing `POSTGRES_PASSWORD` after the database volume has been initialized does
not change the existing database user's password; rotate it in PostgreSQL too.

## Current limitations

- This is a single-host local/demo stack, not a hardened production deployment.
  The database bootstrap user also runs migrations and the backend; production
  needs separate migration and least-privilege runtime credentials.
- Local object storage is persisted in a named volume, suitable for one host.
  Use the backend's S3/R2 driver for distributed deployments.
- The backend polls extraction jobs when `TIKA_URL` is configured (the stack sets
  `http://tika:9998`). Successful extraction saves text privately and its object key in PostgreSQL;
  invalid or empty documents fail and can be retried through the API.
- The frontend is integrated with authentication, workspaces, materials, quizzes,
  notes, results and AI settings through `/api/`. The current workspace also has
  a Generate notes dialog wired to the backend; that newer UI was not runtime-tested here.
- Backend readiness calls public GET /health and verifies database connectivity.
- Tika readiness checks /version before backend startup.
- Compose uses three networks and limits all four long-running services. See the requirement checklist
  for additional production gaps instead of assuming full rubric compliance.
- Pin reviewed image versions/digests and resolve dependency advisories before
  production deployment. No telemetry account or paid service is required.
- `Backend/docker-compose.yml` remains the older database-only setup. Do not run
  it and this stack on the same host port simultaneously.

## Container review remediation

Base images are pinned by immutable digest; moving tag labels identify the selected release family. Local Tika now builds from CI/tika.Dockerfile with an explicit curl probe. TIKA_IMAGE is superseded by that Dockerfile.

The default storage example uses local persistent storage. Set STORAGE_DRIVER=s3 and cloud credentials only for S3/R2. Database name/user and JWT settings are configurable. CORS_ORIGINS accepts comma-separated exact HTTP(S) origins; empty disables cross-origin access.

Base Compose isolates database traffic on an internal network and does not publish PostgreSQL. To use source watching and loopback database access:

```powershell
docker compose --env-file CI/.env -f docker-compose.yml -f docker-compose.dev.yml up --build -d
```

Backend/frontend/database memory and CPU limits use BACKEND_MEM_LIMIT/BACKEND_CPUS, FRONTEND_MEM_LIMIT/FRONTEND_CPUS and DB_MEM_LIMIT/DB_CPUS. Tika uses TIKA_MEM_LIMIT/TIKA_CPUS. These are initial budgets, not measured minimum requirements. Nest emits JSON; Java and nginx retain their own log formats. Startup dependency checks do not restart dependent services after a later outage.

See [WSL results](MEASUREMENTS.md) for verified startup, sizes and extraction. A clean VM and vulnerability scan remain separate checks.
