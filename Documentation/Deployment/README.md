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
# Fill the R2 credentials too, or set STORAGE_DRIVER=local.
# If local PostgreSQL is already running on 5432, set POSTGRES_PORT=5433.
docker compose --env-file CI/.env up --build -d
docker compose --env-file CI/.env ps
```

On Linux/macOS, use `cp CI/.env.example CI/.env` for the first command.

For private Cloudflare R2 storage, follow
[`Documentation/Backend/Storage/R2_SETUP.md`](../Backend/Storage/R2_SETUP.md). The Compose file
forwards the storage driver, endpoint, bucket and credentials to the backend.
The template defaults to R2 (`STORAGE_DRIVER=s3`); set `local` to run offline.

- Frontend: http://localhost:8080
- Backend: http://localhost:3000
- Backend through frontend proxy: http://localhost:8080/api/
- PostgreSQL: localhost:5432 (or the configured `POSTGRES_PORT`)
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
- The backend health check checks TCP availability, not database health.
- Tika has no Compose healthcheck; `service_started` does not prove parser readiness.
- Compose uses one project-scoped default bridge network, not separate network
  tiers. Resource limits currently cover Tika only. See the requirement checklist
  for additional production gaps instead of assuming full rubric compliance.
- Pin reviewed image versions/digests and resolve dependency advisories before
  production deployment. No telemetry account or paid service is required.
- `Backend/docker-compose.yml` remains the older database-only setup. Do not run
  it and this stack on the same host port simultaneously.
