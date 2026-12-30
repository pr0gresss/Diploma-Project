# syntax=docker/dockerfile:1
FROM node:24-bookworm-slim@sha256:115c0283a4266dd3efe6c0cd3841738842d8fd66fb8b4fd2eebbaee2ff7d27b8 AS node-runtime
FROM apache/tika:3.4.0.0-full@sha256:33d96e4c936b4bc716e9ca310a2e8d93f609be55571e9f777ae247e85462306f AS runtime
# One authenticated gateway handles extraction and Office conversion.
USER root
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
    python3 python3-seccomp libreoffice-writer libreoffice-impress fonts-liberation2 fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/*
USER 35002:35002
COPY CI/preview.py /opt/preview.py
COPY --from=node-runtime /usr/local/bin/node /usr/local/bin/node
WORKDIR /app
COPY --chown=35002:35002 CI/heroku/tika-gateway.mjs CI/heroku/start-tika.mjs ./
ENV PORT=8080 JAVA_TOOL_OPTIONS="-Xms128m -Xmx512m"
EXPOSE 8080
ENTRYPOINT ["node", "/app/start-tika.mjs"]
