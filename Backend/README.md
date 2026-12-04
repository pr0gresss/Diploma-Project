# Start the backend

Requires Node.js 24+, npm 12, PostgreSQL, and Docker Compose if using the containers below.
Run these commands from the repository root in PowerShell.

## Run locally

1. Install dependencies and create the local configuration:

   ```powershell
   cd Backend
   npm ci
   if (!(Test-Path .env)) { Copy-Item .env.example .env }
   ```

2. Edit `.env`: set `DATABASE_URL` and a random `JWT_SECRET` of at least 32 characters.
   Keep `STORAGE_DRIVER=local` for local files, or configure R2 using the
   [storage guide](../Documentation/Backend/Storage/R2_SETUP.md).
   Keep an existing configured `.env` instead of overwriting it.

3. Start PostgreSQL if you do not already have a database:

   ```powershell
   # Open a second terminal at the repository root first.
   if (!(Test-Path CI/.env)) { Copy-Item CI/.env.example CI/.env }
   # Set POSTGRES_PASSWORD in CI/.env before running this command.
   docker compose --env-file CI/.env up -d db
   ```

   The root Compose file creates user `study` and database `study_workspace`.
   Set Backend/.env DATABASE_URL to
   `postgresql://study:YOUR_POSTGRES_PASSWORD@localhost:5432/study_workspace?schema=public`.
   Use the same password as CI/.env and its POSTGRES_PORT if changed.
   The Compose file exposes PostgreSQL on port 5432 by default. Skip this command
   if another database is already using that port, and point `DATABASE_URL` at it.

4. Start Tika if it is not already available:

   ```powershell
   docker run -d --name study-tika -p 127.0.0.1:9998:9998 apache/tika:latest-full
   ```

   Set `TIKA_URL=http://127.0.0.1:9998` in `.env`. Without `TIKA_URL`,
   uploaded documents stay queued for extraction.

5. Generate Prisma, apply migrations, and start the backend:

   ```powershell
   npm run prisma:generate
   npm run prisma:migrate:deploy
   npm run start:dev
   ```

Backend: http://localhost:3000. Swagger UI: http://localhost:3000/docs/.
Restart the backend after changing `.env`.

To run the compiled backend:

```powershell
npm run build
npm run start:prod
```

## Run the complete project in Docker

For the complete stack, follow the
[Docker guide](../Documentation/Deployment/OPENAI_DOCKER.md).
Provision AI_KEYRING and AI_ACTIVE_KEY_ID before saving per-user API keys.

From the repository root:

```powershell
if (!(Test-Path CI/.env)) { Copy-Item CI/.env.example CI/.env }
# Edit CI/.env: set POSTGRES_PASSWORD, JWT_SECRET, and storage settings.
docker compose --env-file CI/.env up --build -d
docker compose --env-file CI/.env ps
```

Frontend: http://localhost:8080. Backend: http://localhost:3000.
The stack configures PostgreSQL, migrations, and Tika automatically.
For operations, see the [deployment guide](../Documentation/Deployment/README.md).

All other documentation is in the [documentation index](../Documentation/README.md),
including the [backend reference](../Documentation/Backend/README.md),
[database guides](../Documentation/Database/README.md), and
[frontend setup](../Documentation/Frontend/README.md).

## OpenAI generation

Users configure their own API keys in website AI settings. Provision server
encryption keys and apply migrations first. See [AI setup](../Documentation/Backend/AI/LLM_CONFIGURATION.md).
