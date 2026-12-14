#!/usr/bin/env bash
set -euo pipefail
export POSTGRES_PASSWORD=$(openssl rand -hex 24)
export JWT_SECRET=$(openssl rand -hex 32)
export MOCK_USER_PASSWORD=$(openssl rand -hex 16)
export BACKEND_PORT=18301 FRONTEND_PORT=18302
project="review-$(openssl rand -hex 6)"
dc() { docker compose -p "$project" --env-file CI/.env.example "$@"; }
trap 'dc down -v --remove-orphans' EXIT
dc config -q
dc -f docker-compose.yml -f docker-compose.dev.yml config -q
time dc --parallel 1 build
time dc up -d --wait --wait-timeout 240
dc ps -a
curl -fsS http://127.0.0.1:18302/api/health
dc run --rm --no-deps migrate
for i in 1 2; do dc run --rm --no-deps --build seed-user; done
dc exec -T backend node -e "if(process.getuid()===0) process.exit(1)"
dc exec -T backend sh -ec 'test ! -d node_modules/prisma && test ! -d node_modules/typescript'
dc exec -T frontend sh -ec 'if nc -z -w 2 db 5432; then exit 1; fi'
dc exec -T backend node --input-type=module < CI/check-upload.mjs
docker stats --no-stream $(dc ps -q)
time dc stop
time dc up -d --wait --wait-timeout 240
dc exec -T backend node --input-type=module < CI/check-upload.mjs
