# CI tools

| Tool | Purpose |
| --- | --- |
| GitHub Actions | Triggers, isolated runners, stage gates, concurrency, summaries and artifacts |
| dorny/paths-filter | Detect application/CI/API changes |
| Node 24 / npm 12.1.0 | Locked installs, package scripts, production dependency audit |
| oxlint + oxlint-tsgolint | Type-aware TypeScript lint |
| Prettier | Formatting gate using each app's existing rules |
| TypeScript | Separate type-check gate |
| Vitest / V8 coverage | Unit tests, coverage thresholds, JUnit reports |
| Angular unit-test builder / jsdom | Frontend tests without an interactive browser |
| PostgreSQL 17 / Prisma | Disposable schema migrations, migration status and backend E2E environment |
| Nest / Angular CLI | Production builds |
| Redocly / OpenAPI scripts | API schema lint, reference checks and generated-document drift detection |
| Docker Buildx | Cached Linux amd64 builds for six local/Heroku targets without push; Heroku Tika loaded for a startup smoke check |
| Node built-ins / Heroku scripts | Gateway HTTP checks, migration profile/checksum tests, restricted-owner disposable DB test and actual Tika container extraction/authentication smoke check |
| Python standard library | Parse JUnit XML into GitHub job summaries |
