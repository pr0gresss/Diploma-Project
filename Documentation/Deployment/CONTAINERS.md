# Images and running containers

This describes the committed build recipes, not measured image sizes or a claim
that the full assessment is complete. See [coverage](REQUIREMENTS.md) and
[measurement protocol](MEASUREMENTS.md).

## Service interactions

```mermaid
flowchart LR
  Browser[Browser] -->|HTTP localhost:8080| Frontend[Angular files + nginx]
  Frontend -->|/api stripped; backend:3000| Backend[NestJS API + extraction poller]
  Backend --> DB[(PostgreSQL 17)]
  Backend --> Objects[(Local object volume OR private R2)]
  Backend -->|private PUT /tika :9998| Tika[Apache Tika]
  Backend -->|HTTPS; user key; text only| OpenAI[Official OpenAI API]
  Migration[One-shot Prisma migration] --> DB
  DB --- PGVolume[(postgres-data)]
```

The frontend bridge connects nginx and the API. The backend bridge connects the API and Tika. The internal db bridge connects PostgreSQL, the API, migrations and seed-user. Only the development override publishes the database on loopback.

In Heroku, frontend, backend and protected Tika are separate apps; managed
Postgres and R2 hold persistent data. Tika's gateway is publicly routed, but its
Java parser binds only to loopback. Backend and frontend remain separate images.
See the [Heroku diagram/runbook](HEROKU.md).

## Image inventory

| Recipe / target | Purpose and base choice | Runtime contents and user | Final size |
| --- | --- | --- | --- |
| `CI/backend.Dockerfile:runtime` | NestJS; Node 24 Debian slim for Node/native-library compatibility | Production dependencies, generated Prisma client/dist, storage smoke utility; explicit `USER node` | 562,065,102 bytes |
| `CI/backend.Dockerfile:migrate` | One-shot schema deploy and optional seeder; build-stage Node slim | Includes Prisma CLI, schema and development tooling; runs as node | 1,181,082,321 bytes |
| `CI/frontend.Dockerfile:runtime` | Angular static assets served by nginx unprivileged Alpine | No Node compiler/dev server; user inherited from upstream unprivileged base | 91,170,916 bytes |
| `CI/heroku/backend.Dockerfile:runtime` | Separate Heroku NestJS image; Node 24 Debian slim | Production dependencies/dist only, `USER node`; Heroku-specific database TLS environment | 562,034,219 bytes |
| `CI/heroku/backend.Dockerfile:migrate` | Heroku-compatible Prisma migration profile | CLI/build tooling plus generated role-free migration copy and history guard; runs as node | 1,181,278,302 bytes |
| `CI/heroku/tika.Dockerfile:runtime` | Pinned `apache/tika:3.4.0.0-full` plus Node binary from Node 24 slim | Java, parsers/OCR, Node supervisor and authenticated gateway; user inherited from Apache base, not an explicit final `USER` | 1,532,479,065 bytes |
| `postgres:17-alpine` | Official external database image | Database engine and official initialization entrypoint | Not measured |
| CI/tika.Dockerfile | Apache Tika 3.4.0.0-full with curl | Full parser/OCR distribution | 1,361,254,599 bytes |

Migration and seed services reuse a backend target; they are commands of the same
service codebase, not separate application codebases needing duplicated Dockerfiles.
The Heroku Java+gateway container is purpose-specific, and Node supervises the
Java child with signal/exit handling. It does not contain the database or backend.

## Build and layer strategy

```mermaid
flowchart TD
  Locks[package.json + lockfile] --> Install[npm ci --ignore-scripts]
  Install --> BackendSource[Copy backend source]
  BackendSource --> Prisma[Explicit Prisma generate]
  Prisma --> Nest[Nest production build]
  Nest --> Runtime[Copy dist + production dependencies into slim runtime]
  Nest --> Migration[Migration image retains CLI]
  BackendLocks --> Prune[npm ci --omit=dev --omit=optional]
  Prune --> Runtime
  FrontendLocks[Frontend manifests] --> FEInstall[npm ci]
  FEInstall --> FESource[Copy frontend source + Angular build]
  FESource --> Nginx[Copy browser assets into unprivileged Alpine nginx]
```

Manifests are copied before source, so source edits reuse dependency layers.
Prisma generation happens at build time. Frontend runtime excludes Node and
Angular build dependencies. Backend runtime excludes development dependencies;
its migration target intentionally retains the CLI. `.dockerignore` filters
host `node_modules`, `.git`, builds, coverage, storage, private environment files,
editor directories and generated host Prisma output. `COPY Backend/ ./` and
`COPY Frontend/ ./` rely on that filter; they do not copy the whole repository.

Buildx uses per-image GitHub Actions layer caches. npm download caches are used
on CI runners. A wholly unchanged build can reuse layers, but CI still schedules
validation jobs. BuildKit cache mounts exclude npm downloads from exported layers. CI enforces runtime image size limits.

## Container inventory

| Container | Internal / host port | Persistent data | Health/dependency behavior | Limits / restart |
| --- | --- | --- | --- | --- |
| `db` | 5432 / dev only  `127.0.0.1:${POSTGRES_PORT:-5432}` | `postgres-data:/var/lib/postgresql/data` | `pg_isready`; migration waits healthy | Configurable CPU/RAM; `unless-stopped` |
| `migrate` | None | Writes schema to database, no own volume | Waits for DB health; exit 0 gates backend | No limits; restart `no` |
| `tika` | 9998 / not published | None; parser scratch is ephemeral | HTTP /version gates backend | 1 GiB memory, 1 CPU; `unless-stopped` |
| `backend` | 3000 / `127.0.0.1:${BACKEND_PORT:-3000}` | `object-storage:/app/.storage` for local driver | HTTP /health checks PostgreSQL after migration and Tika readiness | Configurable CPU/RAM; `unless-stopped`, `init: true` |
| `frontend` | 8080 / `127.0.0.1:${FRONTEND_PORT:-8080}` | None; compiled assets are immutable | HTTP root via wget; waits for backend HTTP health | Configurable CPU/RAM; `unless-stopped` |
| `seed-user` (tools profile) | None | Creates optional account in DB | Waits for migrations; not started by normal `up` | No limits; restart `no` |
| Heroku backend / release | Web `$PORT` / routed HTTPS; release has no listener | Managed DB + R2; never rely on dyno disk | Public GET /health checks DB; release exit gates rollout | Platform dyno sizing/restarts, not Compose policies |
| Heroku Tika | Gateway `$PORT`, Java loopback 9998 / routed HTTPS | None | CI startup/extraction smoke test; no Docker HEALTHCHECK | Platform sizing; gateway one extraction at a time; Java supervised |
| Heroku frontend | `$PORT` / routed HTTPS | None | No image HEALTHCHECK; local Compose's HTTP check is not transferred by registry deployment | Platform sizing/restarts |

The environment reference lists all [settings and defaults](ENVIRONMENT.md).
Uploads persist in the local volume only with the local driver; R2 objects are
external and are not backed up by Docker volume operations. `docker compose down`
keeps named volumes; `down -v` deliberately destroys them. Backup the database,
objects and AI encryption keyring together for recoverable data.

## Resource planning and process lifecycle

**Proposed starting budget, not a measured minimum:** 2 CPUs and 4 GiB available
to the local Docker engine for a small-file demonstration; allow 4 CPUs/8 GiB for
image builds or OCR-heavy testing. These are engineering estimates. Actual minima
depend on document size, parser plugins and concurrent use and must be measured.
Tika defaults to 1 CPU/1 GiB; its heap setting leaves limited
room for native memory and OCR subprocesses, so complex files may need more.

Nest enables shutdown hooks. The extraction worker clears its timer, aborts its
active HTTP request and awaits its cycle; Prisma disconnects. Exec-form Node
commands receive termination signals, and local backend `init: true` reaps child
processes. Heroku Tika's Node launcher forwards termination to Java and bounds
shutdown before force-killing the child. nginx/official database image behavior
comes from their entrypoints; graceful shutdown under load is not benchmarked.

Logs go to stdout/stderr. Nest emits JSON with credential redaction.
There is no Prometheus endpoint, centralized log collector, correlation-ID
middleware, container performance dashboard or published debug port. These are
assessment gaps, not implied by the presence of Docker or Heroku logs.
