# Heroku deployment profile

For the newly implemented GitHub Actions release path, use
[automated deployment setup](AUTOMATION.md). The commands below remain the manual
operator alternative; older statements that CI has no deployment job are superseded.

Status: build recipes and tests implemented; live deployment, DNS/TLS and
end-to-end production behavior are not verified. Container Registry uses
Cedar-generation apps. Local Compose is retained for local deployment.

```mermaid
flowchart LR
  Browser[Browser] --> FE[Frontend app: Angular + nginx]
  FE -->|HTTPS API_ORIGIN| BE[Backend app: NestJS]
  BE --> PG[(Managed Heroku Postgres)]
  BE --> R2[(Private Cloudflare R2)]
  BE -->|HTTPS + shared bearer token| Gateway[Tika app: Node gateway]
  Gateway -->|loopback:9998| Java[Java Tika parser]
  Gateway -->|stdin / stdout| Office[LibreOffice preview converter]
  BE -->|HTTPS + per-user credential| OpenAI[OpenAI API]
  Release[Backend release task] --> PG
```

## Files and local compatibility

| Artifact | Usage |
| --- | --- |
| `CI/heroku/backend.Dockerfile` | Heroku runtime and migration release targets |
| `CI/heroku/prepare-migrations.mjs`, `prisma.config.ts`, `migrate.mjs`, `verify-history.mjs` | Generate separate SQL profile and refuse incompatible history |
| `CI/heroku/tika.Dockerfile`, `start-tika.mjs`, `tika-gateway.mjs` | Authenticated gateway, loopback Java and isolated Office conversion |
| `CI/frontend.Dockerfile`, `CI/nginx.conf.template` | Shared frontend; local defaults or Heroku PORT/API_ORIGIN |

`docker-compose.yml`, `CI/backend.Dockerfile` and canonical Prisma migrations are
not rewritten for Heroku. Local frontend defaults remain 8080/backend:3000;
optional Tika token support is unset locally. This preserves intended local
behavior, but a full local Docker regression still needs execution.

## Provision and configure

Create three Heroku apps and attach a Postgres add-on to the backend. Use a fresh
database with this profile. Set private values through Settings > Reveal Config
Vars; see the [complete environment reference](ENVIRONMENT.md). Do not build or
deploy a Postgres dyno: persistent DB data belongs in the managed service.

- Backend: DATABASE_URL from the add-on; NODE_ENV=production; JWT_SECRET;
  AI_KEYRING/AI_ACTIVE_KEY_ID; STORAGE_DRIVER=s3 and R2 bucket/endpoint/credentials;
  PROCESSING_WORKER_ENABLED=true; TIKA_URL; matching TIKA_API_TOKEN.
- Tika: the same private TIKA_API_TOKEN (32-256 URL-safe characters).
- Frontend: API_ORIGIN, actual backend HTTPS origin, without a path/trailing slash.
- Heroku supplies PORT. No port mappings or Compose volumes are transferred.

User-supplied Tika origin:
`https://ai-study-workspace-tika-8dc6ed1348a7.herokuapp.com`.
Requested backend custom origin: `https://api.ai-study-workspace.pr0gress.me`.
Use that custom origin only when configured in Heroku with working DNS and TLS.
The presence of an app URL is not proof that its container is deployed.

## Build, push and release

Start Docker Desktop and install/log in to the Heroku CLI. In PowerShell, from
the repository root, replace names with the three existing app names:

```powershell
$backendApp = "YOUR-BACKEND-APP"
$frontendApp = "YOUR-FRONTEND-APP"
$tikaApp = "YOUR-TIKA-APP"
heroku login
heroku container:login
heroku stack:set container --app $backendApp
heroku stack:set container --app $frontendApp
heroku stack:set container --app $tikaApp

docker build --platform linux/amd64 -f CI/heroku/tika.Dockerfile -t "registry.heroku.com/$tikaApp/web" .
docker push "registry.heroku.com/$tikaApp/web"
heroku container:release web --app $tikaApp

docker build --platform linux/amd64 -f CI/heroku/backend.Dockerfile --target runtime -t "registry.heroku.com/$backendApp/web" .
docker build --platform linux/amd64 -f CI/heroku/backend.Dockerfile --target migrate -t "registry.heroku.com/$backendApp/release" .
docker push "registry.heroku.com/$backendApp/web"
docker push "registry.heroku.com/$backendApp/release"
heroku container:release web release --app $backendApp

docker build --platform linux/amd64 -f CI/frontend.Dockerfile -t "registry.heroku.com/$frontendApp/web" .
docker push "registry.heroku.com/$frontendApp/web"
heroku container:release web --app $frontendApp
heroku open --app $frontendApp
```

Run commands individually and stop on failures; a failed migration must be
investigated before deploying the frontend. GitHub connection does not execute
these commands. The active CI workflow has no registry push/deploy job, including
on manual or version-tag runs. Never publish private images to a public registry.

## Database profile and TLS

Heroku restricts direct role creation. The separate migration copy omits local
NOLOGIN groups/grants, preserves business tables/triggers/indexes and denies
PUBLIC access to schema/AI credentials. It uses the managed owner credential,
not the local reporting/write group model. The release guard compares applied
checksums and rejects a different migration profile. Original SQL is untouched.
Do not run canonical migration tooling against this database or point the Heroku
release image at a local application database.

The Heroku backend image defaults PGSSLMODE=no-verify for encrypted `pg` transport
without certificate verification; the CLI config requires TLS. This follows the
documented Heroku Node connection pattern but does not authenticate the server
certificate. Configure trusted CA verification in both clients when available.
Keep encryption keyring versions for any backups containing saved API keys.

## Verification, failure and rollback

Use `heroku logs --tail --app <app>` and `heroku releases --app <app>` to inspect
startup/releases. GET /health checks PostgreSQL readiness and returns 200 or 503. Tika's root/unauthenticated
requests return 401 by design. Verify a known document reaches READY, then test
AI settings, quiz generation, quiz grading/draft recovery and the backend note API.

Rollback procedure: select a known good release using `heroku releases`, then
`heroku rollback <release-version> --app <app>`. Code rollback does not reverse
schema changes or external storage writes. A successful rollback/data recovery
test has not been recorded. Keep migrations backward-compatible and take backups
before production schema changes.

The Heroku router has an approximately 30-second initial response window. The
gateway cancels parsing at 27 seconds; slow documents can fail. Synchronous AI
may also exceed the router limit. Larger application timeouts cannot fix this.
The parser app can run one LibreOffice conversion alongside extraction. Tika starts with a 512 MiB heap setting, but parent/child JVM/native/OCR overhead
needs additional dyno memory; start testing with at least 1 GiB and measure.
No production sizing or paid resource is provisioned by this documentation.

Implementation-side companion: [CI/heroku runbook](../../CI/heroku/README.md).
References: [Heroku container runtime](https://devcenter.heroku.com/articles/container-registry-and-runtime),
[Heroku Postgres credentials](https://devcenter.heroku.com/articles/heroku-postgresql-credentials).
