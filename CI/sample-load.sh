#!/usr/bin/env bash
set -euo pipefail
# Run against the disposable review project only.
project=${1:?Supply the isolated Compose project name}
[[ $project == review-* || $project == diploma1214bench ]]
services=("$project-backend-1" "$project-frontend-1" "$project-db-1" "$project-tika-1")
docker exec -i -e LOAD_TEST=1 "${services[0]}" node --input-type=module < CI/check-upload.mjs &
batch=$!
while kill -0 "$batch" 2>/dev/null; do
  docker stats --no-stream "${services[@]}"
done
wait "$batch"
