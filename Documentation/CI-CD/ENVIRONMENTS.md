# Environments

| Environment | Infrastructure | Data and credentials |
| --- | --- | --- |
| Dev | Local Docker Compose or local application processes | Developer-managed local database/configuration |
| Test | GitHub-hosted Ubuntu runner, PostgreSQL 17 service, Buildx | Disposable database and public throwaway test values |
| Production | Separate Heroku frontend/backend/Tika apps + managed Postgres + R2 profile; live rollout unverified | Private Heroku Config Vars; no production access/deployment from this workflow |

Fork pull requests use the same checks without repository secrets. Database
migrations affect only the temporary test database. Docker images are build
validation outputs, not running production services. Tests requiring external
R2/S3 or live LLM access are outside this credential-free pipeline. The Heroku
Tika image does receive a local runner smoke test with a synthetic token; it does
not contact a public Tika deployment. The restricted-owner migration test creates
its own disposable database and does not change application/production data.

See [Heroku deployment](../Deployment/HEROKU.md) and
[all configuration locations](../Deployment/ENVIRONMENT.md). There are no separate
dev/test/prod Compose files or override files yet; these environments are different
mechanisms, not a claim that the advanced Compose requirement is complete.
