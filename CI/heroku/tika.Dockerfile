# syntax=docker/dockerfile:1
FROM node:24-bookworm-slim@sha256:115c0283a4266dd3efe6c0cd3841738842d8fd66fb8b4fd2eebbaee2ff7d27b8 AS node-runtime
FROM apache/tika:3.4.0.0-full@sha256:33d96e4c936b4bc716e9ca310a2e8d93f609be55571e9f777ae247e85462306f AS runtime
# Node supervises Java and exposes only the authenticated extraction gateway.
COPY --from=node-runtime /usr/local/bin/node /usr/local/bin/node
WORKDIR /app
COPY --chown=35002:35002 CI/heroku/tika-gateway.mjs CI/heroku/start-tika.mjs ./
ENV PORT=8080 JAVA_TOOL_OPTIONS="-Xms128m -Xmx512m"
EXPOSE 8080
ENTRYPOINT ["node", "/app/start-tika.mjs"]
