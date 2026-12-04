# syntax=docker/dockerfile:1
FROM node:24-bookworm-slim AS build
WORKDIR /app
RUN npm install --global npm@12.1.0
COPY Frontend/package.json Frontend/package-lock.json ./
RUN npm ci --ignore-scripts
COPY Frontend/ ./
RUN npm run build

FROM nginxinc/nginx-unprivileged:stable-alpine AS runtime
# Compose defaults; Heroku supplies PORT and the deployed API_ORIGIN.
ENV PORT=8080 \
    API_ORIGIN=http://backend:3000 \
    NGINX_ENVSUBST_FILTER="^(PORT|API_ORIGIN)$"
COPY CI/nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist/Frontend/browser /usr/share/nginx/html
EXPOSE 8080
