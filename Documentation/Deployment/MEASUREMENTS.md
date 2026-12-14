# Container measurements and reproducibility

## WSL run, 2026-12-14

Working tree based on 8368ee8, Linux amd64, Docker Engine 29.8.0,
Compose 5.5.1, 7.72 GiB WSL memory. Project diploma1214bench used isolated
volumes and local storage. The Docker host already had BuildKit caches.
The host restarted during earlier builds. The successful startup reused
three created containers that had never started. It initialized PostgreSQL,
applied migrations (exit 0) and passed all four healthchecks. After readiness,
CI/check-upload.mjs registered a user through nginx and uploaded a generated
PDF. It reached READY. The upload is outside the startup timer.

| Service | Idle CPU | Idle RAM (MiB) |
| --- | ---: | ---: |
| backend | 0.28% | 86.33 |
| frontend | 0.00% | 8.793 |
| db | 0.13% | 62.68 |
| tika | 0.13% | 240.9 |

Runtime checks found UID 1000 for the API and migration image. Neither node_modules/prisma nor node_modules/typescript was present in the API. The frontend could not resolve db.

Ten users each created a workspace. After account setup, ten concurrent PDF uploads reached READY in 12.836 seconds total. One input contained 10,484,000 bytes of PDF comment padding plus the document. This tests transfer near the limit with light parsing work. Use bash CI/sample-load.sh diploma1214bench on the disposable stack to repeat.

A second ten-user batch reached READY in 14.899 s. One concurrent docker stats sample during transfer follows. Heroku builds were running on the same host. Neither sample represents a peak.

| Service | Loaded CPU | Loaded RAM (MiB) |
| --- | ---: | ---: |
| backend | 26.45% | 198 |
| frontend | 3.62% | 7.133 |
| db | 0.65% | 29.55 |
| tika | 14.87% | 219.1 |

Heroku migration measured 1,181,278,302 bytes (32.165 s build), and the gateway measured 1,532,479,065 bytes (42.354 s build). Both builds reused the WSL builder cache.

These observations do not establish peak demand or minimum host capacity.

## Evidence table

| Metric | Target / definition | Result |
| --- | --- | --- |
| Local backend runtime size | <1 GB; inspect image bytes, separately note compressed registry size | 562,065,102 bytes local |
| Heroku backend runtime size | <1 GB | 562,034,219 bytes. Cached build 40.048 s |
| Frontend runtime size | <500 MB | 91,170,916 bytes local |
| Migration and Tika image sizes | Report individually, including source image version | Local migrate 1,181,082,321 bytes, local Tika 3.4.0.0-full 1,361,254,599 bytes |
| Cold build time per target | Fresh builder/cache; dependencies downloaded; record network | Partial cache backend rebuild 70.304 s. Cold build pending |
| Warm unchanged build time | Same source, same builder; all reusable layers cached | Not measured |
| One-source-file rebuild | Same lockfile, one source change; dependency layers should be reused | Not measured |
| Before/after optimization sizes | Same source/dependency versions; specify each optimization | Baseline not recorded |
| Whole-stack cold start | Start -> DB ready, migrations successful, website available and parser verified | 55.328 s to Compose readiness, parser verified separately |
| Warm restart | Existing images/volumes; same readiness definition | 29.089 s to healthy. GET /api/health returned ok |
| Idle and loaded CPU/RAM | Each service; include 10 MiB input, OCR and concurrency tests | See both samples. OCR pending |
| Shutdown time/data durability | SIGTERM under load, bounded exit, no corrupt persisted data | Idle stop 5.871 s. User count 1 before and after restart. Under load pending |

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

`up --wait` alone is not whole-system readiness: the HTTP probes do not exercise file extraction, storage or OpenAI. Distinguish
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

## Build evidence helper

Run `./CI/measure-containers.ps1` from the repository root on a Docker-enabled host. It checks all six image targets, records uncached/warm build times and image inspection, and enforces runtime size thresholds. The helper does not claim clean-host, CPU/RAM, startup or vulnerability evidence. Record those separately using the protocol above. Results remain unmeasured until actually collected.
