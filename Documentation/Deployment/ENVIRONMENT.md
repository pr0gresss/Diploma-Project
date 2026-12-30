# Environment variable reference

Source of truth: [backend validation](../../Backend/src/config/environment.ts),
[Compose](../../docker-compose.yml), [Compose example](../../CI/.env.example),
[backend example](../../Backend/.env.example), [frontend image](../../CI/frontend.Dockerfile)
and [Heroku files](../../CI/heroku/README.md). Values below describe current code.
Examples are placeholders, not deployable secrets.

## Configuration locations

| Mode | Where settings come from |
| --- | --- |
| Host backend | `Backend/.env` or process environment |
| Local Compose | `CI/.env` via `docker compose --env-file CI/.env ...`; Compose forwards only variables declared in its services |
| Heroku | Each app's Config Vars; local `.env` files are not uploaded or automatically read |
| Angular browser | `API_BASE_URL` is an Angular injection token (default `/api`), not a runtime container ENV variable |

Do not pass secrets as build arguments or bake them into Dockerfile `ENV`.
`.dockerignore` excludes `.env` files from the build context. Keep production
values out of commits, screenshots, artifacts and support logs. A copied
`.env.example` must be edited: password placeholders are not safe credentials.

## Backend runtime (all validated variables)

| Variable | Default / required | Meaning |
| --- | --- | --- |
| `NODE_ENV` | `development`; images set `production` | `development`, `test`, or `production` |
| `DATABASE_URL` | Required | PostgreSQL connection URL; URL-encode password components; Heroku add-on manages its value |
| `PORT` | `3000` | HTTP listener, integer 1-65535; Heroku supplies its own port |
| `JWT_SECRET` | Required, >=32 characters | Private access-token signing secret |
| `JWT_ISSUER` | `ai-study-workspace` | Validated token issuer |
| `JWT_AUDIENCE` | `ai-study-workspace-api` | Validated token audience |
| `JWT_ACCESS_TTL` | `15m` | Access-token lifetime |
| `STORAGE_DRIVER` | `local` | `local` or `s3`; use `s3` on Heroku |
| `STORAGE_ROOT` | `.storage`; Compose `/app/.storage` | Local object directory; requires a volume for persistence |
| `S3_BUCKET` | Required for `s3` | Existing private bucket name |
| `S3_REGION` | `auto` | S3 signing region; R2 requires `auto` |
| `S3_ENDPOINT` | Optional | HTTP(S) service origin; no bucket path, credentials or query; R2 requires HTTPS |
| `AWS_ACCESS_KEY_ID` | Required for `s3` | Bucket-scoped S3 credential ID |
| `AWS_SECRET_ACCESS_KEY` | Required for `s3` | Matching S3 signing secret; not a Cloudflare global API key |
| `AWS_SESSION_TOKEN` | Optional | Temporary S3 credentials only; normally blank for R2 |
| `PREVIEW_VIA_TIKA` | Heroku backend image | Enabled by default on Heroku. Uses TIKA_URL and TIKA_API_TOKEN for Office previews when PREVIEW_URL is unset. |
| `PREVIEW_URL` | Optional | Private LibreOffice service origin, http://preview:8080 in Compose |
| `PREVIEW_API_TOKEN` | Optional | Shared 32–256 character URL-safe bearer token for an HTTPS preview service |
| `TIKA_URL` | Optional | Parser HTTP(S) origin; Compose fixes this to `http://tika:9998` |
| `TIKA_TIMEOUT_MS` | `60000`, range 1-300000 | Extraction HTTP deadline |
| `TIKA_API_TOKEN` | Optional | 32-256 URL-safe characters; sends bearer authentication to the protected gateway; requires HTTPS `TIKA_URL` |
| `PROCESSING_WORKER_ENABLED` | `true` | `false` disables extraction polling and stale-job recovery |
| `AI_KEYRING` | Optional for non-AI use | JSON object: version ID -> base64-encoded random 32-byte AES key; needed to save/use user credentials |
| `AI_ACTIVE_KEY_ID` | Required when keyring configured | Version used for newly saved/replaced API keys |
| `LLM_TIMEOUT_MS` | `45000`, range 1-300000 | Generation provider deadline; not a promise of response time |
| `LLM_MAX_CONTEXT_CHARS` | `60000`, range 1-1000000 | Total source/prompt/schema character budget, not token budget |
| `LLM_MAX_OUTPUT_TOKENS` | `8192`, range 1-131072 | Provider completion-token ceiling; selected model may impose lower limits |

The Compose example chooses `LLM_MAX_CONTEXT_CHARS=100000`; this differs from the
backend default. Use a limit compatible with the selected model and leave room
for instructions/schema. Blank optional values become unset where validated.
Malformed supplied configuration stops startup; absent encryption configuration
permits non-AI features but AI key operations fail closed.

`TIKA_API_TOKEN` and `PROCESSING_WORKER_ENABLED` are not forwarded from `CI/.env`
by the current Compose file. Local Compose uses its private unauthenticated Tika
service and the worker's default `true`. Setting an arbitrary variable in `.env`
does not inject it into a container unless Compose explicitly forwards it.

## Compose interpolation and official database image

| Variable | Default / required | Meaning |
| --- | --- | --- |
| `POSTGRES_PASSWORD` | Required | Initial database password; use random URL-safe hex because Compose interpolates it into `DATABASE_URL` |
| `POSTGRES_PORT` | `5432` | Development-only loopback host port; set `5433` if occupied |
| `BACKEND_PORT` | `3000` | Loopback host API port; internal listener remains 3000 |
| `FRONTEND_PORT` | `8080` | Loopback host website port; internal listener remains 8080 |
| CORS_ORIGINS | Empty in Compose | Comma-separated exact HTTP(S) origins. Empty disables CORS. |
| `MOCK_USER_EMAIL` | Empty at service level | Optional tools-profile seeder account |
| `MOCK_USER_PASSWORD` | Empty; 12-128 characters when used | Optional private seed password; normal startup never seeds |
| `POSTGRES_DB` | `study_workspace` in Compose | Database created by official image on first initialization |
| `POSTGRES_USER` | `study` in Compose | Bootstrap database administrator; shared by local migration/runtime services |
| `JAVA_TOOL_OPTIONS` | Fixed local `-Xms128m -Xmx768m` | Tika JVM options in Compose; CPU/memory limits are Compose settings, not ENV |

Internal service ports and Tika origin follow Compose DNS. Editing `POSTGRES_PASSWORD` does not rotate an initialized volume's
password; change the database role password as well.

## Frontend container

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `8080` | Rendered nginx listener; supplied by Heroku in cloud deployment |
| `API_ORIGIN` | `http://backend:3000` | Backend origin with no path/trailing slash; nginx strips `/api/` before proxying |
| `NGINX_ENVSUBST_FILTER` | `^(PORT|API_ORIGIN)$` | Restricts startup template substitution so `$uri`, `$proxy_host` and other nginx variables survive |

For the requested custom domain, use `API_ORIGIN=https://api.ai-study-workspace.pr0gress.me`
only after backend domain routing and TLS are configured. It is not a secret.
Compose does not override these image defaults. No browser build needs an OpenAI key.

## Heroku-specific settings

| App / variable | Meaning |
| --- | --- |
| Backend `PGSSLMODE` | Heroku image defaults to `no-verify`: encrypted `pg` connection without certificate verification; local images do not set it |
| Tika `PORT` | Heroku-supplied public gateway port; image default 8080 for isolated tests; must differ from private 9998 |
| Tika `TIKA_API_TOKEN` | Required shared bearer token, identical to backend setting |
| Tika `JAVA_TOOL_OPTIONS` | Image default `-Xms128m -Xmx512m`; launcher also supplies JVM heap flags; not a fully externalized tuning interface |

Tika image tag, private parser port 9998, gateway upload/output limits and deadline
are code/image settings, not current environment variables. Heroku migration CLI
requires TLS via its separate config; certificate trust must be configured for
both `pg` and Prisma if moving to verified database certificates. The built-in
OpenAI origin is fixed to the official API as a security boundary; arbitrary
provider URLs and legacy gateway variables are not supported.

See [OpenAI key rotation](../Backend/AI/LLM_CONFIGURATION.md),
[R2 setup](../Backend/Storage/R2_SETUP.md), and [Heroku deployment](HEROKU.md).
