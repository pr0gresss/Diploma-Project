# Environments

| Environment | Infrastructure | Data and credentials |
| --- | --- | --- |
| Dev | Local Docker Compose or local application processes | Developer-managed local database/configuration |
| Test | GitHub-hosted Ubuntu runner, PostgreSQL 17 service, Buildx | Disposable database and public throwaway test values |
| Production | Deferred | No production access or deployment from this workflow |

Fork pull requests use the same checks without repository secrets. Database
migrations affect only the temporary test database. Docker images are build
validation outputs, not running production services. Tests requiring external
Tika, R2/S3, or live LLM access are outside this credential-free pipeline.
