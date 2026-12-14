# syntax=docker/dockerfile:1
FROM node:24-bookworm-slim@sha256:115c0283a4266dd3efe6c0cd3841738842d8fd66fb8b4fd2eebbaee2ff7d27b8 AS manifests
WORKDIR /app
RUN --mount=type=cache,target=/root/.npm npm install --global npm@12.1.0
COPY Backend/package.json Backend/package-lock.json ./
# Prisma generation is explicit below; never run arbitrary dependency scripts.
FROM manifests AS dependencies
RUN --mount=type=cache,target=/root/.npm npm ci --ignore-scripts

FROM dependencies AS build
COPY Backend/ ./
RUN npm run prisma:generate
RUN npm run build

# One-shot migration image contains tooling and schema, without application output.
FROM dependencies AS migrate
COPY --chown=node:node Backend/prisma ./prisma
COPY --chown=node:node Backend/prisma7.config.ts ./
COPY --chown=node:node Backend/scripts/seed-user.mjs ./scripts/seed-user.mjs
RUN npm run prisma:generate
USER node
CMD ["npm", "run", "prisma:migrate:deploy"]

FROM manifests AS production-dependencies
RUN --mount=type=cache,target=/root/.npm npm ci --omit=dev --omit=optional --ignore-scripts --prefer-offline --no-audit

FROM node:24-bookworm-slim@sha256:115c0283a4266dd3efe6c0cd3841738842d8fd66fb8b4fd2eebbaee2ff7d27b8 AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=production-dependencies --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=build --chown=node:node /app/package.json ./package.json
COPY --from=build --chown=node:node /app/scripts/storage-smoke.mjs ./scripts/storage-smoke.mjs
RUN mkdir -p /app/.storage && chown node:node /app/.storage
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]
