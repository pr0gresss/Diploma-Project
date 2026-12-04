# Project documentation

AI Study Workspace is a diploma project with a NestJS backend, an Angular frontend,
PostgreSQL, private local or R2 storage, and Apache Tika document extraction.

For startup commands, begin with the [backend README](../Backend/README.md).

| Folder | Contents |
| --- | --- |
| [Backend](Backend/README.md) | Application structure, commands, environment configuration, and extraction |
| [Backend/API](Backend/API/README.md) | Swagger/OpenAPI reference, HTTP examples, authentication, and integration guides |
| [Backend/AI](Backend/AI/README.md) | Per-user OpenAI API keys, encrypted storage and text-model catalogs |
| [AI assistant](AI/README.md) | Study-assistant architecture, prompts, user guide, example interactions, API, security and requirement coverage |
| [Backend/Storage](Backend/Storage/README.md) | Private object storage and Cloudflare R2 setup |
| [Database](Database/README.md) | Schema, data dictionary, integrity rules, Prisma migrations, roles, and test data |
| [Frontend](Frontend/README.md) | Angular structure, development server, and build commands |
| [Adaptive UI](AdaptiveUI/README.md) | Responsive layouts, design conventions, accessibility and verification |
| [Deployment](Deployment/README.md) | Docker stack setup, operations, and deployment limitations |
| [CI/CD](CI-CD/README.md) | GitHub Actions checks, tests, builds, artifacts, and environments |

The [project overview](PROJECT.md) includes local development and database initialization
instructions. The [backend service review](Backend/SERVICE_REVIEW.md) records the
implementation status and remaining limitations.

Generated API artifacts live alongside the API guides. Run `npm run docs:generate`
and `npm run docs:check` from `Backend/` to regenerate and validate them.

## Assessment evidence

The [containerization checklist](Deployment/REQUIREMENTS.md) and
[AI-assistant checklist](AI/REQUIREMENTS.md) map the supplied minimum/advanced
requirements to source evidence and gaps. Implemented does not mean measured or
deployed: image sizes, cold starts, ten-user throughput and live Heroku behavior
remain unverified. Documentation changes do not implement missing runtime features.
