# syntax=docker/dockerfile:1
FROM node:24-bookworm-slim AS node-runtime
FROM apache/tika:3.4.0.0-full AS runtime
# Node supervises Java and exposes only the authenticated extraction gateway.
COPY --from=node-runtime /usr/local/bin/node /usr/local/bin/node
WORKDIR /app
COPY --chown=35002:35002 CI/heroku/tika-gateway.mjs CI/heroku/start-tika.mjs ./
ENV PORT=8080 JAVA_TOOL_OPTIONS="-Xms128m -Xmx512m"
ENTRYPOINT ["node", "/app/start-tika.mjs"]
