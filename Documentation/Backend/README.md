# Backend — NestJS API

NestJS 12 REST API with Prisma 7 and PostgreSQL, part of the AI Study Workspace monorepo.

## Structure

Typed quiz generation calls OpenAI with the signed-in user's encrypted API key and selected text model. See [AI configuration](AI/LLM_CONFIGURATION.md) for encryption secrets, model catalogs and server limits.

```
src/
├── app.module.ts     # root module (config, database, storage and all feature modules)
├── app.controller.ts
├── app.service.ts
├── main.ts           # Console logger and bootstrap (JSON output currently disabled)
├── common/           # domain errors, pagination, Prisma error mapping, structured logging
├── config/           # Zod environment validation
├── infrastructure/
│   ├── files/        # Workspace upload validation (MIME, extension, size, magic bytes)
│   └── storage/      # @nestjs/storage adapter (local disk in development, S3/R2 in production)
├── modules/
│   ├── auth/         # registration, sign-in, JWT bearer provider
│   ├── users/
│   ├── workspaces/
│   ├── materials/
│   ├── processing-jobs/
│   ├── study-guides/
│   ├── quizzes/
│   ├── attempts/
│   └── progress/     # raw-SQL report over v_user_quiz_progress
├── prisma/
│   ├── prisma.module.ts
│   └── prisma.service.ts
└── generated/prisma/ # Prisma Client output (git-ignored)
prisma/
├── schema.prisma     # data model (13 tables, 4 enums)
├── migrations/       # hand-reviewed SQL migrations (init + roles/grants)
├── seed.sql          # deterministic test data
prisma7.config.ts     # Prisma CLI config (schema, migrations, datasource)
```

## Guides

- [Start the backend](../../Backend/README.md)
- [Development commands and testing](DEVELOPMENT.md)
- [Environment configuration](CONFIGURATION.md)
- [Apache Tika content extraction](CONTENT_EXTRACTION.md)
- [Private storage and R2](Storage/README.md)
- [AI integrations](AI/README.md)
- [HTTP API reference](API/README.md)
- [Database documentation](../Database/README.md)
- [Service review and limitations](SERVICE_REVIEW.md)

[Documentation index](../README.md)
