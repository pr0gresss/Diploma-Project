# syntax=docker/dockerfile:1
FROM node:24-bookworm-slim AS dependencies
WORKDIR /app
RUN npm install --global npm@12.1.0
COPY Backend/package.json Backend/package-lock.json ./
RUN npm ci --ignore-scripts

FROM dependencies AS build
COPY Backend/ ./
RUN npm run prisma:generate && npm run build

FROM build AS migrate
ENV PGSSLMODE=no-verify
COPY CI/heroku/ ./CI/heroku/
RUN node CI/heroku/prepare-migrations.mjs prisma/migrations prisma/heroku-migrations
CMD ["node", "CI/heroku/migrate.mjs"]

FROM dependencies AS production-dependencies
RUN npm prune --omit=dev --ignore-scripts

FROM node:24-bookworm-slim AS runtime
ENV NODE_ENV=production PGSSLMODE=no-verify
WORKDIR /app
COPY --from=production-dependencies --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=build --chown=node:node /app/package.json ./package.json
USER node
CMD ["node", "dist/main.js"]
