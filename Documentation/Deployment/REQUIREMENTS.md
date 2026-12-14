# Containerization requirement coverage

Reviewed 2026-12-14 against repository source. **Implemented** means code/config
exists; **partial** means an important part is absent; **missing** means not
implemented; **unmeasured** means no reproducible runtime evidence is recorded.
This is not a self-awarded score or proof of a successful production deployment.

## Minimum requirements

| Requirement | Status and evidence / remaining work |
| --- | --- |
| Containerize every application component | Implemented recipes: frontend, backend, migration task, official PostgreSQL/Tika, separate protected Heroku Tika. OpenAI and R2 are external APIs. WSL startup and PDF extraction verified. |
| Separate Dockerfile per application service | Implemented for backend/frontend and Heroku Tika; migrations/seeder reuse backend targets; official third-party images need no custom local Dockerfile. |
| Correct layer order; multi-stage build | Implemented: manifests before source, explicit builds, separate runtime/migrate stages. |
| `.dockerignore` | Implemented: host dependencies, Git, environment files, output/storage are excluded. |
| All settings through ENV | Database identity, JWT parameters, CORS allowlist, storage and resource budgets are configurable. Internal service names and ports follow Compose DNS. |
| Persistent volumes | Implemented locally for PostgreSQL and local uploads; Heroku uses managed DB/R2, not local disk. |
| EXPOSE and port mappings | Backend 3000, nginx and Heroku gateway 8080. Heroku supplies PORT. |
| Backend <1 GB; frontend <500 MB | Both local images pass. See [measurements](MEASUREMENTS.md). Migration/Tika images are separately listed, not hidden in runtime totals. |
| Remove temporary files and package caches | BuildKit mounts isolate npm downloads. |
| No unnecessary runtime tools | Partial: frontend runtime has no Node builder and backend installs production dependencies separately; migration image retains full build tooling. Inventory and CVE scan pending. |
| No secrets in images/commits | Build recipes use runtime settings and ignore `.env`; CI uses synthetic values. Full image-layer and repository-history secret scans are not recorded. |
| Non-root USER | Node runtime, migrations and seed use node. nginx and Heroku Tika inherit upstream users. PostgreSQL drops privileges during initialization. |
| Version images; no production latest | Digest-pinned Node, nginx, PostgreSQL and Apache Tika 3.4.0.0-full. |
| `docker compose up`, dependencies | Implemented config: DB healthy -> migrations exit 0 -> backend -> frontend; backend waits for Tika HTTP readiness. Tools-profile seeder is intentionally optional. Full clean-machine startup remains unverified. |
| Isolated networks | Three bridges including an internal database tier. |
| `.env` and `.env.example` | Implemented: CI/.env.example plus --env-file; replace all sample passwords and configure encryption. Some validated variables are not forwarded by Compose. |
| Launch README, image/container descriptions, ENV list, architecture | Documented in [deployment index](README.md), [inventory](CONTAINERS.md), [ENV reference](ENVIRONMENT.md), and [full Compose reference](COMPOSE_REFERENCE.md). |
| Minimum CPU/RAM | Proposed demonstration budget documented; measured minimum remains unknown. |

## Advanced requirements

| Requirement | Status |
| --- | --- |
| Custom reusable dependency base image | Missing. Local Docker build stages are not a separately published custom base image. |
| Conditional/layer caching | Implemented lockfile/source separation, npm runner cache and per-image Buildx caches; unchanged layers reused, workflow still runs. |
| Pipeline cleanup of old images | Missing. CI does not push images; production retention/cleanup automation is not defined. Manual safe cleanup guidance is in measurements. |
| Alpine/distroless where appropriate | Partial: nginx/Postgres use Alpine, Node uses Debian slim, full Tika uses Apache's distribution. No distroless build. |
| Documented cache strategy | Implemented in image inventory and CI docs. |
| Healthcheck for every container | PostgreSQL pg_isready, Tika /version, API /health and nginx /. One-shot tasks use exit status. |
| CPU/memory limits | All long-lived Compose services have configurable CPU and RAM limits. |
| Graceful shutdown/signals | Implemented hooks/abort handling and supervised Heroku Java process; under-load shutdown and orphan-process behavior still need runtime tests. |
| Automatic restart | Implemented for long-lived local services; one-shot tasks intentionally do not restart. Heroku lifecycle is platform-managed. |
| Structured JSON output | Nest JSON with credential redaction. nginx and Java keep native formats. |
| Separate dev/test/prod Compose files | Production-style base plus development override. Tests use isolated Compose projects. |
| Compose overrides | Explicit docker-compose.dev.yml for watch mode and database access. |
| Docker secrets / external vault | Partial: Heroku Config Vars used as deployment configuration; no Docker secrets mounts or dedicated vault integration. Plain local .env requires filesystem protection. |
| Network policies | Bridge isolation with no host database binding in the base configuration. |
| Prometheus integration | Missing; no metrics endpoint or exporter stack. |
| Centralized logging | Missing application collector/log-drain configuration; stdout and Heroku log viewing are not a centralized analytics solution. |
| Container debugger mode | Missing documented runnable debug container/override; backend host `start:debug` alone does not satisfy this. |
| Performance metrics | WSL measurements recorded. No persistent dashboard. |

## Restrictions and remaining risks

- No privileged mode, runtime package installation or database-inside-backend
  container is defined. Dependencies are installed at build time.
- Source-folder COPY is filtered by `.dockerignore`; host `node_modules` and Git
  are not copied. Generated Prisma code is built inside the image.
- Runtime app logs go to stdout/stderr. Tika has a Node supervisor; migration and
  seeder exit codes gate startup. Test actual signals and Java subprocess cleanup.
- Sample environment files are examples, not secure defaults. Change passwords
  before startup; the bootstrap local DB user is overly privileged for production.
- No image vulnerability scan or CVE-free result is recorded.
  Dependency audit findings must be remediated, not hidden by documentation.
- Do not publish private images to public registries. CI has push:false; production
  commands target the app's Heroku registry. Registry access/retention is external.
- Physical container paths for application binaries and object keys are normal
  implementation details; configurable deployment endpoints/storage roots belong
  in environment. Current remaining fixed configuration is explicitly listed.

## Presentation evidence still required

Extend the WSL results with a clean VM, cold/warm build times, a vulnerability scan,
and a deployment/rollback demonstration. Keep measured results separate from
targets and estimates. The documentation alone does not close these items.
