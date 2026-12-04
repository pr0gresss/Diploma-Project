# Continuous integration

The workflow now also automates Heroku releases after green main pushes, or
explicit manual deployment from main/feature/deployment. See
[production environment setup and rollout](../Deployment/AUTOMATION.md).
The historical validation-only description below predates this deployment stage.

The [CI workflow](../../.github/workflows/ci-cd.yml) implements the non-deployment
portion of [the CI/CD plan](../../CI/PLANS/CI-CD-PLAN.md).

```text
push / pull request / manual run / v* tag
  → changes → checks (Backend + Frontend)
  → tests (unit coverage + backend E2E + database migrations)
  → builds (production bundles + OpenAPI drift/lint)
  → images (six local/Heroku targets; linux/amd64; Tika startup smoke check)
```

Pushes to `main` and `feature/**`, and pull requests targeting `main`, run when
application, CI, workflow, line-ending rules, or API documentation paths change.
Version tags and manual runs check everything. Select the branch/tag in GitHub's
Actions → CI → Run workflow, or use `gh workflow run ci-cd.yml --ref main`.
New runs cancel stale runs on the same ref. Both apps run together for application
changes; unrelated documentation changes do not trigger CI.

Checks run oxlint, Prettier, TypeScript, and `npm audit --omit=dev --audit-level=high`.
Audit failures block main and version tags; they are advisory on PRs and feature
branches. Other checks always block. Each matrix disables fail-fast so both apps
produce diagnostics. A failed stage blocks later stages. E2E and report upload
still run after a unit failure.

Tests use Vitest (Angular's unit-test builder with jsdom for the frontend).
Backend coverage retains its 70% statements/branches/lines thresholds. Backend
E2E uses an ephemeral PostgreSQL 17 service after applying and checking Prisma
migrations. No remote storage, LLM credentials, or production secrets are needed.
OpenAPI checks validate committed generated documentation instead of silently
regenerating stale files.

All jobs use GitHub-hosted `ubuntu-latest`, Node 24, npm 12.1.0, lockfile-based
`npm ci --ignore-scripts`, and npm caching. Prisma generation is explicit.
Docker Buildx validates six targets with separate GitHub Actions layer caches:
local backend runtime/migrations, shared frontend, Heroku backend runtime/migrations,
and Heroku Tika. The Tika image is loaded into the runner for an actual
startup/extraction/authentication smoke test. Heroku script checks and a separate
restricted-owner migration smoke test also run in the backend test job.
Images are never pushed, and there is no deploy job, registry login, or deploy input.

See [artifacts](ARTIFACTS.md), [environments](ENVIRONMENTS.md), and [tools](TOOLS.md).

## Initial validation

Local validation passed backend lint/format/types/build, 227 backend unit tests
(76.40% statements, 75.51% branches, 76.78% lines), 2 backend E2E tests, and
OpenAPI drift/lint checks. Frontend lint (with existing warnings), format/types,
production build, 31 unit tests, coverage/JUnit generation, and production audit
passed. Generated API references were refreshed to match current decorators.

The backend production audit currently fails with 9 findings (4 critical, 4 high,
1 moderate), involving the Prisma/cross-spawn/effect and OpenAI/undici dependency
trees. npm reports no automatic fix. These findings are intentionally visible and
will block main/tag runs until dependencies are remediated; they are not suppressed.
Docker is unavailable in the local workspace, so Linux image builds and the
PostgreSQL service/migration steps require validation on the first GitHub run.

For branch protection, require both `checks`, `test`, `build` matrix entries and
the six `images` entries shown by the first workflow run. Path-filtered workflows
can remain pending on unrelated docs-only PRs if configured as required checks;
remove the event path filters if every PR must produce these statuses.

## Current AI checks

The backend E2E stage also runs npm run test:ai-settings against a disposable PostgreSQL database with mocked OpenAI calls. Encryption and text-catalog tests need no real provider credentials. The initial validation numbers above are historical; run the documented package scripts for the current result. Deployment remains excluded.

## Container and AI assessment documentation

See [container architecture and caching](../Deployment/CONTAINERS.md),
[container requirement gaps](../Deployment/REQUIREMENTS.md),
[measurement protocol](../Deployment/MEASUREMENTS.md), and
[AI-assistant requirement coverage](../AI/REQUIREMENTS.md). Image build/startup,
production deployment, size and performance results must be recorded from actual
runs; workflow configuration alone is not that evidence.
