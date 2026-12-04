# Container measurements and reproducibility

No Docker measurements were available during this documentation update. The
following is a collection protocol, not benchmark results. Do not copy estimates
from planning documents into the Results column.

## Evidence table

| Metric | Target / definition | Result |
| --- | --- | --- |
| Local backend runtime size | <1 GB; inspect image bytes, separately note compressed registry size | Not measured |
| Heroku backend runtime size | <1 GB | Not measured |
| Frontend runtime size | <500 MB | Not measured |
| Migration and Tika image sizes | Report individually, including source image version | Not measured |
| Cold build time per target | Fresh builder/cache; dependencies downloaded; record network | Not measured |
| Warm unchanged build time | Same source, same builder; all reusable layers cached | Not measured |
| One-source-file rebuild | Same lockfile, one source change; dependency layers should be reused | Not measured |
| Before/after optimization sizes | Same source/dependency versions; specify each optimization | Baseline not recorded |
| Whole-stack cold start | Start -> DB ready, migrations successful, website available and parser verified | Not measured |
| Warm restart | Existing images/volumes; same readiness definition | Not measured |
| Idle and loaded CPU/RAM | Each service; include 10 MiB input, OCR and concurrency tests | Not measured |
| Shutdown time/data durability | SIGTERM under load, bounded exit, no corrupt persisted data | Not measured |

## Build and size collection

Record Git SHA, Docker/Compose versions, host OS/CPU/RAM, engine memory limits,
storage driver, cache state, exact base-image digests and dependency lockfiles.
An image tag alone is not a fully reproducible digest. Use dedicated benchmark
tags and keep results in a dated report under Documentation.

From the repository root in PowerShell, with Docker running:

```powershell
git rev-parse HEAD
docker version
docker compose version

Measure-Command {
  docker build --progress plain -f CI/backend.Dockerfile --target runtime -t ai-study-backend:bench .
  if ($LASTEXITCODE -ne 0) { throw 'Backend build failed' }
}
Measure-Command {
  docker build --progress plain -f CI/frontend.Dockerfile -t ai-study-frontend:bench .
  if ($LASTEXITCODE -ne 0) { throw 'Frontend build failed' }
}
docker image inspect ai-study-backend:bench --format '{{.Size}}'
docker image inspect ai-study-frontend:bench --format '{{.Size}}'
docker history ai-study-backend:bench
```

Repeat for both `migrate` targets and Heroku Tika using their documented build
recipes. Repeat identical builds for warm-cache times. A `--no-cache` build alone
does not represent a clean machine if base images are already pulled; report
whether image pull time is included. Use a disposable builder for a true cold-cache
experiment rather than deleting another developer's shared cache.

Compare before/after optimizations only when both artifacts actually exist. Use
the same commit/dependencies or explain the differences. Separate local unpacked
image bytes from compressed transfer sizes; don't claim one is the other.

## Startup and runtime collection

Use a dedicated benchmark environment and protect its private `.env` file.
`docker compose --env-file CI/.env up --build -d` is the canonical local command.
Capture a timestamp before startup, inspect `docker compose ... ps`, verify the
website, and upload a small known PDF to confirm the material reaches READY.

`up --wait` alone is not whole-system readiness: Tika has no healthcheck, and
backend TCP health does not prove database/storage/OpenAI readiness. Distinguish
fresh database initialization from a warm volume; do not delete real volumes to
simulate cold starts. Optional provider tests are separate, billable experiments.

```powershell
docker compose --env-file CI/.env ps
docker compose --env-file CI/.env logs --timestamps db migrate backend frontend tika
docker stats --no-stream
```

Record per-container CPU%, memory used/limit, PIDs and network/disk I/O during
idle, extraction, generation, quiz submission and a ten-user workload. Capture
OOM/restart events and p50/p95 latency, not just averages. Scrub user identifiers,
tokens and document contents before storing evidence. `docker stats` is a manual
sample, not Prometheus or a persistent monitoring dashboard.

## Lifecycle, security and cleanup

Run explicit image user/config inspection and a current image vulnerability
scanner before claiming non-root/CVE compliance. Check migration images too.
Verify `docker compose ... stop` preserves data after restarting and that active
extraction receives cancellation. Never use `down -v` on data that must be kept.

CI currently builds without publishing and has no production image retention
job. Inspect `docker image ls` and remove only your disposable benchmark tags
after collecting evidence, for example:

```powershell
docker image rm ai-study-backend:bench ai-study-frontend:bench
```

This is manual cleanup, not implementation of the advanced automatic-retention
requirement. Production registry retention must preserve deployed/recovery images.
