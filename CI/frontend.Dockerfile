# syntax=docker/dockerfile:1
FROM node:24-bookworm-slim@sha256:115c0283a4266dd3efe6c0cd3841738842d8fd66fb8b4fd2eebbaee2ff7d27b8 AS build
WORKDIR /app
RUN --mount=type=cache,target=/root/.npm npm install --global npm@12.1.0
COPY Frontend/package.json Frontend/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --ignore-scripts
COPY Frontend/ ./
RUN npm run build

FROM nginxinc/nginx-unprivileged:stable-alpine@sha256:f5116ed4606f3eb015dd4a8e28cb9b351476dc0ad4bc6e9f93b19cec130cdf03 AS runtime
# Compose defaults; Heroku supplies PORT and the deployed API_ORIGIN.
ENV PORT=8080 \
    API_ORIGIN=http://backend:3000 \
    NGINX_ENVSUBST_FILTER="^(PORT|API_ORIGIN)$"
COPY CI/nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist/Frontend/browser /usr/share/nginx/html
EXPOSE 8080
