# Heroku Container Registry deployment

Automatic main deployments and explicit manual deployment are now implemented.
See [GitHub environment setup](../../Documentation/Deployment/AUTOMATION.md).
The manual commands here remain available for first-image/dyno bootstrap and
operator recovery. CI now exports validated images for the serialized deploy job;
older statements below that CI never deploys are superseded.

This profile uses three Cedar-generation Heroku apps (frontend, backend, Tika),
a Heroku Postgres add-on on the backend, and Cloudflare R2 object storage.
Local `docker-compose.yml`, `CI/backend.Dockerfile`, and canonical Prisma
migrations are not changed. GitHub Actions validates images but does not deploy.

## 1. Provision and configure

Create the three apps in Heroku and select the `container` stack. Container
Registry deployment requires Cedar-generation apps. Attach Heroku Postgres to
the backend via Resources > Add-ons; choose a plan in the dashboard. It supplies
`DATABASE_URL`. Do not deploy a Postgres container: dyno disk is ephemeral.

Use a fresh Heroku database for this profile. Its role grants differ from the
local profile, so its migration checksums differ. The release image rejects
an incompatible migration history. Do not point the normal Compose migration
image at a Heroku database or the Heroku image at a local database.

Set these variables in Settings > Reveal Config Vars. Private local `.env`
files are not read by Heroku and must not be copied into an image.

| App | Variable | Value |
| --- | --- | --- |
| Backend | `NODE_ENV` | `production` |
| Backend | `DATABASE_URL` | Supplied by Postgres add-on |
| Backend | `JWT_SECRET` | Random secret of at least 32 characters |
| Backend | `AI_KEYRING` | JSON mapping key ID to a base64-encoded random 32-byte encryption key |
| Backend | `AI_ACTIVE_KEY_ID` | An ID present in `AI_KEYRING`, e.g. `v1` |
| Backend | `STORAGE_DRIVER` | `s3` |
| Backend | `S3_BUCKET` | R2 bucket name |
| Backend | `S3_REGION` | `auto` |
| Backend | `S3_ENDPOINT` | `https://<account-id>.r2.cloudflarestorage.com` |
| Backend | `AWS_ACCESS_KEY_ID` | R2 S3 access key ID |
| Backend | `AWS_SECRET_ACCESS_KEY` | Matching R2 S3 secret |
| Backend | `TIKA_URL` | Actual Tika app HTTPS origin, without a path |
| Backend | `TIKA_API_TOKEN` | Same random token as Tika app, 32-256 URL-safe characters |
| Backend | `PROCESSING_WORKER_ENABLED` | `true` |
| Tika | `TIKA_API_TOKEN` | Same token as backend |
| Frontend | `API_ORIGIN` | Actual backend HTTPS origin, without a trailing slash |

Heroku supplies `PORT`; do not set it manually. Use each app's actual hostname
from its dashboard, which may include a generated suffix. `JWT_ISSUER`,
`JWT_AUDIENCE`, `JWT_ACCESS_TTL`, `TIKA_TIMEOUT_MS`, and `LLM_*` operational limits
can retain their backend defaults. OpenAI API keys are entered per user through
website settings. Preserve the encryption keyring when restoring encrypted data.

Use a memory allocation with enough room for the JVM, its parser subprocess,
OCR and LibreOffice. Start testing Tika with at least 1 GB and monitor memory; complex/OCR
documents may need more. The gateway allows one extraction and one Office conversion at a time.

## 2. Log in and select app names

Start Docker Desktop. In PowerShell, from the repository root:

```powershell
$backendApp = "YOUR-BACKEND-APP"
$frontendApp = "YOUR-FRONTEND-APP"
$tikaApp = "YOUR-TIKA-APP"

heroku login
heroku container:login
heroku stack:set container --app $backendApp
heroku stack:set container --app $frontendApp
heroku stack:set container --app $tikaApp
```

## 3. Deploy Tika

```powershell
docker build --platform linux/amd64 -f CI/heroku/tika.Dockerfile -t "registry.heroku.com/$tikaApp/web" .
docker push "registry.heroku.com/$tikaApp/web"
heroku container:release web --app $tikaApp
heroku logs --tail --app $tikaApp
```

The Node gateway listens on Heroku's port and requires authentication for
`PUT /tika` and the Office conversion routes. Java listens on loopback port 9998. Tokens and
client-supplied Tika configuration headers are not passed to Java. Uploads are
limited to 10 MiB and extracted output to 20 MiB. Requests without the matching
bearer token return 401. The app root returning 401 is expected.

## 4. Deploy backend and release migrations

Use the Heroku-specific Dockerfile for both targets:

```powershell
docker build --platform linux/amd64 -f CI/heroku/backend.Dockerfile --target runtime -t "registry.heroku.com/$backendApp/web" .
docker build --platform linux/amd64 -f CI/heroku/backend.Dockerfile --target migrate -t "registry.heroku.com/$backendApp/release" .
docker push "registry.heroku.com/$backendApp/web"
docker push "registry.heroku.com/$backendApp/release"
heroku container:release web release --app $backendApp
heroku logs --tail --app $backendApp
```

Stop if the release migration fails. The profile keeps tables, triggers,
constraints, indexes and `pgcrypto`, omits local NOLOGIN group roles/grants, and
uses the managed owner credential. PUBLIC is still denied schema access and
access to stored OpenAI credentials. The local reporting/write group roles do
not exist in this profile. Unknown role SQL causes image preparation to fail
until explicitly reviewed. Changing the original role-only migration also
requires review. Windows and Linux builds generate identical SQL line endings.

The Heroku backend image enables encrypted `pg` connections using
`PGSSLMODE=no-verify`, matching Heroku's documented Node connection example for
its database certificates. This encrypts traffic but does not verify the server
certificate. The migration CLI requires TLS through its Heroku-only config.
If you provision a trusted database CA, configure certificate verification for
both the runtime driver and the migration CLI instead. This setting is confined
to the Heroku image and does not change local database connections.

## 5. Deploy frontend

```powershell
docker build --platform linux/amd64 -f CI/frontend.Dockerfile -t "registry.heroku.com/$frontendApp/web" .
docker push "registry.heroku.com/$frontendApp/web"
heroku container:release web --app $frontendApp
heroku open --app $frontendApp
```

Register/sign in, upload a small text PDF or DOCX, wait for extraction to reach
READY, then configure an OpenAI key/model and generate a quiz or study notes.
No migrations run inside a web dyno. Database migrations are not undone by a
code rollback. Connecting GitHub does not automatically publish these images.

## Verification and limits

```powershell
node --test CI/heroku/*.test.mjs
cd Backend
node scripts/heroku-migration-smoke.mjs
```

The migration smoke test requires a local administrator connection via
`Backend/.env` or `DATABASE_URL`. It creates a disposable database and restricted
owner, applies the profile twice, checks privacy/indexes/history, and removes
the test database and role. It does not migrate your application database.

CI builds all Heroku targets and runs `tika-container-smoke.mjs` against the
actual Tika image to verify JVM startup, text extraction and authorization.

Heroku's router limits synchronous requests to approximately 30 seconds. The
Tika gateway cancels requests after 27 seconds; slow documents can fail
extraction. Existing synchronous AI generation can also exceed the router
window. Increasing nginx or backend timeouts does not remove this limit.
Supporting those longer operations requires a separate asynchronous API design.

References: [Heroku container runtime](https://devcenter.heroku.com/articles/container-registry-and-runtime),
[Heroku Postgres credentials](https://devcenter.heroku.com/articles/heroku-postgresql-credentials),
[Apache Tika images](https://github.com/apache/tika-docker).

## Office previews

The parser image includes LibreOffice. The Heroku backend enables PREVIEW_VIA_TIKA and reuses TIKA_URL and TIKA_API_TOKEN over HTTPS. No extra app or token is needed. A configured PREVIEW_URL takes precedence and uses its own PREVIEW_API_TOKEN.

The gateway accepts authenticated POST requests at /doc, /docx, /ppt and /pptx. It runs each conversion in a fresh temporary profile, with macros disabled, network socket creation restricted to local IPC, and a 20-second conversion timeout. CI checks all four formats. The release script tests a sample presentation after the parser release and stops before backend migrations if conversion fails. Check the parser dyno logs and resource limits before retrying. The workspace falls back to extracted text when formatted preview is unavailable.
