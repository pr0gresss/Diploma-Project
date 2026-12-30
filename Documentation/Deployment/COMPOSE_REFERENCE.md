# Compose reference

The [base file](../../docker-compose.yml) defines production-style services. Add the [development override](../../docker-compose.dev.yml) explicitly for watch mode and database access.

```yaml
name: ai-study-workspace

services:
  db:
    networks: [db]
    mem_limit: ${DB_MEM_LIMIT:-1g}
    cpus: ${DB_CPUS:-1.0}
    image: postgres:17-alpine@sha256:69bacad2d537e24ac7f3e54cf875c3f0c2e8a985a40db3f63d27ab777748cd67
    restart: unless-stopped
    environment:
      POSTGRES_DB: ${POSTGRES_DB:-study_workspace}
      POSTGRES_USER: ${POSTGRES_USER:-study}
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?Set POSTGRES_PASSWORD in CI/.env}
    volumes:
      - postgres-data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", 'pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB"']
      interval: 5s
      timeout: 5s
      retries: 20

  migrate:
    networks: [db]
    build:
      context: .
      dockerfile: CI/backend.Dockerfile
      target: migrate
    environment:
      DATABASE_URL: postgresql://${POSTGRES_USER:-study}:${POSTGRES_PASSWORD:?Set POSTGRES_PASSWORD in CI/.env}@db:5432/${POSTGRES_DB:-study_workspace}?schema=public
    depends_on:
      db:
        condition: service_healthy
    restart: "no"

  preview:
    build:
      context: .
      dockerfile: CI/preview.Dockerfile
    networks: [preview]
    read_only: true
    tmpfs:
      - /tmp:size=256m,mode=1777
    cap_drop: [ALL]
    security_opt: ["no-new-privileges:true"]
    mem_limit: 1g
    cpus: 1.0
    pids_limit: 128

  tika:
    networks: [backend]
    build:
      context: .
      dockerfile: CI/tika.Dockerfile
    restart: unless-stopped
    # Only other containers can reach Tika; do not publish its parser API.
    expose:
      - "9998"
    environment:
      JAVA_TOOL_OPTIONS: "-Xms128m -Xmx768m"
    mem_limit: ${TIKA_MEM_LIMIT:-1g}
    cpus: ${TIKA_CPUS:-1.0}
    healthcheck:
      test: ["CMD", "curl", "--fail", "--silent", "--max-time", "4", "http://127.0.0.1:9998/version"]
      interval: 10s
      timeout: 5s
      start_period: 60s
      retries: 12

  backend:
    networks: [frontend, backend, db, preview]
    mem_limit: ${BACKEND_MEM_LIMIT:-1g}
    cpus: ${BACKEND_CPUS:-1.0}
    build:
      context: .
      dockerfile: CI/backend.Dockerfile
      target: runtime
    restart: unless-stopped
    init: true
    environment:
      CORS_ORIGINS: ${CORS_ORIGINS:-}
      NODE_ENV: production
      PORT: 3000
      DATABASE_URL: postgresql://${POSTGRES_USER:-study}:${POSTGRES_PASSWORD:?Set POSTGRES_PASSWORD in CI/.env}@db:5432/${POSTGRES_DB:-study_workspace}?schema=public
      JWT_SECRET: ${JWT_SECRET:?Set JWT_SECRET in CI/.env}
      JWT_ISSUER: ${JWT_ISSUER:-ai-study-workspace}
      JWT_AUDIENCE: ${JWT_AUDIENCE:-ai-study-workspace-api}
      JWT_ACCESS_TTL: ${JWT_ACCESS_TTL:-15m}
      AI_KEYRING: ${AI_KEYRING:-}
      AI_ACTIVE_KEY_ID: ${AI_ACTIVE_KEY_ID:-}
      LLM_TIMEOUT_MS: ${LLM_TIMEOUT_MS:-45000}
      LLM_MAX_CONTEXT_CHARS: ${LLM_MAX_CONTEXT_CHARS:-60000}
      LLM_MAX_OUTPUT_TOKENS: ${LLM_MAX_OUTPUT_TOKENS:-8192}
      STORAGE_DRIVER: ${STORAGE_DRIVER:-local}
      STORAGE_ROOT: /app/.storage
      S3_BUCKET: ${S3_BUCKET:-}
      S3_REGION: ${S3_REGION:-auto}
      S3_ENDPOINT: ${S3_ENDPOINT:-}
      AWS_ACCESS_KEY_ID: ${AWS_ACCESS_KEY_ID:-}
      AWS_SECRET_ACCESS_KEY: ${AWS_SECRET_ACCESS_KEY:-}
      AWS_SESSION_TOKEN: ${AWS_SESSION_TOKEN:-}
      # Extraction worker uses the private Tika service.
      PREVIEW_URL: http://preview:8080
      TIKA_URL: http://tika:9998
      TIKA_TIMEOUT_MS: ${TIKA_TIMEOUT_MS:-60000}
    ports:
      - "127.0.0.1:${BACKEND_PORT:-3000}:3000"
    volumes:
      - object-storage:/app/.storage
    depends_on:
      migrate:
        condition: service_completed_successfully
      preview:
        condition: service_started
      tika:
        condition: service_healthy
    healthcheck:
      test: ["CMD", "node", "-e", "fetch('http://127.0.0.1:3000/health', {signal: AbortSignal.timeout(4000)}).then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]
      interval: 10s
      timeout: 5s
      start_period: 30s
      retries: 5

  frontend:
    networks: [frontend]
    mem_limit: ${FRONTEND_MEM_LIMIT:-256m}
    cpus: ${FRONTEND_CPUS:-0.5}
    build:
      context: .
      dockerfile: CI/frontend.Dockerfile
    restart: unless-stopped
    ports:
      - "127.0.0.1:${FRONTEND_PORT:-8080}:8080"
    depends_on:
      backend:
        condition: service_healthy
    healthcheck:
      test: ["CMD", "wget", "-q", "--spider", "http://127.0.0.1:8080/"]
      interval: 10s
      timeout: 5s
      retries: 5

  seed-user:
    networks: [db]
    build:
      context: .
      dockerfile: CI/backend.Dockerfile
      target: migrate
    profiles: ["tools"]
    restart: "no"
    command: ["npm", "run", "seed:user"]
    environment:
      DATABASE_URL: postgresql://${POSTGRES_USER:-study}:${POSTGRES_PASSWORD:?Set POSTGRES_PASSWORD in CI/.env}@db:5432/${POSTGRES_DB:-study_workspace}?schema=public
      MOCK_USER_EMAIL: ${MOCK_USER_EMAIL:-}
      MOCK_USER_PASSWORD: ${MOCK_USER_PASSWORD:-}
    depends_on:
      migrate:
        condition: service_completed_successfully

volumes:
  postgres-data:
  object-storage:

networks:
  preview:
    internal: true
  frontend:
  backend:
  db:
    internal: true
```
